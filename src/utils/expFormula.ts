/**
 * Computes the EXP required to reach a given level using the RPG Maker MZ
 * formula. expParams = [basis, extra, accelerationA, accelerationB].
 */
export function expForLevel(level: number, expParams: number[]): number {
  const basis = expParams[0];
  const extra = expParams[1];
  const acc_a = expParams[2];
  const acc_b = expParams[3];
  return Math.round(
    (basis *
      Math.pow(level - 1, 0.9 + acc_a / 250) *
      level *
      (level + 1)) /
      (6 + Math.pow(level, 2) / 50 / acc_b) +
      (level - 1) * extra,
  );
}
