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

// ── Batch 2: usable item / skill labels ─────────────────────────────────────

// Scope labels — shared by items and skills
export const SCOPE_LABELS: Record<number, string> = {
  0: "none", 1: "1 enemy", 2: "all enemies",
  3: "1 random enemy", 4: "2 random enemies",
  5: "3 random enemies", 6: "4 random enemies",
  7: "1 ally", 8: "all allies",
  9: "1 ally (KO'd)", 10: "all allies (KO'd)", 11: "user",
};

export const OCCASION_LABELS: Record<number, string> = {
  0: "always", 1: "battle_only", 2: "menu_only", 3: "never",
};

export const HIT_TYPE_LABELS: Record<number, string> = {
  0: "certain_hit", 1: "physical", 2: "magic",
};

export const DAMAGE_TYPE_LABELS: Record<number, string> = {
  0: "none", 1: "HP damage", 2: "MP damage",
  3: "HP recover", 4: "MP recover", 5: "HP drain", 6: "MP drain",
};

export const ITYPE_LABELS: Record<number, string> = {
  1: "regular", 2: "key", 3: "hidden_a", 4: "hidden_b",
};

// ── Batch 2: event command code names — used by get_common_event ─────────────

export const EVENT_CODE_NAMES: Record<number, string> = {
  0: "End / Block End",
  101: "Show Text", 401: "Show Text (line)",
  102: "Show Choices", 402: "Choice Branch", 403: "Choice Cancel", 404: "End Choices",
  103: "Input Number", 104: "Select Item",
  105: "Show Scrolling Text", 405: "Scrolling Text (line)",
  108: "Comment", 408: "Comment (cont.)",
  111: "Conditional Branch", 411: "Else", 412: "End If",
  112: "Loop", 413: "Loop End (Repeat)",
  113: "Break Loop", 115: "Exit Event", 117: "Call Common Event",
  118: "Label", 119: "Jump to Label",
  121: "Control Switches", 122: "Control Variables",
  123: "Control Self Switch", 124: "Control Timer",
  125: "Change Gold", 126: "Change Items",
  127: "Change Weapons", 128: "Change Armors", 129: "Change Party Member",
  201: "Transfer Player", 202: "Set Vehicle Location",
  203: "Set Event Location", 204: "Scroll Map",
  205: "Set Movement Route", 206: "Get on/off Vehicle",
  211: "Change Transparency", 212: "Show Animation",
  213: "Show Balloon Icon", 214: "Erase Event",
  216: "Change Player Followers", 217: "Gather Followers",
  221: "Fadeout Screen", 222: "Fadein Screen",
  223: "Tint Screen", 224: "Flash Screen", 225: "Shake Screen",
  230: "Wait", 231: "Show Picture", 232: "Move Picture",
  233: "Rotate Picture", 234: "Tint Picture", 235: "Erase Picture",
  236: "Set Weather Effect",
  241: "Play BGM", 242: "Fadeout BGM", 243: "Save BGM",
  244: "Replay BGM", 245: "Play BGS", 246: "Fadeout BGS",
  249: "Play ME", 250: "Play SE", 251: "Stop SE", 261: "Play Movie",
  301: "Battle Processing", 302: "Shop Processing", 303: "Name Input",
  311: "Change HP", 312: "Change MP", 313: "Change TP",
  314: "Change State", 315: "Change EXP", 316: "Change Level",
  317: "Change Parameter", 318: "Change Skill", 319: "Change Equipment",
  320: "Change Name", 321: "Change Class",
  322: "Change Actor Graphic", 323: "Change Actor Profile",
  // Battle event commands
  331: "Change Enemy HP", 332: "Change Enemy MP", 333: "Change Enemy TP",
  334: "Change Enemy State", 335: "Enemy Recovery All", 336: "Change Enemy Appear",
  337: "Show Animation (Battle)", 338: "Change Battle BGM",
  339: "Force Action", 340: "Abort Battle",
  351: "Open Menu Screen", 352: "Open Save Screen",
  353: "Game Over", 354: "Return to Title",
  355: "Script", 655: "Script (cont.)",
  356: "Plugin Command (MV)", 357: "Plugin Command (MZ)",
  601: "Battle Win", 602: "Battle Escape", 603: "Battle Lose", 604: "Battle End",
  605: "Shop Item",
};

// Structural codes excluded from commandSummary and logicalCount
export const STRUCTURAL_CODES = new Set([0, 404, 411, 412, 413, 601, 602, 603, 604]);

// ── Batch 3: state lookup tables ────────────────────────────────────────────

export const RESTRICTION_LABELS: Record<number, string> = {
  0: "none", 1: "attack enemy", 2: "attack anyone",
  3: "attack ally", 4: "cannot move",
};

export const AUTO_REMOVAL_LABELS: Record<number, string> = {
  0: "never", 1: "action end", 2: "turn end",
};

export const MOTION_LABELS: Record<number, string> = {
  0: "none", 1: "walk", 2: "wait", 3: "chant", 4: "guard", 5: "damage",
  6: "evade", 7: "thrust", 8: "swing", 9: "missile", 10: "skill",
  11: "spell", 12: "item", 13: "escape", 14: "victory", 15: "dying",
  16: "abnormal", 17: "sleep", 18: "dead",
};

export const OVERLAY_LABELS: Record<number, string> = {
  0: "none", 1: "poison", 2: "blind", 3: "paralysis", 4: "curse",
  5: "silence", 6: "rage", 7: "confusion", 8: "charm", 9: "sleep",
  10: "petrification",
};

// ── Batch 3: system terms defaults for hasCustomTerms detection ─────────────

export const DEFAULT_BASIC_TERMS = ["HP", "MP", "TP", "HP", "MP", "TP", "EXP", "LV"];
export const DEFAULT_PARAMS_TERMS = [
  "Max HP", "Max MP", "Attack", "Defense", "M.Attack", "M.Defense", "Agility", "Luck",
];
