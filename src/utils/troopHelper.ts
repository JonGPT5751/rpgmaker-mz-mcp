import type { RpgSystem, RpgEventCommand, RpgActor } from "../types.js";

export interface TroopMemberInfo {
  memberIndex: number; // 0-based
  editorIndex: number; // 1-based (memberIndex + 1)
  enemyId: number;
  enemyName?: string;
}

export interface BattleMemberRef {
  editorIndex: number;
  enemyId: number | null;
  enemyName?: string | null;
}

export interface TroopConditionBlock {
  turnEnding: boolean;
  turnValid: boolean;
  turnA: number;
  turnB: number;
  turnSummary: string;
  enemyValid: boolean;
  enemyIndex: number;
  enemyEditorIndex: number;
  enemyName?: string;
  enemyHp: number;
  enemyHpSummary: string;
  actorValid: boolean;
  actorId: number;
  actorName?: string;
  actorHp: number;
  actorHpSummary: string;
  switchValid: boolean;
  switchId: number;
  switchName?: string;
  switchSummary: string;
  activeSummary: string[];
}

/**
 * Scans a battle-event command list for enemy member references (codes 331–337,
 * 339) and returns unique 1-based editor indexes, cross-referenced against the
 * troop's members for enemy id/name. Codes 331–336 carry the member index in
 * parameters[0]; 339 (Force Action) carries it in parameters[1].
 */
export function extractBattleMemberRefs(
  list: RpgEventCommand[],
  members: TroopMemberInfo[],
): BattleMemberRef[] {
  const seen = new Set<number>();
  const refs: BattleMemberRef[] = [];

  const record = (editorIndex: number) => {
    if (editorIndex <= 0 || seen.has(editorIndex)) return;
    seen.add(editorIndex);
    // members[] is 0-based; editorIndex is 1-based.
    const member = members[editorIndex - 1];
    refs.push({
      editorIndex,
      enemyId: member ? member.enemyId : null,
      enemyName: member ? member.enemyName ?? null : null,
    });
  };

  for (const cmd of list) {
    const p = cmd.parameters as number[];
    switch (cmd.code) {
      case 331: case 332: case 333: case 334: case 335: case 336:
        record(p[0]);
        break;
      case 337:
        // Show Animation: p[0] target (-1 all, 0 active, else member). Only a
        // concrete member index counts as a member reference.
        if (typeof p[0] === "number" && p[0] > 0) record(p[0]);
        break;
      case 339:
        record(p[1]);
        break;
    }
  }
  return refs;
}

/** Scans for Show Animation (Battle) code 337 and returns unique animation IDs. */
export function extractAnimationRefs(list: RpgEventCommand[]): Array<{ id: number }> {
  const seen = new Set<number>();
  for (const cmd of list) {
    if (cmd.code === 337) {
      const animId = (cmd.parameters as number[])[1];
      if (typeof animId === "number" && animId > 0) seen.add(animId);
    }
  }
  return [...seen].sort((a, b) => a - b).map((id) => ({ id }));
}

interface RawConditions {
  turnEnding: boolean;
  turnValid: boolean;
  turnA: number;
  turnB: number;
  enemyValid: boolean;
  enemyIndex: number;
  enemyHp: number;
  actorValid: boolean;
  actorId: number;
  actorHp: number;
  switchValid: boolean;
  switchId: number;
}

/** Decodes a page's conditions object into human-readable summary strings. */
export function buildTroopConditionSummary(
  conditions: RawConditions,
  members: TroopMemberInfo[],
  system: RpgSystem,
  actorsData?: (RpgActor | null)[],
): TroopConditionBlock {
  const enemyEditorIndex = conditions.enemyIndex + 1;
  const member = members[conditions.enemyIndex];
  const actor = actorsData?.[conditions.actorId];

  const turnSummary = conditions.turnEnding
    ? "At turn end"
    : conditions.turnB > 0
      ? `Turn ${conditions.turnA} + ${conditions.turnB}× (every ${conditions.turnB} turns from turn ${conditions.turnA})`
      : `Turn ${conditions.turnA}`;

  const enemyName = member?.enemyName;
  const enemyHpSummary = `Enemy member #${enemyEditorIndex}${
    enemyName ? ` (${enemyName})` : ""
  } HP ≤ ${conditions.enemyHp}%`;

  const actorName = actor?.name;
  const actorHpSummary = `Actor #${conditions.actorId}${
    actorName ? ` (${actorName})` : ""
  } HP ≤ ${conditions.actorHp}%`;

  const switchName = system.switches?.[conditions.switchId];
  const switchSummary = `Switch #${conditions.switchId}${
    switchName ? ` [${switchName}]` : ""
  } is ON`;

  const activeSummary: string[] = [];
  if (conditions.turnValid) activeSummary.push(turnSummary);
  if (conditions.enemyValid) activeSummary.push(enemyHpSummary);
  if (conditions.actorValid) activeSummary.push(actorHpSummary);
  if (conditions.switchValid) activeSummary.push(switchSummary);
  if (activeSummary.length === 0) {
    activeSummary.push("No conditions — page runs unconditionally (based on span)");
  }

  const block: TroopConditionBlock = {
    turnEnding: conditions.turnEnding,
    turnValid: conditions.turnValid,
    turnA: conditions.turnA,
    turnB: conditions.turnB,
    turnSummary,
    enemyValid: conditions.enemyValid,
    enemyIndex: conditions.enemyIndex,
    enemyEditorIndex,
    enemyHp: conditions.enemyHp,
    enemyHpSummary,
    actorValid: conditions.actorValid,
    actorId: conditions.actorId,
    actorHp: conditions.actorHp,
    actorHpSummary,
    switchValid: conditions.switchValid,
    switchId: conditions.switchId,
    switchSummary,
    activeSummary,
  };
  if (enemyName) block.enemyName = enemyName;
  if (actorName) block.actorName = actorName;
  if (switchName) block.switchName = switchName;
  return block;
}
