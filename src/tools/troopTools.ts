import { readJson, zeroPad } from "../utils/fileHandler.js";
import { resolveQuery } from "../utils/queryHelper.js";
import { STRUCTURAL_CODES } from "../utils/constants.js";
import { getCodeName, buildPreview, buildDependencies } from "../utils/commonEventHelper.js";
import {
  extractBattleMemberRefs,
  extractAnimationRefs,
  buildTroopConditionSummary,
  type TroopMemberInfo,
} from "../utils/troopHelper.js";
import type {
  RpgTroop,
  RpgTroopPage,
  RpgSystem,
  RpgEnemy,
  RpgActor,
  RpgCommonEvent,
  RpgMapInfo,
  RpgMap,
} from "../types.js";

export interface GetTroopParams {
  name?: string;
  id?: number;
  all?: boolean;
  has_enemy?: number;
  has_pages?: boolean;
  resolve_members?: boolean;
  resolve_conditions?: boolean;
  include_commands?: boolean; // default TRUE
  resolve_switch_name?: boolean;
  flag_issues?: boolean;
  search_map_encounters?: boolean;
}

const SPAN_LABELS: Record<number, "battle" | "turn" | "moment"> = {
  0: "battle",
  1: "turn",
  2: "moment",
};
const SPAN_NOTES: Record<number, string> = {
  0: "Fires at most once per battle",
  1: "Fires once per turn while conditions are met",
  2: "Fires every frame while conditions are met (use with care)",
};

function buildMembers(
  troop: RpgTroop,
  enemies: (RpgEnemy | null)[] | undefined,
): TroopMemberInfo[] & Array<Record<string, unknown>> {
  return troop.members.map((mem, idx) => {
    const info: Record<string, unknown> & TroopMemberInfo = {
      memberIndex: idx,
      editorIndex: idx + 1,
      enemyId: mem.enemyId,
      x: mem.x,
      y: mem.y,
      hidden: mem.hidden,
    } as Record<string, unknown> & TroopMemberInfo;
    if (enemies) {
      const enemyName = enemies[mem.enemyId]?.name;
      if (enemyName !== undefined) info.enemyName = enemyName;
    }
    return info;
  }) as TroopMemberInfo[] & Array<Record<string, unknown>>;
}

function buildPage(
  page: RpgTroopPage,
  pageIndex: number,
  params: GetTroopParams,
  system: RpgSystem,
  members: TroopMemberInfo[],
  commonEventsRaw: (RpgCommonEvent | null)[],
  actorsData: (RpgActor | null)[] | undefined,
) {
  const includeCommands = params.include_commands !== false;
  const resolveNames = !!params.resolve_switch_name;
  const list = page.list ?? [];
  const logical = list.filter((c) => !STRUCTURAL_CODES.has(c.code));

  const commandSummary = list
    .filter((c) => (c.indent === 0 || c.indent === 1) && !STRUCTURAL_CODES.has(c.code))
    .map((c) => ({
      code: c.code,
      codeName: getCodeName(c.code),
      indent: c.indent,
      preview: buildPreview(c, system, resolveNames),
    }));

  const baseDeps = buildDependencies(list, system, resolveNames, commonEventsRaw);
  const dependencies = {
    ...baseDeps,
    enemyMembersReferenced: extractBattleMemberRefs(list, members),
    animationsReferenced: extractAnimationRefs(list),
  };

  const conditions = params.resolve_conditions
    ? buildTroopConditionSummary(page.conditions, members, system, actorsData)
    : buildTroopConditionSummary(page.conditions, members, system, undefined);

  const out: Record<string, unknown> = {
    pageIndex,
    conditions,
    span: page.span,
    spanLabel: SPAN_LABELS[page.span] ?? `span #${page.span}`,
    spanNote: SPAN_NOTES[page.span] ?? "",
    commandCount: list.length,
    logicalCount: logical.length,
    commandSummary,
    dependencies,
  };

  if (includeCommands) {
    out.commands = list.map((c) => ({
      code: c.code,
      codeName: getCodeName(c.code),
      indent: c.indent,
      parameters: c.parameters,
      preview: buildPreview(c, system, resolveNames),
    }));
  }

  return out;
}

function buildIssueFlags(troop: RpgTroop) {
  const flags: Array<{ issue: string; description: string; advice?: string }> = [];

  if (troop.members.length === 0) {
    flags.push({
      issue: "empty_troop",
      description: "This troop has no members — a battle against it would start empty.",
      advice: "Add at least one enemy member, or remove the troop if unused.",
    });
  }

  // hidden_member_never_revealed: any hidden member AND no code 336 anywhere.
  const hasHidden = troop.members.some((m) => m.hidden);
  if (hasHidden) {
    const anyReveal = troop.pages.some((pg) =>
      (pg.list ?? []).some((c) => c.code === 336),
    );
    if (!anyReveal) {
      flags.push({
        issue: "hidden_member_never_revealed",
        description:
          "A member is flagged hidden but no page contains a 'Change Enemy Appear' (code 336) command to reveal it.",
        advice: "Add a Change Enemy Appear command, or unhide the member if it should start visible.",
      });
    }
  }

  troop.pages.forEach((pg, idx) => {
    if (pg.span === 2) {
      flags.push({
        issue: "span_moment",
        description: `Page ${idx} uses span 'moment' (fires every frame while its conditions hold).`,
        advice: "Ensure the page's conditions and commands are cheap and idempotent; moment spans run constantly.",
      });
    }
    if (pg.conditions?.enemyValid && pg.span === 0) {
      flags.push({
        issue: "span_battle_hp_threshold",
        description: `Page ${idx} has an enemy-HP condition with span 'battle' (once per battle). If the enemy is healed back above the threshold, the page won't fire again.`,
        advice: "Consider span 'turn' if the page should re-evaluate the HP threshold each turn.",
      });
    }
  });

  return flags;
}

function searchMapEncounters(troopId: number) {
  const refs: Array<Record<string, unknown>> = [];
  let mapInfos: (RpgMapInfo | null)[] = [];
  try {
    mapInfos = readJson("data/MapInfos.json") as (RpgMapInfo | null)[];
  } catch {
    return refs;
  }

  for (const mapInfo of mapInfos) {
    if (!mapInfo) continue;
    let mapData: RpgMap & { encounterList?: Array<{ troopId: number; weight: number; regionSet: number[] }> };
    try {
      mapData = readJson(`data/Map${zeroPad(mapInfo.id, 3)}.json`) as typeof mapData;
    } catch {
      continue;
    }

    // Random encounter list.
    for (const enc of mapData.encounterList ?? []) {
      if (enc.troopId === troopId) {
        refs.push({
          sourceType: "map_encounter",
          mapId: mapInfo.id,
          mapName: mapInfo.name,
          weight: enc.weight,
          regionSet: enc.regionSet ?? [],
          context:
            (enc.regionSet && enc.regionSet.length > 0)
              ? `Random encounter (weight ${enc.weight}) in regions ${enc.regionSet.join(", ")}`
              : `Random encounter (weight ${enc.weight}) across all regions`,
        });
      }
    }

    // Battle Processing events (code 301, fixed troop).
    for (const event of mapData.events ?? []) {
      if (!event) continue;
      event.pages.forEach((page, pageIdx) => {
        page.list.forEach((cmd, cmdIdx) => {
          if (cmd.code === 301 && cmd.parameters[0] === 0 && cmd.parameters[1] === troopId) {
            refs.push({
              sourceType: "battle_processing",
              mapId: mapInfo.id,
              mapName: mapInfo.name,
              eventId: event.id,
              eventName: event.name,
              page: pageIdx,
              commandIndex: cmdIdx,
              context: "Event runs Battle Processing against this troop",
            });
          }
        });
      });
    }
  }
  return refs;
}

export function getTroop(params: GetTroopParams) {
  const troops = readJson("data/Troops.json") as (RpgTroop | null)[];
  const system = readJson("data/System.json") as RpgSystem;
  const commonEvents = readJson("data/CommonEvents.json") as (RpgCommonEvent | null)[];

  const enemies =
    params.resolve_members || params.resolve_conditions
      ? (readJson("data/Enemies.json") as (RpgEnemy | null)[])
      : undefined;

  const { matches, matchWarning } = resolveQuery(troops, params, "troop");

  const filtered = matches.filter((m) => {
    if (params.has_enemy !== undefined &&
        !m.record.members.some((mem) => mem.enemyId === params.has_enemy))
      return false;
    if (params.has_pages !== undefined) {
      const has = (m.record.pages ?? []).length > 0;
      if (has !== params.has_pages) return false;
    }
    return true;
  });

  // Load Actors lazily only if some page has an actor condition.
  const needsActors =
    params.resolve_conditions &&
    filtered.some((m) => (m.record.pages ?? []).some((pg) => pg.conditions?.actorValid));
  const actorsData = needsActors
    ? (readJson("data/Actors.json") as (RpgActor | null)[])
    : undefined;

  const results = filtered.map((m) => {
    const troop = m.record;
    const members = buildMembers(troop, enemies);
    const memberInfos: TroopMemberInfo[] = members as unknown as TroopMemberInfo[];

    const result: Record<string, unknown> = {
      id: troop.id,
      name: troop.name,
      memberCount: troop.members.length,
      members,
      pageCount: (troop.pages ?? []).length,
      hasPages: (troop.pages ?? []).length > 0,
      pages: (troop.pages ?? []).map((pg, idx) =>
        buildPage(pg, idx, params, system, memberInfos, commonEvents, actorsData),
      ),
    };

    if (params.flag_issues) {
      const flags = buildIssueFlags(troop);
      if (flags.length > 0) result.issueFlags = flags;
    }
    if (params.search_map_encounters) {
      result.encounterRefs = searchMapEncounters(troop.id);
    }

    return result;
  });

  if (matchWarning && results[0]) {
    (results[0] as Record<string, unknown>).matchWarning = matchWarning;
  }

  return results.length === 1 ? results[0] : results;
}
