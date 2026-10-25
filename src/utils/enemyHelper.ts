import type { RpgSystem, RpgState } from "../types.js";

interface EnemyAction {
  skillId: number;
  conditionType: number;
  conditionParam1: number;
  conditionParam2: number;
  rating: number;
}

/**
 * Builds a human-readable label for an enemy action's condition.
 * conditionType: 0=Always, 1=Turn, 2=HP%, 3=MP%, 4=State, 5=Party Level, 6=Switch
 */
export function buildConditionLabel(
  action: EnemyAction,
  system: RpgSystem,
  statesData?: (RpgState | null)[],
  resolveNames?: boolean,
): string {
  const p1 = action.conditionParam1;
  const p2 = action.conditionParam2;
  switch (action.conditionType) {
    case 0:
      return "Always";
    case 1:
      // Turn condition: p1 = turn offset, p2 = turn interval
      return p2 > 0
        ? `Turn ${p1} + ${p2}× (every ${p2} turns starting turn ${p1})`
        : `Turn ${p1}`;
    case 2:
      return `HP between ${Math.round(p1 * 100)}% and ${Math.round(p2 * 100)}%`;
    case 3:
      return `MP between ${Math.round(p1 * 100)}% and ${Math.round(p2 * 100)}%`;
    case 4: {
      const name =
        resolveNames && statesData
          ? statesData[p1]?.name ?? `State #${p1}`
          : `State #${p1}`;
      return `Target is affected by ${name}`;
    }
    case 5:
      return `Party level ≥ ${p1}`;
    case 6: {
      const name =
        resolveNames && system.switches
          ? system.switches[p1] ?? `Switch #${p1}`
          : `Switch #${p1}`;
      return `Switch [${name}] is ON`;
    }
    default:
      return `Unknown condition type ${action.conditionType}`;
  }
}
