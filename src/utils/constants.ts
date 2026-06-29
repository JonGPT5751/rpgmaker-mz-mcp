// Pure lookup tables for trait resolution and stat naming. These are stable
// RPG Maker MZ engine constants, not developer-extensible.

export const PARAM_NAMES: Record<number, string> = {
  0: "MaxHP", 1: "MaxMP", 2: "ATK", 3: "DEF",
  4: "MATK",  5: "MDEF",  6: "AGI", 7: "LUK",
};

// Lowercase-keyed param names used for params summary / activeParams output.
export const PARAM_KEYS: string[] = [
  "maxHp", "maxMp", "atk", "def", "matk", "mdef", "agi", "luk",
];

export const XPARAM_NAMES: Record<number, string> = {
  0: "Hit Rate",       1: "Evasion Rate",   2: "Critical Rate",
  3: "Critical Evade", 4: "Magic Evade",    5: "Magic Reflect",
  6: "Counter",        7: "HP Regen",       8: "MP Regen",     9: "TP Regen",
};

export const SPARAM_NAMES: Record<number, string> = {
  0: "Target Rate",  1: "Guard Effect",  2: "Recovery Effect",
  3: "Pharmacology", 4: "MP Cost Rate",  5: "TP Charge Rate",
  6: "Physical Dmg", 7: "Magical Dmg",   8: "Floor Dmg",      9: "EXP Gain",
};

export const SPECIAL_FLAG_NAMES: Record<number, string> = {
  0: "Auto-Battle", 1: "Guard", 2: "Substitute", 3: "Preserve TP",
};

export const PARTY_ABILITY_NAMES: Record<number, string> = {
  0: "Encounter Half",    1: "Encounter None",    2: "Cancel Surprise",
  3: "Raise Pre-Emptive", 4: "Gold Double",       5: "Drop Item Double",
};

// Stable engine constants.
export const ICONS_PER_ROW = 16;
export const PARAMS_LENGTH = 8;
export const MAX_CLASS_LEVEL = 99;
