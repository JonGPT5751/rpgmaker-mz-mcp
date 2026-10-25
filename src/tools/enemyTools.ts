import { readJson } from "../utils/fileHandler.js";
import { resolveQuery } from "../utils/queryHelper.js";
import { resolveTraits } from "../utils/traitResolver.js";
import { buildConditionLabel } from "../utils/enemyHelper.js";
import type {
  RpgEnemy,
  RpgEnemyAction,
  RpgSystem,
  RpgState,
  RpgSkill,
  RpgItem,
  RpgWeapon,
  RpgArmor,
  RpgTroop,
} from "../types.js";

export interface GetEnemyParams {
  name?: string;
  id?: number;
  all?: boolean;
  min_exp?: number;
  max_exp?: number;
  resolve_drops?: boolean;
  resolve_actions?: boolean;
  resolve_traits?: boolean;
  flag_rating_conflicts?: boolean;
  search_troops?: boolean; // STUBBED — returns [] until Troops tool is built
}

const BASE_STATS_NOTE =
  "Unlike Weapons.json/Armors.json params, these are the enemy's actual stat " +
  "values at battle start, evaluated directly — not bonuses added to a curve. " +
  "There is no separate class or growth curve backing an enemy's stats. Custom " +
  "stat-scaling plugins (e.g. enemy level systems) typically override these via " +
  "the note field rather than modifying this array.";

const ACTIONS_NOTE =
  "These actions are evaluated as a set, not a sequence. At each turn, the " +
  "engine collects every action whose condition is currently true, then " +
  "weight-selects among them using rating (higher rating = more likely, not " +
  "guaranteed). Two simultaneously-valid actions with equal rating have roughly " +
  "equal selection probability.";

const STAT_OVERRIDE_PATTERNS = [
  /<Custom Enemy Parameters>/i,
  /<Custom Base Param Formula>/i,
  /<Base Parameters on Class:\s*\d+>/i,
  /<CParams:/i,
  /<enemy[ _]level/i,
];

const DROP_KIND_LABELS: Record<number, "item" | "weapon" | "armor"> = {
  1: "item",
  2: "weapon",
  3: "armor",
};

function resolveDropName(
  kind: number,
  dataId: number,
  items?: (RpgItem | null)[],
  weapons?: (RpgWeapon | null)[],
  armors?: (RpgArmor | null)[],
): string | undefined {
  if (kind === 1) return items?.[dataId]?.name;
  if (kind === 2) return weapons?.[dataId]?.name;
  if (kind === 3) return armors?.[dataId]?.name;
  return undefined;
}

function buildDrops(
  enemy: RpgEnemy,
  params: GetEnemyParams,
  items?: (RpgItem | null)[],
  weapons?: (RpgWeapon | null)[],
  armors?: (RpgArmor | null)[],
) {
  return (enemy.dropItems ?? [])
    .filter((d) => d.kind !== 0) // empty slots
    .map((d) => {
      const entry: Record<string, unknown> = {
        kind: d.kind,
        kindLabel: DROP_KIND_LABELS[d.kind] ?? `kind #${d.kind}`,
        dataId: d.dataId,
        dropChance: d.denominator > 0 ? 1 / d.denominator : 0,
        denominator: d.denominator,
      };
      if (params.resolve_drops) {
        const name = resolveDropName(d.kind, d.dataId, items, weapons, armors);
        if (name !== undefined) entry.name = name;
      }
      return entry;
    });
}

function buildActions(
  enemy: RpgEnemy,
  params: GetEnemyParams,
  system: RpgSystem,
  statesData?: (RpgState | null)[],
  skillsData?: (RpgSkill | null)[],
) {
  return (enemy.actions ?? []).map((a) => {
    const entry: Record<string, unknown> = {
      skillId: a.skillId,
      conditionType: a.conditionType,
      conditionLabel: buildConditionLabel(a, system, statesData, params.resolve_actions),
      conditionParam1: a.conditionParam1,
      conditionParam2: a.conditionParam2,
      rating: a.rating,
    };
    if (params.resolve_actions) {
      entry.skillName = skillsData?.[a.skillId]?.name ?? `Skill #${a.skillId}`;
      // conditionTargetName for state (4) / switch (6) conditions
      if (a.conditionType === 4) {
        entry.conditionTargetName =
          statesData?.[a.conditionParam1]?.name ?? `State #${a.conditionParam1}`;
      } else if (a.conditionType === 6) {
        entry.conditionTargetName =
          system.switches?.[a.conditionParam1] ?? `Switch #${a.conditionParam1}`;
      }
    }
    return entry;
  });
}

/** Conflict = a conditional action shares a rating with an Always (type 0) action. */
function buildRatingConflicts(
  enemy: RpgEnemy,
  skillsData?: (RpgSkill | null)[],
) {
  const always = (enemy.actions ?? []).filter((a) => a.conditionType === 0);
  const conditional = (enemy.actions ?? []).filter((a) => a.conditionType !== 0);
  const conflicts: Array<Record<string, unknown>> = [];

  for (const c of conditional) {
    const clashing = always.filter((a) => a.rating === c.rating).map((a) => a.skillId);
    if (clashing.length > 0) {
      const entry: Record<string, unknown> = {
        conditionalActionSkillId: c.skillId,
        rating: c.rating,
        conflictsWithAlwaysActions: clashing,
        note:
          `This conditional action shares rating ${c.rating} with ${clashing.length} ` +
          `Always action(s). When its condition is met, it competes on equal footing ` +
          `with actions that are always valid, so it may fire less often than intended.`,
      };
      if (skillsData) {
        entry.conditionalActionSkillName =
          skillsData[c.skillId]?.name ?? `Skill #${c.skillId}`;
      }
      conflicts.push(entry);
    }
  }
  return conflicts;
}

function buildStatOverrideWarning(note: string) {
  const matched = STAT_OVERRIDE_PATTERNS.filter((re) => re.test(note)).map(
    (re) => re.source,
  );
  if (matched.length === 0) return undefined;
  return {
    detected: true as const,
    matchedPatterns: matched,
    note:
      "This enemy's note contains a stat-override notetag. The baseStats below " +
      "may not reflect the enemy's actual in-game stats — a plugin likely " +
      "computes them at runtime.",
  };
}

function formatOne(
  enemy: RpgEnemy,
  params: GetEnemyParams,
  system: RpgSystem,
  statesData: (RpgState | null)[] | undefined,
  skillsData: (RpgSkill | null)[] | undefined,
  items: (RpgItem | null)[] | undefined,
  weapons: (RpgWeapon | null)[] | undefined,
  armors: (RpgArmor | null)[] | undefined,
) {
  const s = enemy.params;
  const drops = buildDrops(enemy, params, items, weapons, armors);

  const result: Record<string, unknown> = {
    id: enemy.id,
    name: enemy.name,
    note: enemy.note,
    battler: { file: enemy.battlerName, hue: enemy.battlerHue },
    baseStats: {
      maxHp: s[0], maxMp: s[1], atk: s[2], def: s[3],
      matk: s[4], mdef: s[5], agi: s[6], luk: s[7],
    },
    baseStatsNote: BASE_STATS_NOTE,
    rewards: { exp: enemy.exp, gold: enemy.gold },
    dropCount: drops.length,
    drops,
    actions: buildActions(enemy, params, system, statesData, skillsData),
    actionsNote: ACTIONS_NOTE,
    traits: resolveTraits(
      enemy.traits,
      !!params.resolve_traits,
      system,
      statesData,
      skillsData,
    ),
    // trait code 62 (Special Flag), dataId 1 = Boss collapse effect
    hasBossCollapseEffect: (enemy.traits ?? []).some(
      (t) => t.code === 62 && t.dataId === 1,
    ),
  };

  if (params.flag_rating_conflicts) {
    const conflicts = buildRatingConflicts(enemy, skillsData);
    if (conflicts.length > 0) result.ratingConflicts = conflicts;
  }

  const statWarn = buildStatOverrideWarning(enemy.note);
  if (statWarn) result.statOverrideWarning = statWarn;

  if (params.search_troops) {
    const troops = readJson("data/Troops.json") as (RpgTroop | null)[];
    const troopRefs: Array<{ troopId: number; troopName: string; memberIndex: number }> = [];
    for (const troop of troops) {
      if (!troop) continue;
      troop.members.forEach((member, idx) => {
        if (member.enemyId === enemy.id) {
          troopRefs.push({
            troopId: troop.id,
            troopName: troop.name,
            memberIndex: idx, // 0-based
          });
        }
      });
    }
    result.troopRefs = troopRefs;
  }

  return result;
}

export function getEnemy(params: GetEnemyParams) {
  const enemies = readJson("data/Enemies.json") as (RpgEnemy | null)[];
  const system = readJson("data/System.json") as RpgSystem;

  const statesData =
    params.resolve_traits || params.resolve_actions
      ? (readJson("data/States.json") as (RpgState | null)[])
      : undefined;
  const skillsData =
    params.resolve_actions || params.resolve_traits || params.flag_rating_conflicts
      ? (readJson("data/Skills.json") as (RpgSkill | null)[])
      : undefined;
  const items = params.resolve_drops
    ? (readJson("data/Items.json") as (RpgItem | null)[])
    : undefined;
  const weapons = params.resolve_drops
    ? (readJson("data/Weapons.json") as (RpgWeapon | null)[])
    : undefined;
  const armors = params.resolve_drops
    ? (readJson("data/Armors.json") as (RpgArmor | null)[])
    : undefined;

  const { matches, matchWarning } = resolveQuery(enemies, params, "enemy");

  const filtered = matches.filter((m) => {
    if (params.min_exp !== undefined && m.record.exp < params.min_exp) return false;
    if (params.max_exp !== undefined && m.record.exp > params.max_exp) return false;
    return true;
  });

  const results = filtered.map((m) =>
    formatOne(m.record, params, system, statesData, skillsData, items, weapons, armors),
  );

  if (matchWarning && results[0]) {
    (results[0] as Record<string, unknown>).matchWarning = matchWarning;
  }

  return results.length === 1 ? results[0] : results;
}
