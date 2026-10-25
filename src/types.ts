// Shared type definitions for RPG Maker MZ data structures and tool helpers.
// These mirror the on-disk JSON shapes under $RPGMAKER_PROJECT_PATH/data/.
// Every top-level data array in RPG Maker MZ has `null` at index 0 — callers
// must filter nulls before iterating.

// ── Trait primitives ────────────────────────────────────────────────────────

export interface RawTrait {
  code: number;
  dataId: number;
  value: number;
}

export interface ResolvedTrait extends RawTrait {
  category: string;
  targetName: string;
  description: string;
}

// ── Cross-reference result shapes ───────────────────────────────────────────

export interface MapRef {
  mapId: number;
  mapName: string;
  eventId: number;
  eventName: string;
  page: number;
  commandIndex: number;
  commandCode: number;
  context: string;
}

export interface ShopRef {
  mapId: number;
  mapName: string;
  eventId: number;
  eventName: string;
  page: number;
  commandIndex: number;
  // null = use the item's default price; number = shop-specific override
  price: number | null;
}

// ── System.json ─────────────────────────────────────────────────────────────

export interface RpgPlugin {
  name: string;
  status?: boolean;
  description?: string;
  parameters?: Record<string, unknown>;
}

export interface RpgSystem {
  equipTypes: string[];
  elements: string[];
  skillTypes: string[];
  weaponTypes: string[];
  armorTypes: string[];
  switches?: string[];
  variables?: string[];
  plugins?: RpgPlugin[];
  [key: string]: unknown;
}

// ── Data records ────────────────────────────────────────────────────────────

export interface RpgActor {
  id: number;
  name: string;
  nickname: string;
  classId: number;
  initialLevel: number;
  maxLevel: number;
  characterName: string;
  characterIndex: number;
  faceName: string;
  faceIndex: number;
  battlerName: string;
  equips: number[];
  traits: RawTrait[];
  note: string;
  profile: string;
}

export interface RpgLearning {
  level: number;
  skillId: number;
  note: string;
}

export interface RpgClass {
  id: number;
  name: string;
  note: string;
  expParams: number[];
  params: number[][];
  learnings: RpgLearning[];
  traits: RawTrait[];
}

export interface RpgArmor {
  id: number;
  name: string;
  description: string;
  note: string;
  iconIndex: number;
  price: number;
  atypeId: number;
  etypeId: number;
  params: number[];
  traits: RawTrait[];
}

export interface RpgWeapon {
  id: number;
  name: string;
  description: string;
  note: string;
  iconIndex: number;
  price: number;
  wtypeId: number;
  etypeId: number;
  animationId: number;
  params: number[];
  traits: RawTrait[];
}

export interface RpgState {
  id: number;
  name: string;
  [key: string]: unknown;
}

export interface RpgEffect {
  code: number;
  dataId: number;
  value1: number;
  value2: number;
}

export interface RpgDamage {
  type: number;
  elementId: number;
  formula: string;
  variance: number;
  critical: boolean;
}

// Fields shared by items and skills (the "usable item" family).
export interface RpgUsableItem {
  id: number;
  name: string;
  iconIndex: number;
  description: string;
  note: string;
  occasion: number;
  scope: number;
  hitType: number;
  speed: number;
  repeats: number;
  successRate: number;
  tpGain: number;
  animationId: number;
  damage: RpgDamage;
  effects: RpgEffect[];
}

export interface RpgItem extends RpgUsableItem {
  itypeId: number;
  consumable: boolean;
  price: number;
}

export interface RpgSkill extends RpgUsableItem {
  stypeId: number;
  mpCost: number;
  tpCost: number;
  message1: string;
  message2: string;
  requiredWtypeId1: number;
  requiredWtypeId2: number;
  [key: string]: unknown;
}

export interface RpgDropItem {
  kind: number; // 1=item, 2=weapon, 3=armor, 0=none
  dataId: number;
  denominator: number;
}

export interface RpgEnemyAction {
  skillId: number;
  conditionType: number;
  conditionParam1: number;
  conditionParam2: number;
  rating: number;
}

export interface RpgEnemy {
  id: number;
  name: string;
  note: string;
  battlerName: string;
  battlerHue: number;
  params: number[];
  exp: number;
  gold: number;
  dropItems: RpgDropItem[];
  actions: RpgEnemyAction[];
  traits: RawTrait[];
  [key: string]: unknown;
}

// ── Animation (two coexisting schemas) ──────────────────────────────────────

export interface RpgFlashTimingMZ {
  frame: number;
  duration: number;
  color: [number, number, number, number];
  scope?: number;
}

export interface RpgSoundTiming {
  frame: number;
  se: { name: string; volume: number; pitch: number; pan: number };
}

export interface RpgAnimation {
  id: number;
  name: string;
  displayType?: number;
  // Effekseer (MZ native) fields
  effectName?: string;
  scale?: number;
  speed?: number;
  offsetX?: number;
  offsetY?: number;
  rotation?: { x: number; y: number; z: number };
  flashTimings?: RpgFlashTimingMZ[];
  soundTimings?: RpgSoundTiming[];
  // MV-compatible fields
  position?: number;
  frameMax?: number;
  frames?: number[][][];
  animation1Name?: string;
  animation1Hue?: number;
  animation2Name?: string;
  animation2Hue?: number;
  timings?: Array<{
    frame: number;
    flashScope?: number;
    flashColor?: [number, number, number, number];
    flashDuration?: number;
    se?: { name: string; volume: number; pitch: number; pan: number } | null;
  }>;
  [key: string]: unknown;
}

// ── Maps ────────────────────────────────────────────────────────────────────

export interface RpgMapInfo {
  id: number;
  name: string;
  [key: string]: unknown;
}

export interface RpgEventCommand {
  code: number;
  indent: number;
  parameters: unknown[];
}

export interface RpgEventPage {
  list: RpgEventCommand[];
  [key: string]: unknown;
}

export interface RpgEvent {
  id: number;
  name: string;
  pages: RpgEventPage[];
  [key: string]: unknown;
}

export interface RpgMap {
  events: (RpgEvent | null)[];
  [key: string]: unknown;
}

// ── Troops ──────────────────────────────────────────────────────────────────

export interface RpgTroopMember {
  enemyId: number;
  x: number;
  y: number;
  hidden: boolean;
}

export interface RpgTroopConditions {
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

export interface RpgTroopPage {
  conditions: RpgTroopConditions;
  list: RpgEventCommand[];
  span: number;
}

export interface RpgTroop {
  id: number;
  name: string;
  members: RpgTroopMember[];
  pages: RpgTroopPage[];
}

export interface RpgCommonEvent {
  id: number;
  name: string;
  trigger: number;
  switchId: number;
  list: RpgEventCommand[];
  [key: string]: unknown;
}
