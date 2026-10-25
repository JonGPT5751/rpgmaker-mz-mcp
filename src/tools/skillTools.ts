import { readJson } from "../utils/fileHandler.js";
import { resolveQuery } from "../utils/queryHelper.js";
import { buildUsableItemBase } from "../utils/usableResolver.js";
import { searchSkillUsers } from "../utils/skillSearch.js";
import type {
  RpgSkill,
  RpgSystem,
  RpgState,
  RpgCommonEvent,
  RpgAnimation,
  RpgActor,
  RpgClass,
  RpgEnemy,
} from "../types.js";

export interface GetSkillParams {
  name?: string;
  id?: number;
  all?: boolean;
  stypeId?: number;
  occasion?: number;
  resolve_effects?: boolean;
  resolve_damage?: boolean;
  resolve_animation?: boolean;
  resolve_types?: boolean;
  flag_config_issues?: boolean;
  search_users?: boolean;
}

const PLUGIN_COST_PATTERNS = [
  /<MP Cost:\s*\d+%>/i,
  /<HP Cost:\s*\d+%?>/i,
  /<Gold Cost:\s*\d+>/i,
  /<TP Cost:\s*\d+%>/i,
  /<Skill Cost:/i,
];

function buildCostSummary(mpCost: number, tpCost: number): string {
  if (mpCost === 0 && tpCost === 0) return "Free (no cost)";
  if (mpCost > 0 && tpCost === 0) return `${mpCost} MP`;
  if (mpCost === 0 && tpCost > 0) return `${tpCost} TP`;
  return `${mpCost} MP + ${tpCost} TP`;
}

function buildWeaponRequirement(
  w1: number,
  w2: number,
  system: RpgSystem,
): { label: string; names?: string[] } {
  const name = (id: number) => system.weaponTypes[id] ?? `WeaponType #${id}`;
  if (w1 === 0 && w2 === 0) return { label: "none" };
  if (w1 > 0 && w2 > 0) {
    return { label: `${name(w1)} OR ${name(w2)}`, names: [name(w1), name(w2)] };
  }
  const only = w1 > 0 ? w1 : w2;
  return { label: name(only), names: [name(only)] };
}

export function getSkill(params: GetSkillParams) {
  const skills = readJson("data/Skills.json") as (RpgSkill | null)[];
  const system = readJson("data/System.json") as RpgSystem;

  const statesData = params.resolve_effects
    ? (readJson("data/States.json") as (RpgState | null)[])
    : undefined;
  const commonEventsData = params.resolve_effects
    ? (readJson("data/CommonEvents.json") as (RpgCommonEvent | null)[])
    : undefined;
  const animationsData = params.resolve_animation
    ? (readJson("data/Animations.json") as (RpgAnimation | null)[])
    : undefined;

  const actorsData = params.search_users
    ? (readJson("data/Actors.json") as (RpgActor | null)[])
    : undefined;
  const classesData = params.search_users
    ? (readJson("data/Classes.json") as (RpgClass | null)[])
    : undefined;
  const enemiesData = params.search_users
    ? (readJson("data/Enemies.json") as (RpgEnemy | null)[])
    : undefined;

  const { matches, matchWarning } = resolveQuery(skills, params, "skill");

  const filtered = matches.filter((m) => {
    if (params.stypeId !== undefined && m.record.stypeId !== params.stypeId) return false;
    if (params.occasion !== undefined && m.record.occasion !== params.occasion) return false;
    return true;
  });

  const results = filtered.map((m) => {
    const skill = m.record;
    const base = buildUsableItemBase(
      skill,
      params,
      system,
      animationsData as Array<{ id: number; name: string } | null> | undefined,
      statesData,
      skills, // skillsData for effect code 43 resolution
      commonEventsData,
    );

    // System skills = the engine-reserved Attack (id 1) and Guard (id 2) slots,
    // which MZ hardcodes (attackSkillId()/guardSkillId()) and does NOT store in
    // System.json — plus any plugin-defined system skill that uses the standard
    // note phrase. The note text alone is fragile (wording/localization varies),
    // so the id check is the authoritative signal.
    const isSystemSkill =
      skill.id === 1 ||
      skill.id === 2 ||
      skill.note.includes("will be used when you select");
    const weaponReq = buildWeaponRequirement(
      skill.requiredWtypeId1,
      skill.requiredWtypeId2,
      system,
    );

    const result: Record<string, unknown> = {
      ...base,
      stypeId: skill.stypeId,
      stypeLabel:
        skill.stypeId === 0
          ? "none (not shown in skill menu)"
          : system.skillTypes[skill.stypeId] ?? `SkillType #${skill.stypeId}`,
      mpCost: skill.mpCost,
      tpCost: skill.tpCost,
      costSummary: buildCostSummary(skill.mpCost, skill.tpCost),
      message1: skill.message1,
      message2: skill.message2,
      requiredWtypeId1: skill.requiredWtypeId1,
      requiredWtypeId2: skill.requiredWtypeId2,
      weaponRequirement: weaponReq.label,
    };

    if (params.resolve_types) {
      result.stypeName =
        skill.stypeId === 0
          ? "none"
          : system.skillTypes[skill.stypeId] ?? `SkillType #${skill.stypeId}`;
      if (weaponReq.names) result.requiredWtypeNames = weaponReq.names;
    }

    // stypeWarning — omit when skill is a system skill (note check).
    if (skill.stypeId === 0 && !isSystemSkill) {
      result.stypeWarning =
        "Skills with stypeId 0 do not appear in player skill menus. This is " +
        "correct for system skills but may be a configuration error for custom " +
        "skills intended to be player-selectable.";
    }

    // zeroCostWarning
    if (!isSystemSkill && skill.stypeId > 0 && skill.mpCost === 0 && skill.tpCost === 0) {
      result.zeroCostWarning =
        "This player-selectable skill has no MP or TP cost. Verify this is " +
        "intentional and not a missing cost value.";
    }

    // tpNetNote — only when both cost and gain are positive.
    if (skill.tpCost > 0 && skill.tpGain > 0) {
      const net = skill.tpGain - skill.tpCost;
      result.tpNetNote = `Net TP change: ${net >= 0 ? "+" : ""}${net} (costs ${skill.tpCost}, gains ${skill.tpGain} back on use)`;
    }

    // messageNote — only when a message contains %1.
    if (skill.message1?.includes("%1") || skill.message2?.includes("%1")) {
      result.messageNote =
        "Message text uses %1 (the user's name is substituted at runtime).";
    }

    // mpCostNote — plugin cost notetags.
    const matchedCost = PLUGIN_COST_PATTERNS.filter((re) => re.test(skill.note));
    if (matchedCost.length > 0) {
      result.mpCostNote =
        "This skill's note contains plugin cost notetag(s); the actual resource " +
        "cost may differ from the mpCost/tpCost fields shown here.";
    }

    if (params.flag_config_issues) {
      const issues: Array<{ field: string; issue: string; advice: string }> = [];
      if (skill.damage.type > 0 && skill.damage.formula === "0") {
        issues.push({
          field: "damage.formula",
          issue: `Damage type is set (${skill.damage.type}) but the formula is "0".`,
          advice: "Provide a real damage formula or set the damage type to 0 (none).",
        });
      }
      if (issues.length > 0) result.configIssues = issues;
    }

    if (params.search_users && actorsData && classesData && enemiesData) {
      result.userRefs = searchSkillUsers(skill.id, actorsData, classesData, enemiesData);
    }

    return result;
  });

  if (matchWarning && results[0]) {
    (results[0] as Record<string, unknown>).matchWarning = matchWarning;
  }

  return results.length === 1 ? results[0] : results;
}
