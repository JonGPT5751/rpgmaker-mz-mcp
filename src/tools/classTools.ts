import { readJson } from "../utils/fileHandler.js";
import { resolveQuery } from "../utils/queryHelper.js";
import { resolveTraits } from "../utils/traitResolver.js";
import { expForLevel } from "../utils/expFormula.js";
import { PARAM_KEYS, MAX_CLASS_LEVEL } from "../utils/constants.js";
import type {
  RpgClass,
  RpgSystem,
  RpgState,
  RpgSkill,
  RpgActor,
  RawTrait,
  ResolvedTrait,
} from "../types.js";

export interface GetClassParams {
  name?: string;
  id?: number;
  all?: boolean;
  resolve_learnings?: boolean;
  resolve_traits?: boolean;
  compute_exp_table?: boolean;
  compute_params_summary?: boolean;
  include_full_params?: boolean;
  search_actors?: boolean;
  check_unreachable_learnings?: boolean;
  compare_with?: number[];
  detect_multiclass?: boolean;
}

const PARAMS_CURVE_NOTE =
  "These values represent the base stat curve as stored in Classes.json. " +
  "Runtime plugins (e.g. EliMZ_ClassCurve, NRP_ClassGrowth) may override " +
  "paramBase() and produce different in-game values. If stat discrepancies " +
  "are observed, check installed plugins for paramBase overrides.";

const KEY_LEVELS = [1, 10, 20, 30, 50, 75, 99] as const;

const MULTICLASS_PLUGINS = [
  "ClassChangeSystem",
  "YEP_ClassChangeCore",
  "MultiClass",
  "CGMZ_ClassChange",
];

/** params[paramId][level - 1] — levels are 1-indexed, the array is 0-indexed. */
function paramAtLevel(cls: RpgClass, paramId: number, level: number): number {
  return cls.params[paramId][level - 1];
}

function detectExpOverride(note: string): string | undefined {
  const patterns = [/<ExpForLevel:\s*(.+?)>/i, /<exp[_ ]curve:\s*(.+?)>/i];
  for (const re of patterns) {
    const m = note.match(re);
    if (m) return m[1].trim();
  }
  return undefined;
}

function buildExpTable(cls: RpgClass) {
  const table: Array<{ level: number; expToNextLevel: number; expTotal: number }> =
    [];
  for (let level = 1; level <= MAX_CLASS_LEVEL; level++) {
    // EXP at level 1 is always 0.
    const expTotal = level === 1 ? 0 : expForLevel(level, cls.expParams);
    const nextTotal =
      level + 1 <= MAX_CLASS_LEVEL
        ? expForLevel(level + 1, cls.expParams)
        : expTotal;
    table.push({
      level,
      expToNextLevel: level < MAX_CLASS_LEVEL ? nextTotal - expTotal : 0,
      expTotal,
    });
  }
  return table;
}

function buildParamsSummary(cls: RpgClass) {
  const summary: Record<string, Record<string, number>> = {};
  for (let paramId = 0; paramId < PARAM_KEYS.length; paramId++) {
    const key = PARAM_KEYS[paramId];
    const entry: Record<string, number> = {};
    for (const lv of KEY_LEVELS) {
      entry[`atLevel${lv}`] = paramAtLevel(cls, paramId, lv);
    }
    const all = cls.params[paramId].slice(0, MAX_CLASS_LEVEL);
    entry.min = Math.min(...all);
    entry.max = Math.max(...all);
    summary[key] = entry;
  }
  return summary;
}

function buildParamsTable(cls: RpgClass) {
  const out: Record<string, number[]> = {};
  for (let paramId = 0; paramId < PARAM_KEYS.length; paramId++) {
    // levels 1..99 -> indices 0..98
    out[PARAM_KEYS[paramId]] = cls.params[paramId].slice(0, MAX_CLASS_LEVEL);
  }
  return out;
}

function buildEquipAccess(traits: RawTrait[], system: RpgSystem) {
  const weaponTypeIds = traits.filter((t) => t.code === 51).map((t) => t.dataId);
  const armorTypeIds = traits.filter((t) => t.code === 52).map((t) => t.dataId);
  return {
    weaponTypeIds,
    weaponTypeNames: weaponTypeIds.map(
      (id) => system.weaponTypes[id] ?? `WeaponType #${id}`,
    ),
    armorTypeIds,
    armorTypeNames: armorTypeIds.map(
      (id) => system.armorTypes[id] ?? `ArmorType #${id}`,
    ),
  };
}

function buildSkillTypesUnlocked(traits: RawTrait[], system: RpgSystem) {
  return traits
    .filter((t) => t.code === 41)
    .map((t) => ({
      id: t.dataId,
      name: system.skillTypes[t.dataId] ?? `SkillType #${t.dataId}`,
    }));
}

function detectMulticlass(cls: RpgClass, system: RpgSystem) {
  const found = new Set<string>();
  for (const p of system.plugins ?? []) {
    if (MULTICLASS_PLUGINS.includes(p.name)) found.add(p.name);
  }
  const noteRes = [/<class[ _]change/i, /<multiclass/i, /<unlock[ _]class/i];
  for (const re of noteRes) {
    if (re.test(cls.note)) found.add(`note tag: ${re.source}`);
  }
  if (found.size === 0) return undefined;
  return {
    detected: true as const,
    plugins: [...found],
    note: "A multiclass/class-change plugin or notetag was detected. This class may be reachable or modified at runtime in ways not reflected by static Classes.json data.",
  };
}

function formatOneClass(
  cls: RpgClass,
  index: number,
  params: GetClassParams,
  system: RpgSystem,
  statesData: (RpgState | null)[] | undefined,
  skillsData: (RpgSkill | null)[] | undefined,
  actors: (RpgActor | null)[] | undefined,
) {
  const traits = resolveTraits(
    cls.traits,
    !!params.resolve_traits,
    system,
    statesData,
    skillsData,
  );

  // learnings — sorted by level then skillId, per-entry note always kept
  const sortedLearnings = [...cls.learnings].sort(
    (a, b) => a.level - b.level || a.skillId - b.skillId,
  );
  const learnings = sortedLearnings.map((l) => {
    const out: {
      level: number;
      skillId: number;
      note: string;
      skillName?: string;
      unreachable?: boolean;
    } = { level: l.level, skillId: l.skillId, note: l.note ?? "" };
    if (params.resolve_learnings && skillsData) {
      out.skillName = skillsData[l.skillId]?.name ?? `Skill #${l.skillId}`;
    }
    if (params.check_unreachable_learnings) {
      out.unreachable = l.level > MAX_CLASS_LEVEL || l.level < 1;
    }
    return out;
  });

  const result: Record<string, unknown> = {
    id: cls.id,
    name: cls.name,
    note: cls.note,
    expParams: {
      basis: cls.expParams[0],
      extra: cls.expParams[1],
      accelerationA: cls.expParams[2],
      accelerationB: cls.expParams[3],
    },
    learnings,
    traits,
    equipAccess: buildEquipAccess(cls.traits, system),
    skillTypesUnlocked: buildSkillTypesUnlocked(cls.traits, system),
    paramsCurveNote: PARAMS_CURVE_NOTE,
  };

  // EXP table — detect override first; never compute when overridden.
  const override = detectExpOverride(cls.note);
  if (override) {
    result.expFormulaOverride = override;
    if (params.compute_exp_table) result.expTable = null;
  } else if (params.compute_exp_table) {
    result.expTable = buildExpTable(cls);
  }

  if (params.compute_params_summary) {
    result.paramsSummary = buildParamsSummary(cls);
  }
  if (params.include_full_params) {
    result.paramsTable = buildParamsTable(cls);
  }

  if (params.search_actors && actors) {
    result.actorRefs = actors
      .filter((a): a is RpgActor => a != null && a.classId === cls.id)
      .map((a) => ({
        actorId: a.id,
        actorName: a.name,
        initialLevel: a.initialLevel,
        maxLevel: a.maxLevel,
      }));
  }

  if (params.detect_multiclass) {
    const mc = detectMulticlass(cls, system);
    if (mc) result.multiclassWarning = mc;
  }

  return result;
}

export function getClass(params: GetClassParams) {
  const classes = readJson("data/Classes.json") as (RpgClass | null)[];
  const system = readJson("data/System.json") as RpgSystem;

  const statesData = params.resolve_traits
    ? (readJson("data/States.json") as (RpgState | null)[])
    : undefined;
  const skillsData =
    params.resolve_traits || params.resolve_learnings
      ? (readJson("data/Skills.json") as (RpgSkill | null)[])
      : undefined;
  const actors = params.search_actors
    ? (readJson("data/Actors.json") as (RpgActor | null)[])
    : undefined;

  const { matches, matchWarning } = resolveQuery(classes, params, "class");

  const results = matches.map((m) =>
    formatOneClass(
      m.record,
      m.index,
      params,
      system,
      statesData,
      skillsData,
      actors,
    ),
  );

  // comparison block — attach to the first result when compare_with is given
  if (params.compare_with && params.compare_with.length > 0 && results[0]) {
    const ids = [matches[0].index, ...params.compare_with];
    const cmpClasses = ids
      .map((id) => ({ id, cls: classes[id] }))
      .filter((c): c is { id: number; cls: RpgClass } => c.cls != null);

    const paramsSummaryByClass: Record<
      string,
      Record<string, Record<string, number>>
    > = {};
    const expAtKeyLevels: Record<string, Record<string, number | null>> = {};

    for (const { id, cls } of cmpClasses) {
      const key = `${id}:${cls.name}`;
      if (params.compute_params_summary) {
        paramsSummaryByClass[key] = buildParamsSummary(cls);
      } else {
        paramsSummaryByClass[key] = {};
      }
      const override = detectExpOverride(cls.note);
      const expRow: Record<string, number | null> = {};
      for (const lv of KEY_LEVELS) {
        if (override) expRow[`level${lv}`] = null;
        else if (params.compute_exp_table)
          expRow[`level${lv}`] = lv === 1 ? 0 : expForLevel(lv, cls.expParams);
        else expRow[`level${lv}`] = null;
      }
      expAtKeyLevels[key] = expRow;
    }

    (results[0] as Record<string, unknown>).comparison = {
      classes: cmpClasses.map((c) => ({ id: c.id, name: c.cls.name })),
      paramsSummaryByClass,
      expAtKeyLevels,
    };
  }

  if (matchWarning && results[0]) {
    (results[0] as Record<string, unknown>).matchWarning = matchWarning;
  }

  return results.length === 1 ? results[0] : results;
}
