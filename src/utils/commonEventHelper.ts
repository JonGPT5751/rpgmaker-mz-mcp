import { EVENT_CODE_NAMES } from "./constants.js";
import type { RpgSystem, RpgEventCommand, RpgCommonEvent } from "../types.js";

export interface NamedRef {
  id: number;
  name?: string;
}

export interface DependenciesBlock {
  switchesRead: NamedRef[];
  switchesWritten: NamedRef[];
  variablesRead: NamedRef[];
  variablesWritten: NamedRef[];
  itemsReferenced: Array<{ id: number }>;
  weaponsReferenced: Array<{ id: number }>;
  armorsReferenced: Array<{ id: number }>;
  actorsReferenced: Array<{ id: number }>;
  commonEventsCalled: NamedRef[];
}

export function getCodeName(code: number): string {
  return EVENT_CODE_NAMES[code] ?? `Unknown (code ${code})`;
}

const VAR_COMPARISON: Record<number, string> = {
  0: "==", 1: ">=", 2: "<=", 3: ">", 4: "<", 5: "!=",
};

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "…" : s;
}

function switchName(id: number, system: RpgSystem, resolveNames?: boolean): string {
  if (resolveNames && system.switches && system.switches[id]) {
    return `${id}:${system.switches[id]}`;
  }
  return `#${id}`;
}

function varName(id: number, system: RpgSystem, resolveNames?: boolean): string {
  if (resolveNames && system.variables && system.variables[id]) {
    return `${id}:${system.variables[id]}`;
  }
  return `#${id}`;
}

/** Preview for a Conditional Branch command (code 111), keyed by param type. */
export function buildConditionalPreview(
  params: unknown[],
  system: RpgSystem,
  resolveNames?: boolean,
): string {
  const type = params[0] as number;
  switch (type) {
    case 0: // switch
      return `If Switch [${switchName(params[1] as number, system, resolveNames)}] is ${
        params[2] === 0 ? "ON" : "OFF"
      }`;
    case 1: {
      // variable
      const lhs = varName(params[1] as number, system, resolveNames);
      const op = VAR_COMPARISON[params[4] as number] ?? "?";
      const rhs =
        params[2] === 0
          ? String(params[3])
          : `Variable [${varName(params[3] as number, system, resolveNames)}]`;
      return `If Variable [${lhs}] ${op} ${rhs}`;
    }
    case 2: // self switch
      return `If Self Switch ${params[1]} is ${params[2] === 0 ? "ON" : "OFF"}`;
    case 3: // timer
      return `If Timer ${params[2] === 0 ? "≥" : "≤"} ${params[1]}s`;
    case 4: // actor — generic form only
      return `If Actor #${params[1]} [condition ${params[2]}]`;
    case 5: // enemy
      return `If Enemy #${params[1]} [condition ${params[2]}]`;
    case 6: // character
      return `If Character #${params[1]} facing ${params[2]}`;
    case 7: // gold
      return `If Gold ${params[2] === 0 ? "≥" : params[2] === 1 ? "≤" : "<"} ${params[1]}`;
    case 8: // item
      return `If party has Item #${params[1]}`;
    case 9: // weapon
      return `If party has Weapon #${params[1]}`;
    case 10: // armor
      return `If party has Armor #${params[1]}`;
    case 11: // button
      return `If Button "${params[1]}" pressed`;
    case 12: // script
      return `If Script: ${truncate(String(params[1]), 60)}`;
    case 13: // vehicle
      return `If riding vehicle #${params[1]}`;
    default:
      return `Conditional Branch (type ${type})`;
  }
}

/** Human-readable one-line preview for a single event command. */
export function buildPreview(
  cmd: RpgEventCommand,
  system: RpgSystem,
  resolveNames?: boolean,
): string {
  const p = cmd.parameters;
  switch (cmd.code) {
    case 101: {
      const face = p[0] ? `face: ${p[0]}` : "no face";
      return `Show Text (${face})`;
    }
    case 401:
      return `"${truncate(String(p[0]), 50)}"`;
    case 102:
      return `Show Choices: ${JSON.stringify(p[0])}`;
    case 108:
    case 408:
      return `Comment: ${truncate(String(p[0]), 50)}`;
    case 111:
      return buildConditionalPreview(p, system, resolveNames);
    case 117:
      return `Call Common Event #${p[0]}`;
    case 121: {
      const [start, end, value] = p as number[];
      const range = start === end ? switchName(start, system, resolveNames)
                                  : `${switchName(start, system, resolveNames)}..${switchName(end, system, resolveNames)}`;
      return `Control Switch [${range}] = ${value === 0 ? "ON" : "OFF"}`;
    }
    case 122: {
      const [start, end, op] = p as number[];
      const ops: Record<number, string> = { 0: "=", 1: "+=", 2: "-=", 3: "*=", 4: "/=", 5: "%=" };
      const range = start === end ? varName(start, system, resolveNames)
                                  : `${varName(start, system, resolveNames)}..${varName(end, system, resolveNames)}`;
      return `Control Variable [${range}] ${ops[op] ?? "="} …`;
    }
    case 123:
      return `Control Self Switch ${p[0]} = ${p[1] === 0 ? "ON" : "OFF"}`;
    case 125: {
      const [op, , value] = p as number[];
      return `Change Gold ${op === 0 ? "+" : "-"}${value}`;
    }
    case 126:
      return `Change Items: Item #${p[0]}`;
    case 127:
      return `Change Weapons: Weapon #${p[0]}`;
    case 128:
      return `Change Armors: Armor #${p[0]}`;
    case 201: {
      const [, mapId, x, y] = p as number[];
      return `Transfer Player → Map ${mapId} (${x}, ${y})`;
    }
    case 212:
      return `Show Animation #${p[2]}`;
    case 230: {
      const frames = p[0] as number;
      return `Wait ${frames} frames (~${(frames / 60).toFixed(2)}s)`;
    }
    case 241:
      return `Play BGM: ${(p[0] as { name?: string })?.name ?? "?"}`;
    case 245:
      return `Play BGS: ${(p[0] as { name?: string })?.name ?? "?"}`;
    case 249:
      return `Play ME: ${(p[0] as { name?: string })?.name ?? "?"}`;
    case 250:
      return `Play SE: ${(p[0] as { name?: string })?.name ?? "?"}`;
    case 355:
    case 655:
      return `Script: ${truncate(String(p[0]), 60)}`;
    case 356:
      return `Plugin Command (MV): ${truncate(String(p[0]), 60)}`;
    case 357:
      return `Plugin: ${p[0]} › ${p[1]}`;
    case 301:
      return `Battle Processing`;
    case 302:
      return `Shop Processing`;
    // ── Battle event commands (member refs use 1-based editor index) ──
    case 331:
      return `Change Enemy member #${p[0]} HP`;
    case 332:
      return `Change Enemy member #${p[0]} MP`;
    case 333:
      return `Change Enemy member #${p[0]} TP`;
    case 334:
      return `Change Enemy member #${p[0]} State`;
    case 335:
      return `Enemy member #${p[0]} Recover All`;
    case 336:
      return `Reveal hidden enemy member #${p[0]}`;
    case 337: {
      const target = p[0] === -1 ? "all" : p[0] === 0 ? "active target" : `member #${p[0]}`;
      return `Show Animation #${p[1]} on ${target}`;
    }
    case 338:
      return `Change Battle BGM: ${(p[0] as { name?: string })?.name ?? "?"}`;
    case 339:
      return `Force Action: member #${p[1]} uses skill #${p[2]}`;
    case 340:
      return `Abort Battle`;
    default:
      return getCodeName(cmd.code);
  }
}

/** Aggregates and deduplicates all data references made by a command list. */
export function buildDependencies(
  list: RpgEventCommand[],
  system: RpgSystem,
  resolveNames?: boolean,
  commonEventsRaw?: (RpgCommonEvent | null)[],
): DependenciesBlock {
  const switchesRead = new Set<number>();
  const switchesWritten = new Set<number>();
  const variablesRead = new Set<number>();
  const variablesWritten = new Set<number>();
  const items = new Set<number>();
  const weapons = new Set<number>();
  const armors = new Set<number>();
  const actors = new Set<number>();
  const commonEvents = new Set<number>();

  for (const cmd of list) {
    const p = cmd.parameters as number[];
    switch (cmd.code) {
      case 111: // Conditional Branch
        if (p[0] === 0) switchesRead.add(p[1]);
        else if (p[0] === 1) {
          variablesRead.add(p[1]);
          if (p[2] === 1) variablesRead.add(p[3]); // compared against another variable
        } else if (p[0] === 8) items.add(p[1]);
        else if (p[0] === 9) weapons.add(p[1]);
        else if (p[0] === 10) armors.add(p[1]);
        else if (p[0] === 4) actors.add(p[1]);
        break;
      case 121: // Control Switches (range)
        for (let id = p[0]; id <= p[1]; id++) switchesWritten.add(id);
        break;
      case 122: // Control Variables (range) — operand may read another variable
        for (let id = p[0]; id <= p[1]; id++) variablesWritten.add(id);
        if (p[3] === 1 && typeof p[4] === "number") variablesRead.add(p[4]);
        break;
      case 117: // Call Common Event
        commonEvents.add(p[0]);
        break;
      case 126: // Change Items
        items.add(p[0]);
        break;
      case 127: // Change Weapons
        weapons.add(p[0]);
        break;
      case 128: // Change Armors
        armors.add(p[0]);
        break;
      case 311: case 312: case 313: case 314: case 315:
      case 316: case 317: case 318: case 319:
        // designation form: [0=fixed/1=variable, actorId, ...]
        if (p[0] === 0) actors.add(p[1]);
        break;
      case 320: case 321: case 322: case 323:
        // actorId is the first parameter for these
        actors.add(p[0]);
        break;
    }
  }

  const named = (id: number, arr?: string[]): NamedRef =>
    resolveNames && arr && arr[id] ? { id, name: arr[id] } : { id };

  const ceName = (id: number): NamedRef => {
    const nm = commonEventsRaw?.[id]?.name;
    return nm ? { id, name: nm } : { id };
  };

  return {
    switchesRead: [...switchesRead].sort((a, b) => a - b).map((id) => named(id, system.switches)),
    switchesWritten: [...switchesWritten].sort((a, b) => a - b).map((id) => named(id, system.switches)),
    variablesRead: [...variablesRead].sort((a, b) => a - b).map((id) => named(id, system.variables)),
    variablesWritten: [...variablesWritten].sort((a, b) => a - b).map((id) => named(id, system.variables)),
    itemsReferenced: [...items].sort((a, b) => a - b).map((id) => ({ id })),
    weaponsReferenced: [...weapons].sort((a, b) => a - b).map((id) => ({ id })),
    armorsReferenced: [...armors].sort((a, b) => a - b).map((id) => ({ id })),
    actorsReferenced: [...actors].sort((a, b) => a - b).map((id) => ({ id })),
    commonEventsCalled: [...commonEvents].sort((a, b) => a - b).map((id) => ceName(id)),
  };
}
