# RPG Maker MZ MCP — Implementation Briefing 3
## Tools: `get_state`, `get_system`, `get_weapon`, `get_troop`

---

## Project state — what already exists

The MCP server now has these tools working and tested:

**Batch 1:** `ping`, `echo`, `get_maps`, `get_actor`, `get_animation`,
`get_armor`, `get_class`

**Batch 2 (just built):** `get_common_event`, `get_enemy`, `get_item`,
`get_skill`

The shared utils layer in `src/utils/` now contains:

- `fileHandler.ts` — `readJson()`, `zeroPad()`, `fileExists()`
- `constants.ts` — trait name tables, scope/occasion/hitType labels,
  `EVENT_CODE_NAMES`, `STRUCTURAL_CODES`, `ITYPE_LABELS`, `DAMAGE_TYPE_LABELS`
- `traitResolver.ts` — `resolveTraits()`, `resolveSingleTrait()`
- `shopSearch.ts` — `searchShopsForItem(itemId, itemKind)`
- `mapSearch.ts` — `searchMapsForActor()`
- `expFormula.ts` — `expForLevel()`
- `queryHelper.ts` — shared name/id/all resolution with `matchWarning`
- `usableResolver.ts` — `buildUsableItemBase()`, `resolveEffect()`,
  `resolveDamage()`, label decoders (shared by items and skills)
- `commonEventHelper.ts` — `getCodeName()`, `buildPreview()`,
  `buildConditionalPreview()`, `buildDependencies()`
- `skillSearch.ts` — `searchSkillUsers()`
- `enemyHelper.ts` — `buildConditionLabel()`
- `types.ts` — all shared RPG Maker type definitions

---

## Your task

Implement four new tools in this order:

1. **`get_weapon`** — nearly identical to `get_armor`, two new fields
2. **`get_state`** — new removal condition system, pattern detection
3. **`get_system`** — no query mode, project-level orientation tool
4. **`get_troop`** — battle encounters with enemy members and battle event pages

Also: **wire the `search_troops` stub in `get_enemy`** — it was deliberately
left as a stub returning `[]` until Troops.json was designed. Now that it is,
implement it properly (see Section D below).

---

## Architecture requirements for this batch

### New utility: `src/utils/troopHelper.ts`

Build this before `get_troop`. Export:

```typescript
export function extractBattleMemberRefs(
  list: any[],
  members: Array<{ memberIndex: number; editorIndex: number; enemyId: number; enemyName?: string }>
): Array<{ editorIndex: number; enemyId: number | null; enemyName?: string | null }>

export function extractAnimationRefs(list: any[]): Array<{ id: number }>

export function buildTroopConditionSummary(
  conditions: any,
  members: any[],
  system: any,
  actorsData?: any[]
): TroopConditionBlock
```

### No new utility needed for `get_weapon`
`get_weapon` reuses everything from `get_armor`. The only new logic is a
small shared helper for the `atypeId`/`wtypeId` branching — see the
"shared equip-item helper" note in Section A.

### No new utility needed for `get_state`
`get_state` reuses `resolveTraits()` from `traitResolver.ts`. The state-specific
`searchStateUsages()` function belongs in `src/tools/stateTools.ts` (it's
large enough to keep with the tool, not shared elsewhere).

### No new utility needed for `get_system`
`get_system` reads one JSON file and does no cross-file resolution. No shared
utility is needed.

---

## Section A — Tool 1: `get_weapon`

### Critical implementation notes

**`get_weapon` is `get_armor` with two substitutions.** Build it by starting
from the `get_armor` implementation and making these changes:

1. Read `Weapons.json` instead of `Armors.json`
2. Replace `atypeId` / `armorTypes[]` with `wtypeId` / `weaponTypes[]`
3. Replace trait code `52` with `51` for `resolve_equippers`
4. Replace shop kind `3` with `2` for `searchShopsForItem`
5. Replace drop kind `3` with `2` for `resolve_drops`
6. Add `animationId` field (weapon-specific)
7. Add `search_skills` flag (weapon-specific)
8. Add `etypeWarning` when `etypeId !== 1`

**Shared equip-item helper (extract now if not already done in batch 2):**
The core body of both `get_armor` and `get_weapon` — params parsing,
activeParams, traits, equippers scan, equipped-by scan, drops, shops — is
identical. Extract a shared `resolveEquipItemBase(item, params, system, ...)`:

```typescript
const isWeapon  = 'wtypeId' in item;
const typeId    = isWeapon ? item.wtypeId  : item.atypeId;
const typeArr   = isWeapon ? system.weaponTypes : system.armorTypes;
const traitCode = isWeapon ? 51 : 52;
const shopKind  = isWeapon ? 2  : 3;
const dropKind  = isWeapon ? 2  : 3;
```

**`wtypeId: 0` label:** `"none (no weapon type restriction)"` — not a
lookup into `weaponTypes[]` (index 0 is always empty string).

**`animationId: 0` label:** `"default (system attack animation)"` — NOT
`"none"`. A weapon `animationId: 0` means use the system default; it is
different from items/skills where `0` means no animation.

**`animationId` lookup:** only call `Animations.json` when `animationId > 0`.

**`etypeWarning`:** fire when `weapon.etypeId !== 1`. Label with the
actual slot name from `system.equipTypes[weapon.etypeId]`.

**`search_skills`:** scan `Skills.json` for `requiredWtypeId1` or
`requiredWtypeId2` matching `weapon.wtypeId`. When `wtypeId === 0`,
return `skillRefs: []` (not omitted — empty array is the correct result).

### Input interface

```typescript
interface GetWeaponParams {
  name?:                string;
  id?:                  number;
  all?:                 boolean;
  wtypeId?:             number;
  min_price?:           number;
  max_price?:           number;
  resolve_types?:       boolean;
  resolve_traits?:      boolean;
  resolve_animation?:   boolean;
  resolve_equippers?:   boolean;
  resolve_equipped_by?: boolean;
  resolve_drops?:       boolean;
  search_shops?:        boolean;
  search_skills?:       boolean;
}
```

### Output interface

```typescript
interface GetWeaponResult {
  id:          number;
  name:        string;
  iconIndex:   number;
  iconGrid:    { row: number; col: number };
  description: string;
  note:        string;
  price:       number;
  sellPrice:   number;
  etypeId:     number;
  etypeName?:  string;
  etypeWarning?: string;  // present if etypeId !== 1
  params: {
    maxHp: number; maxMp: number; atk: number; def: number;
    matk:  number; mdef: number;  agi: number; luk: number;
  };
  activeParams: Array<{ stat: string; value: number }>;
  traits:       RawTrait[] | ResolvedTrait[];
  wtypeId:      number;
  wtypeLabel:   string;   // "none (no weapon type restriction)" or resolved name
  wtypeName?:   string;   // present if resolve_types: true
  animationId:    number;
  animationLabel: string; // "default (system attack animation)" or "Animation #N"
  animationName?: string; // present if resolve_animation: true AND animationId > 0
  equipperRefs?:    Array<{ sourceFile: string; sourceId: number; sourceName: string; context: string }>;
  equippedByRefs?:  Array<{ actorId: number; actorName: string; slotIndex: number; slotName: string }>;
  dropRefs?:        Array<{ enemyId: number; enemyName: string; denominator: number; dropChance: number }>;
  shopRefs?:        ShopRef[];
  skillRefs?:       Array<{ skillId: number; skillName: string; context: string }>;
  matchWarning?:    string;
}
```

---

## Section B — Tool 2: `get_state`

### Critical implementation notes

**`stepToRemove` — singular, not plural.** The JSON field is `stepToRemove`
(singular). Reading `stepsToRemove` returns `undefined` silently. This is
confirmed by the official scripting reference.

**State #1 (Knockout) is special.** Detect with `state.id === 1`. When true:
- Set `isKnockout: true`
- Add `knockoutNote` explaining the special behavior
- Skip `flag_patterns` entirely (Knockout's removal conditions are
  irrelevant — it's engine-handled)

**Removal is a multi-flag OR system.** Any satisfied condition triggers removal.
Always build `activeSummary[]` listing ALL currently active conditions.
When none are active: `["No removal conditions active — permanent until explicitly removed"]`.

**`autoRemovalTiming: 0` ≠ permanent overall.** It means no turn countdown.
The state can still be removed by `removeAtBattleEnd`, `removeByDamage`, or
`removeByWalking`. Be precise — use `"Permanent (no turn countdown)"` for
the duration summary, not `"Permanent"` alone.

**`durationSummary` format:**
- `autoRemovalTiming: 0` → `"Permanent (no turn countdown)"`
- `min === max` → `"Fixed ${min} turn(s) (${timingLabel})"`
- `min !== max` → `"${min}–${max} turns (${timingLabel})"`

**Immortal state detection — two-tier, no VisuStella dependency:**
- **Primary (reliable):** code 62 in traits + structural permanence
  (`autoRemovalTiming === 0 AND !removeAtBattleEnd AND !removeByDamage`)
  → pattern `"immortal_state"`. The exact dataId meaning MUST be verified
  against live project data during this build phase — do not hardcode.
- **Secondary (hint only):** notetag patterns (`/<Immortal>/i`,
  `/<immortal state>/i`, `/<cannot die>/i`, `/<undying>/i`) with no
  trait signal → pattern `"possible_immortal_state"` with explicit note
  that detection is plugin-dependent and unverified.
- **Never depend solely on a VisuStella-specific notetag** as the primary
  detection mechanism.

**`fully_permanent`** fires independently from immortal detection when
ALL removal conditions are inactive. It is always a structural signal.

**`restriction_conflict_risk`** only fires when `restriction > 0` AND
`removeByRestriction === true`. Suppress for `restriction === 0`.

**`search_usages` loads 7 files.** Most expensive search in the project.
Includes a self-scan of `statesRaw` for cross-state trait references
(codes 13/14) — no extra file I/O since it's already loaded.

**`sourceType` for self-scan:** `'state_trait_rate'` and `'state_trait_resist'`
(distinct from `'trait_rate'` and `'trait_resist'` which cover actor/class/
armor/weapon/enemy sources).

### Input interface

```typescript
interface GetStateParams {
  name?:           string;
  id?:             number;
  all?:            boolean;
  restriction?:    0 | 1 | 2 | 3 | 4;
  resolve_traits?: boolean;
  search_usages?:  boolean;
  flag_patterns?:  boolean;
}
```

### Output interface

```typescript
interface GetStateResult {
  id:        number;
  name:      string;
  iconIndex: number;
  iconGrid:  { row: number; col: number };
  note:      string;
  isKnockout:    boolean;
  knockoutNote?: string;
  restriction:      number;
  restrictionLabel: string;
  priority:  number;
  motion:    number;   motionLabel:  string;
  overlay:   number;   overlayLabel: string;
  svNote:    string;   // "Only visible in Side View battle mode."
  removal: {
    atBattleEnd:            boolean;
    byRestriction:          boolean;
    autoRemovalTiming:      number;
    autoRemovalTimingLabel: 'never' | 'action end' | 'turn end';
    minTurns:               number;
    maxTurns:               number;
    durationSummary:        string;
    byDamage:               boolean;
    chanceByDamage:         number;
    byWalking:              boolean;
    stepToRemove:           number;   // NOTE: singular field name
    activeSummary:          string[];
  };
  messages: {
    actorInflicted:   string;
    enemyInflicted:   string;
    persists:         string;
    removed:          string;
    hasPlaceholder:   boolean;
    placeholderNote?: string;
  };
  traits: RawTrait[] | ResolvedTrait[];
  patternFlags?: Array<{ pattern: string; description: string; advice?: string }>;
  // pattern values: "immortal_state" | "possible_immortal_state" |
  //                 "restriction_conflict_risk" | "fully_permanent" | "silent_state"
  usageRefs?: Array<{
    sourceType:  'skill_inflict' | 'skill_remove' | 'item_inflict' | 'item_remove' |
                 'trait_rate' | 'trait_resist' |
                 'state_trait_rate' | 'state_trait_resist' |
                 'enemy_condition' | 'actor_trait' | 'class_trait' |
                 'armor_trait' | 'weapon_trait' | 'enemy_trait';
    sourceId:    number;
    sourceName:  string;
    detail:      string;
  }>;
  matchWarning?: string;
}
```

### Lookup tables to add to `src/utils/constants.ts`

```typescript
export const RESTRICTION_LABELS: Record<number, string> = {
  0: 'none', 1: 'attack enemy', 2: 'attack anyone',
  3: 'attack ally', 4: 'cannot move',
};
export const AUTO_REMOVAL_LABELS: Record<number, string> = {
  0: 'never', 1: 'action end', 2: 'turn end',
};
export const MOTION_LABELS: Record<number, string> = {
  0:'none', 1:'walk', 2:'wait', 3:'chant', 4:'guard', 5:'damage',
  6:'evade', 7:'thrust', 8:'swing', 9:'missile', 10:'skill',
  11:'spell', 12:'item', 13:'escape', 14:'victory', 15:'dying',
  16:'abnormal', 17:'sleep', 18:'dead',
};
export const OVERLAY_LABELS: Record<number, string> = {
  0:'none', 1:'poison', 2:'blind', 3:'paralysis', 4:'curse',
  5:'silence', 6:'rage', 7:'confusion', 8:'charm', 9:'sleep',
  10:'petrification',
};
```

---

## Section C — Tool 3: `get_system`

### Critical implementation notes

**No query mode.** There is exactly one `System.json`. The function takes
only optional flag parameters, no name/id/all.

**`system.plugins` may be undefined.** Confirmed in batch 1. Always guard:
`const plugins = system.plugins ?? []`. Never assume it's populated.

**`battleSystem: 2` is an error state.** Label it `"battle_test_ERROR"` and
surface a clear warning in `battleSystemNote`.

**`pluginCount` and `pluginNames` are always present** — no flag required.
These are the count and names of ACTIVE plugins only (`status: true`).

**`editMapId` is always present** — editor metadata useful for debugging
("what was the developer last working on?"). No gameplay effect.

**`termsSummary` is always present** — abbreviated form covering `hp`, `mp`,
`tp`, `exp`, `lv`, and all 8 `statNames`. Set `hasCustomTerms: true` if any
value differs from MZ defaults. Full `terms` object only with `include_terms: true`.

**`registrySizes` is always present** — just the lengths of all six type/
name arrays. Lets Claude know the project's vocabulary size before requesting
the full arrays.

**`windowTone` is NOT standard RGBA.** Each component is -255 to +255 (not
0–255). The fourth component is grey, not alpha. Always include the `note`
field explaining this.

**Named switches/variables** — `include_named_switches` and
`include_named_variables` return ONLY non-empty name entries with their IDs.
Filter: `name !== ""` AND `index > 0`. Also return the total count.

**`sounds[]` under `include_audio`** — return raw array, no positional
decoding needed.

### Input interface

```typescript
interface GetSystemParams {
  include_registries?:      boolean;
  include_named_switches?:  boolean;
  include_named_variables?: boolean;
  include_all_switches?:    boolean;
  include_all_variables?:   boolean;
  include_terms?:           boolean;
  include_audio?:           boolean;
  include_plugins?:         boolean;
}
```

### Output interface

```typescript
interface GetSystemResult {
  // Always present
  gameTitle:    string;
  versionId:    number;
  locale:       string;
  currencyUnit: string;
  editMapId:    number;
  editMapIdNote: string;  // "Editor metadata only — no gameplay effect..."
  battleSystem:      number;
  battleSystemLabel: 'front_view' | 'side_view' | 'battle_test_ERROR';
  battleSystemNote:  string;
  startPosition:     { mapId: number; x: number; y: number };
  options: {
    autosave: boolean; displayTp: boolean; drawTitle: boolean;
    extraExp: boolean; floorDeath: boolean; followers: boolean;
    slipDeath: boolean; transparent: boolean;
  };
  menu: {
    commands:      { items: boolean; skills: boolean; equip: boolean;
                     status: boolean; formation: boolean; save: boolean };
    itemCategories: { items: boolean; weapons: boolean; armors: boolean; keyItems: boolean };
    magicSkillTypeIds: number[];
  };
  windowTone:  { red: number; green: number; blue: number; grey: number; note: string };
  termsSummary: {
    hp: string; mp: string; tp: string; exp: string; lv: string;
    statNames: { maxHp: string; maxMp: string; atk: string; def: string;
                 matk: string; mdef: string; agi: string; luk: string };
    hasCustomTerms: boolean;
  };
  registrySizes: {
    elements: number; skillTypes: number; weaponTypes: number;
    armorTypes: number; equipTypes: number;
    switches: number; variables: number;
  };
  pluginCount: number;
  pluginNames: string[];

  // Conditional
  registries?: {
    elements: string[]; skillTypes: string[]; weaponTypes: string[];
    armorTypes: string[]; equipTypes: string[];
  };
  namedSwitches?:  Array<{ id: number; name: string }>;
  switchCount?:    number;
  namedVariables?: Array<{ id: number; name: string }>;
  variableCount?:  number;
  allSwitches?:    string[];
  allVariables?:   string[];
  terms?: {
    basic: string[]; params: string[]; commands: string[];
    messages: Record<string, string>;
  };
  audio?: {
    titleBgm: AudioEntry; battleBgm: AudioEntry; victoryMe: AudioEntry;
    defeatMe: AudioEntry; gameoverMe: AudioEntry; sounds: AudioEntry[];
  };
  plugins?: Array<{ name: string; status: boolean; description: string }>;
  pluginsNote?: string;
}

interface AudioEntry { name: string; volume: number; pitch: number; pan: number; }
```

---

## Section D — Tool 4: `get_troop` + wiring `get_enemy` stub

### Critical implementation notes

**Member indexing is 1-vs-0 inconsistent.** The `members[]` array is 0-indexed
(standard JSON). Battle event command parameters for member references (codes
331–337) use **1-based editor indexes**. `conditions.enemyIndex` is stored
0-based in JSON. Always expose BOTH in output: `memberIndex` (0-based) and
`editorIndex` (1-based = memberIndex + 1). Always normalize command previews
to say "Enemy member #N" using the editor (1-based) number.

**`pages[]` can be empty.** Valid for simple encounter troops. Not an error.

**`include_commands` defaults TRUE** — same convention as `get_common_event`.

**`dependencies` is always built per page** — same convention as
`get_common_event`. Extends the standard dependencies block with two
battle-specific arrays:
- `enemyMembersReferenced` — built by `extractBattleMemberRefs()`
- `animationsReferenced` — built by `extractAnimationRefs()`

**Battle-specific command codes** (add to `getCodeName()` in `commonEventHelper.ts`
if not already present):

```typescript
331: 'Change Enemy HP',      332: 'Change Enemy MP',
333: 'Change Enemy TP',      334: 'Change Enemy State',
335: 'Enemy Recovery All',   336: 'Change Enemy Appear',
337: 'Show Animation (Battle)', 338: 'Change Battle BGM',
339: 'Force Action',         340: 'Abort Battle',
```

**`buildPreview()` extensions for battle codes:**
- 331–334: `"Change Enemy member #${p[0]} [operation]"`
- 336: `"Reveal hidden enemy member #${p[0]}"`
- 337: `"Show Animation #${p[1]} on ${p[0] === -1 ? 'all' : p[0] === 0 ? 'active target' : 'member #'+p[0]}"`
- 339: `"Force Action: member #${p[1]} uses skill #${p[2]}"`
- 340: `"Abort Battle"`

**`span` labels and notes:**
- `0` → `"battle"`, `"Fires at most once per battle"`
- `1` → `"turn"`, `"Fires once per turn while conditions are met"`
- `2` → `"moment"`, `"Fires every frame while conditions are met (use with care)"`

**`flag_issues` checks (all three):**

1. **`empty_troop`:** `members.length === 0`
2. **`hidden_member_never_revealed`:** any `member.hidden === true` AND no
   `code: 336` anywhere across ALL pages' command lists
3. **`span_moment`:** any page with `span === 2` — ALWAYS flag, no conditions
4. **`span_battle_hp_threshold`:** any page with `enemyValid: true` AND
   `span === 0` — flag as advisory (once-per-battle HP page may miss if
   boss is healed above threshold)

**`search_map_encounters`** scans:
1. `mapData.encounterList[]` for entries where `enc.troopId === troopId`.
   Include `weight` and `regionSet` (empty = all regions) in result.
2. Map events for code `301` (Battle Processing) where `parameters[0] === 0`
   (fixed troop) AND `parameters[1] === troopId`.

**`resolve_conditions`** flag:
- Always resolve `conditions.switchId` from `system.switches[]` (already
  loaded)
- Load `Actors.json` lazily only if any page has `actorValid: true`

**Wiring `get_enemy` `search_troops` stub:**

```typescript
// In src/tools/enemyTools.ts, step 4h (currently returns []):
if (params.search_troops) {
  const troops_data = readJson('data/Troops.json') as (RpgTroop | null)[];
  result.troopRefs = [];
  for (const troop of troops_data) {
    if (!troop) continue;
    troop.members.forEach((member, idx) => {
      if (member.enemyId === enemy.id) {
        result.troopRefs!.push({
          troopId:     troop.id,
          troopName:   troop.name,
          memberIndex: idx,         // 0-based
        });
      }
    });
  }
}
```

### Input interface

```typescript
interface GetTroopParams {
  name?:                  string;
  id?:                    number;
  all?:                   boolean;
  has_enemy?:             number;
  has_pages?:             boolean;
  resolve_members?:       boolean;
  resolve_conditions?:    boolean;
  include_commands?:      boolean;   // default TRUE
  resolve_switch_name?:   boolean;
  flag_issues?:           boolean;
  search_map_encounters?: boolean;
}
```

### Output interface

```typescript
interface GetTroopResult {
  id:          number;
  name:        string;
  memberCount: number;
  members: Array<{
    memberIndex:  number;
    editorIndex:  number;
    enemyId:      number;
    enemyName?:   string;
    x:            number;
    y:            number;
    hidden:       boolean;
  }>;
  pageCount: number;
  hasPages:  boolean;
  pages: Array<{
    pageIndex:  number;
    conditions: {
      turnEnding:       boolean;
      turnValid:        boolean;
      turnA:            number;
      turnB:            number;
      turnSummary:      string;
      enemyValid:       boolean;
      enemyIndex:       number;
      enemyEditorIndex: number;
      enemyName?:       string;
      enemyHp:          number;
      enemyHpSummary:   string;
      actorValid:       boolean;
      actorId:          number;
      actorName?:       string;
      actorHp:          number;
      actorHpSummary:   string;
      switchValid:      boolean;
      switchId:         number;
      switchName?:      string;
      switchSummary:    string;
      activeSummary:    string[];
    };
    span:           number;
    spanLabel:      'battle' | 'turn' | 'moment';
    spanNote:       string;
    commandCount:   number;
    logicalCount:   number;
    commandSummary: Array<{ code: number; codeName: string; indent: number; preview: string }>;
    dependencies: {
      switchesRead:            Array<{ id: number; name?: string }>;
      switchesWritten:         Array<{ id: number; name?: string }>;
      variablesRead:           Array<{ id: number; name?: string }>;
      variablesWritten:        Array<{ id: number; name?: string }>;
      itemsReferenced:         Array<{ id: number }>;
      weaponsReferenced:       Array<{ id: number }>;
      armorsReferenced:        Array<{ id: number }>;
      actorsReferenced:        Array<{ id: number }>;
      commonEventsCalled:      Array<{ id: number; name?: string }>;
      enemyMembersReferenced:  Array<{ editorIndex: number; enemyId: number | null; enemyName?: string | null }>;
      animationsReferenced:    Array<{ id: number }>;
    };
    commands?: Array<{ code: number; codeName: string; indent: number; parameters: unknown[]; preview: string }>;
  }>;
  issueFlags?: Array<{ issue: string; description: string; advice?: string }>;
  encounterRefs?: Array<{
    sourceType:    'battle_processing' | 'map_encounter';
    mapId:         number;
    mapName:       string;
    weight?:       number;
    regionSet?:    number[];
    eventId?:      number;
    eventName?:    string;
    page?:         number;
    commandIndex?: number;
    context:       string;
  }>;
  matchWarning?: string;
}
```

---

## Shared constants additions for `src/utils/constants.ts`

```typescript
// Battle-specific command codes (add to EVENT_CODE_NAMES)
331: 'Change Enemy HP',      332: 'Change Enemy MP',
333: 'Change Enemy TP',      334: 'Change Enemy State',
335: 'Enemy Recovery All',   336: 'Change Enemy Appear',
337: 'Show Animation (Battle)', 338: 'Change Battle BGM',
339: 'Force Action',         340: 'Abort Battle',

// State lookup tables
export const RESTRICTION_LABELS: Record<number, string> = {
  0: 'none', 1: 'attack enemy', 2: 'attack anyone',
  3: 'attack ally', 4: 'cannot move',
};
export const AUTO_REMOVAL_LABELS: Record<number, string> = {
  0: 'never', 1: 'action end', 2: 'turn end',
};
export const MOTION_LABELS: Record<number, string> = {
  0:'none', 1:'walk', 2:'wait', 3:'chant', 4:'guard', 5:'damage',
  6:'evade', 7:'thrust', 8:'swing', 9:'missile', 10:'skill',
  11:'spell', 12:'item', 13:'escape', 14:'victory', 15:'dying',
  16:'abnormal', 17:'sleep', 18:'dead',
};
export const OVERLAY_LABELS: Record<number, string> = {
  0:'none', 1:'poison', 2:'blind', 3:'paralysis', 4:'curse',
  5:'silence', 6:'rage', 7:'confusion', 8:'charm', 9:'sleep',
  10:'petrification',
};

// System terms defaults for hasCustomTerms detection
export const DEFAULT_BASIC_TERMS  = ['HP','MP','TP','HP','MP','TP','EXP','LV'];
export const DEFAULT_PARAMS_TERMS = [
  'Max HP','Max MP','Attack','Defense','M.Attack','M.Defense','Agility','Luck'
];
```

---

## Suggested file additions

```
src/
  tools/
    weaponTools.ts     ← NEW: get_weapon
    stateTools.ts      ← NEW: get_state
    systemTools.ts     ← NEW: get_system
    troopTools.ts      ← NEW: get_troop
  utils/
    troopHelper.ts     ← NEW: extractBattleMemberRefs, extractAnimationRefs,
                               buildTroopConditionSummary
    (existing utils — add battle codes to constants.ts and state tables)
```

---

## Common pitfalls for this batch

1. **`stepToRemove` is singular** — not `stepsToRemove`. Silent `undefined`
   bug if wrong.

2. **State #1 (Knockout)** — skip `flag_patterns` entirely. Removal fields
   are engine-controlled and irrelevant.

3. **Immortal detection must NOT depend on VisuStella notetags as primary
   signal.** Primary = trait code 62 + structural permanence. Secondary =
   notetag scan labelled as plugin-dependent and unverified. The exact
   `dataId` meaning for code 62 must be confirmed against live project data
   during build.

4. **`restriction_conflict_risk`** only fires when `restriction > 0`. Never
   fire for `restriction === 0`.

5. **`system.plugins` may be undefined** — guard with `system.plugins ?? []`
   everywhere. Confirmed in batch 1.

6. **`battleSystem: 2`** is an error state — label as `"battle_test_ERROR"`
   and warn.

7. **`windowTone` is NOT standard RGBA** — range is -255 to +255, fourth
   component is grey not alpha.

8. **`get_weapon` `animationId: 0`** = default system animation, NOT "none".
   This differs from Skills/Items where `0` means no animation.

9. **`get_weapon` `wtypeId: 0`** = no type restriction (any actor can equip).
   Label as `"none (no weapon type restriction)"`, not an empty string.

10. **Troop member indexing** — `members[]` is 0-based, battle event command
    parameters are 1-based. `conditions.enemyIndex` is 0-based. Always
    expose both as `memberIndex` (0-based) and `editorIndex` (1-based).

11. **`span: 2` (Moment) — always flag** in `flag_issues`, unconditionally.

12. **`include_commands` defaults TRUE** in `get_troop` — matching the
    convention established in `get_common_event`.

13. **`get_system` has no query mode** — no name/id/all parameters. All
    parameters are optional content flags.

14. **`search_skills` in `get_weapon` when `wtypeId === 0`** — return
    `skillRefs: []` (empty array), not omitted.

---

## Definition of done

- `get_weapon({ name: "Long Sword", resolve_types: true })` returns `wtypeLabel`
  from `system.weaponTypes[]`, `animationLabel: "Animation #6"`, no `etypeWarning`
- `get_weapon({ id: 1, search_skills: true })` returns `skillRefs[]` with
  skills requiring that weapon type
- `get_weapon({ id: X })` where weapon has `wtypeId: 0` returns
  `wtypeLabel: "none (no weapon type restriction)"`
- `get_state({ id: 1 })` returns `isKnockout: true`, `knockoutNote`, no
  `patternFlags`
- `get_state({ name: "Poison", flag_patterns: true })` returns appropriate
  pattern flags where applicable; `restriction_conflict_risk` never fires
  when `restriction === 0`
- `get_state({ id: X, search_usages: true })` returns `usageRefs` including
  `state_trait_rate` / `state_trait_resist` entries from cross-state trait scan
- `get_system()` returns orientation snapshot with `battleSystemLabel`,
  `termsSummary`, `registrySizes`, `pluginNames`, `editMapId`
- `get_system({ include_registries: true, include_named_switches: true })`
  returns all type arrays and only named (non-empty) switch entries
- `get_system({ battleSystem: 2 scenario })` returns `battleSystemLabel: "battle_test_ERROR"`
- `get_troop({ id: 1, resolve_members: true })` returns members with
  `enemyName`, both `memberIndex` and `editorIndex`
- `get_troop({ id: 1, flag_issues: true })` flags `span_moment` for any
  `span: 2` page unconditionally
- `get_troop({ id: 1, search_map_encounters: true })` returns encounter refs
  with `weight` and `regionSet` for map encounter entries
- `get_enemy({ id: 1, search_troops: true })` now returns real `troopRefs`
  (not empty stub)
- TypeScript compiles without errors
- All four tools registered in `index.ts` and visible in MCP tool list
