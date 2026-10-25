import { readJson, zeroPad } from "../utils/fileHandler.js";
import { resolveQuery } from "../utils/queryHelper.js";
import { STRUCTURAL_CODES } from "../utils/constants.js";
import {
  getCodeName,
  buildPreview,
  buildDependencies,
} from "../utils/commonEventHelper.js";
import type {
  RpgCommonEvent,
  RpgSystem,
  RpgEventCommand,
  RpgMapInfo,
  RpgMap,
} from "../types.js";

export interface GetCommonEventParams {
  name?: string;
  id?: number;
  all?: boolean;
  trigger?: number;
  include_commands?: boolean; // default TRUE
  resolve_switch_name?: boolean;
  search_callers?: boolean;
  check_parallel_safety?: boolean;
}

const TRIGGER_LABELS: Record<number, "none" | "autorun" | "parallel"> = {
  0: "none",
  1: "autorun",
  2: "parallel",
};

/** Scan for Loop (112) blocks lacking Break Loop (113) / Exit Event (115). */
function checkParallelSafety(list: RpgEventCommand[]) {
  let hasUnterminatedLoop = false;
  for (let i = 0; i < list.length; i++) {
    if (list[i].code !== 112) continue;
    const loopIndent = list[i].indent;
    let terminated = false;
    for (let j = i + 1; j < list.length; j++) {
      const c = list[j];
      if (c.code === 413 && c.indent === loopIndent) break; // loop end
      if ((c.code === 113 || c.code === 115) && c.indent >= loopIndent) {
        terminated = true;
        break;
      }
    }
    if (!terminated) hasUnterminatedLoop = true;
  }
  return {
    hasUnterminatedLoop,
    warning: hasUnterminatedLoop
      ? "This parallel event contains a Loop with no Break Loop or Exit Event " +
        "Processing. Parallel events run every frame — an unterminated loop can " +
        "freeze the game."
      : "No unterminated loops detected.",
  };
}

/** Search maps, common events, items, and skills for calls to this event. */
function searchCallers(eventId: number) {
  const refs: Array<Record<string, unknown>> = [];

  // Map events — code 117 (Call Common Event).
  let mapInfos: (RpgMapInfo | null)[] = [];
  try {
    mapInfos = readJson("data/MapInfos.json") as (RpgMapInfo | null)[];
  } catch {
    mapInfos = [];
  }
  for (const mapInfo of mapInfos) {
    if (!mapInfo) continue;
    let mapData: RpgMap;
    try {
      mapData = readJson(`data/Map${zeroPad(mapInfo.id, 3)}.json`) as RpgMap;
    } catch {
      continue;
    }
    for (const event of mapData.events ?? []) {
      if (!event) continue;
      event.pages.forEach((page, pageIdx) => {
        page.list.forEach((cmd, cmdIdx) => {
          if (cmd.code === 117 && cmd.parameters[0] === eventId) {
            refs.push({
              sourceType: "map_event",
              sourceId: event.id,
              sourceName: event.name,
              mapId: mapInfo.id,
              mapName: mapInfo.name,
              eventId: event.id,
              eventName: event.name,
              page: pageIdx,
              commandIndex: cmdIdx,
              context: `Map event calls this common event`,
            });
          }
        });
      });
    }
  }

  // Other common events — code 117.
  const commonEvents = readJson("data/CommonEvents.json") as (RpgCommonEvent | null)[];
  for (const ce of commonEvents) {
    if (!ce || ce.id === eventId) continue;
    ce.list.forEach((cmd, cmdIdx) => {
      if (cmd.code === 117 && cmd.parameters[0] === eventId) {
        refs.push({
          sourceType: "common_event",
          sourceId: ce.id,
          sourceName: ce.name,
          commandIndex: cmdIdx,
          context: `Common event "${ce.name}" calls this common event`,
        });
      }
    });
  }

  // Items and skills — effect code 44 (Common Event).
  const scanUsables = (
    file: string,
    sourceType: "item" | "skill",
  ) => {
    let data: Array<{ id: number; name: string; effects?: Array<{ code: number; dataId: number }> } | null>;
    try {
      data = readJson(`data/${file}`) as typeof data;
    } catch {
      return;
    }
    for (const rec of data) {
      if (!rec) continue;
      if ((rec.effects ?? []).some((e) => e.code === 44 && e.dataId === eventId)) {
        refs.push({
          sourceType,
          sourceId: rec.id,
          sourceName: rec.name,
          context: `${sourceType} "${rec.name}" calls this common event via effect`,
        });
      }
    }
  };
  scanUsables("Items.json", "item");
  scanUsables("Skills.json", "skill");

  return refs;
}

function formatOne(
  ce: RpgCommonEvent,
  params: GetCommonEventParams,
  system: RpgSystem,
  commonEventsRaw: (RpgCommonEvent | null)[],
) {
  const includeCommands = params.include_commands !== false; // default TRUE
  const resolveNames = !!params.resolve_switch_name;
  const list = ce.list ?? [];

  const logicalList = list.filter((c) => !STRUCTURAL_CODES.has(c.code));

  const commandSummary = list
    .filter((c) => (c.indent === 0 || c.indent === 1) && !STRUCTURAL_CODES.has(c.code))
    .map((c) => ({
      code: c.code,
      codeName: getCodeName(c.code),
      indent: c.indent,
      preview: buildPreview(c, system, resolveNames),
    }));

  const result: Record<string, unknown> = {
    id: ce.id,
    name: ce.name,
    trigger: ce.trigger,
    triggerLabel: TRIGGER_LABELS[ce.trigger] ?? `trigger #${ce.trigger}`,
    switchId: ce.switchId,
    switchNote:
      ce.trigger === 0
        ? "N/A — this event is called explicitly only (trigger: none)"
        : `This event runs while switch #${ce.switchId} is ON.`,
    commandCount: list.length,
    logicalCount: logicalList.length,
    commandSummary,
    dependencies: buildDependencies(list, system, resolveNames, commonEventsRaw),
  };

  if (resolveNames && ce.trigger !== 0) {
    result.switchName = system.switches?.[ce.switchId] ?? `Switch #${ce.switchId}`;
  }

  if (includeCommands) {
    result.commands = list.map((c) => ({
      code: c.code,
      codeName: getCodeName(c.code),
      indent: c.indent,
      parameters: c.parameters,
      preview: buildPreview(c, system, resolveNames),
    }));
  }

  if (params.check_parallel_safety && ce.trigger === 2) {
    const safety = checkParallelSafety(list);
    if (safety.hasUnterminatedLoop) result.parallelSafetyWarning = safety;
  }

  if (params.search_callers) {
    result.callerRefs = searchCallers(ce.id);
  }

  return result;
}

export function getCommonEvent(params: GetCommonEventParams) {
  const commonEvents = readJson("data/CommonEvents.json") as (RpgCommonEvent | null)[];
  const system = readJson("data/System.json") as RpgSystem;

  const { matches, matchWarning } = resolveQuery(
    commonEvents,
    params,
    "common event",
  );

  const filtered = matches.filter(
    (m) => params.trigger === undefined || m.record.trigger === params.trigger,
  );

  const results = filtered.map((m) =>
    formatOne(m.record, params, system, commonEvents),
  );

  if (matchWarning && results[0]) {
    (results[0] as Record<string, unknown>).matchWarning = matchWarning;
  }

  return results.length === 1 ? results[0] : results;
}
