# RPG Maker MZ MCP — Implementation Briefing 2
## Tools: `get_common_event`, `get_enemy`, `get_item`, `get_skill`

---

## Project state — what already exists

The MCP server at `rpgmaker-mz-mcp` already has these tools working and
tested against the live project (`Western_Animation_Test`):

- `ping`, `echo` — keep as-is
- `get_maps` — keep as-is
- `get_actor` — fully built, replaces old `get_actors` stub
- `get_animation` — fully built
- `get_armor` — fully built
- `get_class` — fully built

The shared utils layer in `src/utils/` already contains:

- `fileHandler.ts` — `readJson()`, `zeroPad()`, `fileExists()`
- `constants.ts` — `PARAM_NAMES`, `XPARAM_NAMES`, `SPARAM_NAMES`,
  `SPECIAL_FLAG_NAMES`, `PARTY_ABILITY_NAMES`
- `traitResolver.ts` — `resolveTraits()`, `resolveSingleTrait()`
- `shopSearch.ts` — `searchShopsForItem(itemId, itemKind)`
- `mapSearch.ts` — `searchMapsForActor()`
- `expFormula.ts` — `expForLevel()`
- `queryHelper.ts` — shared name/id/all resolution with `matchWarning`
- `types.ts` — `RawTrait`, `ResolvedTrait`, `MapRef`, `ShopRef`,
  `RpgSystem`, `RpgActor`, `RpgAnimation`, `RpgArmor`, `RpgClass`

---

## Your task

Implement four new tools in this order:

1. **`get_enemy`** — builds on existing `resolveTraits`, new `actions[]` AI logic
2. **`get_common_event`** — entirely new command-list machinery
3. **`get_item`** — requires a new `src/utils/usableResolver.ts` shared utility
4. **`get_skill`** — almost free once `usableResolver.ts` exists

**Do not change any existing tools or utils.** Extend only.

---

## Architecture requirements for this batch

### New shared utility: `src/utils/usableResolver.ts`

`get_item` and `get_skill` share ~80% of their schema (`damage`, `effects`,
`scope`, `hitType`, `occasion`, `repeats`, `successRate`, `tpGain`,
`animationId`). Build this file first. Export from it:

```typescript
export function buildUsableItemBase(
  usable: any,
  params: any,
  system: RpgSystem,
  animationsData?: any[],
  statesData?: any[],
  skillsData?: any[],
  commonEventsData?: any[]
): Partial<GetItemResult>

export function resolveEffect(
  e: { code: number; dataId: number; value1: number; value2: number },
  shouldResolve: boolean,
  statesData?: any[],
  skillsData?: any[],
  commonEventsData?: any[]
): EffectEntry

export function resolveDamage(damage: any, shouldResolve: boolean, system: RpgSystem): DamageBlock
export function decodeScopeLabel(scope: number): string
export function decodeOccasionLabel(occasion: number): string
export function decodeHitTypeLabel(hitType: number): string
export function decodeDamageTypeLabel(type: number): string
```

### New shared utility: `src/utils/commonEventHelper.ts`

The event command code name table and preview builder are used only by
`get_common_event`, but they are large enough to warrant their own file:

```typescript
export function getCodeName(code: number): string
export function buildPreview(cmd: any, system: RpgSystem, resolveNames?: boolean): string
export function buildConditionalPreview(params: any[], system: RpgSystem, resolveNames?: boolean): string
export function buildDependencies(list: any[], system: RpgSystem, resolveNames?: boolean): DependenciesBlock
```

### New shared utility: `src/utils/skillSearch.ts`

```typescript
export function searchSkillUsers(
  skillId: number,
  actorsData: any[],
  classesData: any[],
  enemiesData: any[]
): SkillUserRef[]
```

### New utility: `src/utils/enemyHelper.ts`

```typescript
export function buildConditionLabel(
  action: any,
  system: RpgSystem,
  statesData?: any[],
  resolveNames?: boolean
): string
```

---

## Tool 1 — `get_enemy`

### Critical implementation notes

**`params[]` semantics are completely different from Weapons/Armors.**
For enemies, `params[]` is the enemy's ACTUAL stat values at battle start —
not bonuses added to a curve. There is no class, no growth curve, nothing
else contributing. Always label the output field `baseStats` (not `params`)
and always include `baseStatsNote` in every response:

```
"Unlike Weapons.json/Armors.json params, these are the enemy's actual stat
values at battle start, evaluated directly — not bonuses added to a curve.
There is no separate class or growth curve backing an enemy's stats. Custom
stat-scaling plugins (e.g. enemy level systems) typically override these via
the note field rather than modifying this array."
```

**`dropItems[]` empty slots must be filtered.** The array always has entries
for every slot even if empty — empty slots have `kind: 0`. Filter them before
presenting. Do NOT hardcode the array length as 3 — iterate the full array
defensively.

**`actions[]` are evaluated as a SET, not a sequence.** Include `actionsNote`
in every response:
```
"These actions are evaluated as a set, not a sequence. At each turn, the
engine collects every action whose condition is currently true, then
weight-selects among them using rating (higher rating = more likely, not
guaranteed). Two simultaneously-valid actions with equal rating have roughly
equal selection probability."
```

**`hasBossCollapseEffect`:** trait code 62, dataId 1. Verify this dataId
against the live project data before finalising — inspect actual Enemies.json
trait entries during the build to confirm.

**`statOverrideWarning`:** scan `enemy.note` for these patterns before
returning. Omit the field entirely (do not set to null) when nothing matches:

```typescript
const STAT_OVERRIDE_PATTERNS = [
  /<Custom Enemy Parameters>/i,
  /<Custom Base Param Formula>/i,
  /<Base Parameters on Class:\s*\d+>/i,
  /<CParams:/i,
  /<enemy[ _]level/i,
];
```

**`search_troops` is STUBBED.** Include the flag in the input schema and
return an empty `troopRefs: []` for now. Troops.json has not yet been
designed. Wire it properly when that tool is built.

**`flag_rating_conflicts`:** only check conditional actions against
Always-type actions (conditionType 0). Do not check conditional-vs-conditional.

### Input interface

```typescript
interface GetEnemyParams {
  name?:                 string;
  id?:                   number;
  all?:                  boolean;
  min_exp?:              number;
  max_exp?:              number;
  resolve_drops?:        boolean;
  resolve_actions?:      boolean;
  resolve_traits?:       boolean;
  flag_rating_conflicts?: boolean;
  search_troops?:        boolean;  // STUBBED — returns [] until Troops tool built
}
```

### Output interface

```typescript
interface GetEnemyResult {
  id:            number;
  name:          string;
  note:          string;
  battler:       { file: string; hue: number };
  baseStats: {
    maxHp: number; maxMp: number; atk: number; def: number;
    matk:  number; mdef: number;  agi: number; luk: number;
  };
  baseStatsNote: string;   // always present — see text above
  rewards:       { exp: number; gold: number };
  dropCount:     number;   // count of non-empty slots only
  drops: Array<{
    kind:        1 | 2 | 3;
    kindLabel:   'item' | 'weapon' | 'armor';
    dataId:      number;
    dropChance:  number;     // 1 / denominator
    denominator: number;
    name?:       string;     // present if resolve_drops: true
  }>;
  actions: Array<{
    skillId:              number;
    skillName?:           string;
    conditionType:        number;
    conditionLabel:       string;
    conditionParam1:      number;
    conditionParam2:      number;
    rating:               number;
    conditionTargetName?: string;
  }>;
  actionsNote:   string;   // always present — see text above
  ratingConflicts?: Array<{
    conditionalActionSkillId:    number;
    conditionalActionSkillName?: string;
    rating:                      number;
    conflictsWithAlwaysActions:  number[];
    note:                        string;
  }>;
  traits:                 RawTrait[] | ResolvedTrait[];
  hasBossCollapseEffect:  boolean;
  statOverrideWarning?: {
    detected:        true;
    matchedPatterns: string[];
    note:            string;
  };
  troopRefs?: Array<{ troopId: number; troopName: string; memberIndex: number }>;
  matchWarning?: string;
}
```

---

## Tool 2 — `get_common_event`

### Critical implementation notes

**`commandSummary` includes indent 0 AND indent 1.** Not just top-level.
The summary should show direct children of branches/loops so Claude can
see what's inside a conditional without requesting the full command list.
Exclude structural end markers (`code: 0, 404, 411, 412, 413, 601, 602,
603, 604`) from the summary at both levels.

**`include_commands` defaults to TRUE.** Unlike other flags, the command
list is included by default. Set it to false only when the caller explicitly
passes `include_commands: false`.

**`dependencies` is ALWAYS built** — no flag required. It's a cheap pass
over the already-loaded list. It tells Claude which switches, variables,
items, weapons, armors, actors, and common events the event's logic touches.
This is the bridge to the planned Debug tier.

**`resolve_switch_name` does DOUBLE DUTY:** it resolves the event-level
`switchId` AND substitutes switch/variable names inside `buildPreview` and
`buildConditionalPreview` calls. Both use `system.switches[]` and
`system.variables[]` which are already loaded.

**`switchId` is meaningless when `trigger === 0`.** Surface `switchNote`
as `"N/A — this event is called explicitly only (trigger: none)"` in that
case regardless of the raw `switchId` value.

**`parse_commands` / tree reconstruction is DEFERRED to v2.** Do not
implement `commandTree` or `parseCommandTree`. The flat list with `indent`
and `preview` is sufficient for v1.

**`dependencies` naming scope:**
- `switchesRead/Written` and `variablesRead/Written` → resolve names from
  `system.switches[]` and `system.variables[]` (already loaded) when
  `resolve_switch_name: true`
- `commonEventsCalled` → resolve names from `commonEventsRaw` (already
  loaded as the source data) — free, always named
- `itemsReferenced`, `weaponsReferenced`, `armorsReferenced`,
  `actorsReferenced` → return bare IDs only in v1; loading four more files
  unconditionally is too expensive. Add `resolve_dependency_names` flag
  in a future pass if needed.

**`check_parallel_safety`** only applies when `trigger === 2`. Scan for
`code: 112` (Loop) blocks that contain no `code: 113` (Break Loop) or
`code: 115` (Exit Event Processing).

**Event command code table** — the full table is in the design doc. Key
codes for `buildPreview` to handle well:
- 101/401: Show Text (face setup + body lines)
- 111: Conditional Branch (decode type → switch/var/actor/item check)
- 117: Call Common Event → show target ID
- 121/122: Control Switches/Variables → show ID and operation
- 201: Transfer Player → show map ID and coords
- 230: Wait → show frames and converted seconds
- 250: Play SE → show audio name
- 355: Script → truncate to 60 chars
- 357: Plugin Command → show plugin name and command name

**Conditional Branch (code 111) type 4 (actor condition):** do NOT fully
decode. Return `"If Actor #N [condition M]"` — the generic form is sufficient.

### Input interface

```typescript
interface GetCommonEventParams {
  name?:                  string;
  id?:                    number;
  all?:                   boolean;
  trigger?:               0 | 1 | 2;
  include_commands?:      boolean;   // default TRUE
  resolve_switch_name?:   boolean;
  search_callers?:        boolean;
  check_parallel_safety?: boolean;
}
```

### Output interface

```typescript
interface GetCommonEventResult {
  id:           number;
  name:         string;
  trigger:      number;
  triggerLabel: 'none' | 'autorun' | 'parallel';
  switchId:     number;
  switchName?:  string;    // present if resolve_switch_name: true AND trigger !== 0
  switchNote:   string;    // always present
  commandCount: number;    // total list[] entries including end markers
  logicalCount: number;    // entries excluding structural end markers
  commandSummary: Array<{  // indent 0 and 1 only, excluding end markers
    code:     number;
    codeName: string;
    indent:   number;
    preview:  string;
  }>;
  dependencies: {           // always present, no flag
    switchesRead:       Array<{ id: number; name?: string }>;
    switchesWritten:    Array<{ id: number; name?: string }>;
    variablesRead:      Array<{ id: number; name?: string }>;
    variablesWritten:   Array<{ id: number; name?: string }>;
    itemsReferenced:    Array<{ id: number }>;
    weaponsReferenced:  Array<{ id: number }>;
    armorsReferenced:   Array<{ id: number }>;
    actorsReferenced:   Array<{ id: number }>;
    commonEventsCalled: Array<{ id: number; name?: string }>;
  };
  commands?: Array<{        // present if include_commands: true (default)
    code:       number;
    codeName:   string;
    indent:     number;
    parameters: unknown[];
    preview:    string;
  }>;
  parallelSafetyWarning?: {
    hasUnterminatedLoop: boolean;
    warning:             string;
  };
  callerRefs?: Array<{
    sourceType:    'map_event' | 'common_event' | 'item' | 'skill';
    sourceId:      number;
    sourceName:    string;
    mapId?:        number;
    mapName?:      string;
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

## Tool 3 — `get_item`

### Critical implementation notes

**`itypeId` is hardcoded 1–4 — do NOT look up in System.json.** This is
the one classification in the entire project that is engine-hardcoded and
not developer-extensible. Labels: `1="regular"`, `2="key"`,
`3="hidden_a"`, `4="hidden_b"`.

**HP/MP recovery (effect codes 11/12) use BOTH value1 AND value2.**
`value1` is a % of max HP/MP (decimal), `value2` is a flat amount.
Final recovery = `floor(target.mhp * value1) + value2`. A "Potion" with
`{value1: 0, value2: 500}` heals 500 flat. A "Mega Potion" with
`{value1: 0.2, value2: 100}` heals 20% of max HP plus 100. The `label`
from `resolveEffect` must show both components.

**Effect code 21 (Add State), dataId 0** = "Normal Attack states" — NOT
a reference to State #0. Decode as a special case.

**`animationId: -1`** = "default_attack" (use target's attack animation at
runtime — not resolvable). **`animationId: 0`** = "none". Only look up
Animations.json when `animationId >= 1`.

**`damage.formula` is raw JavaScript** — surface it as a string with a
`formulaNote`. Never attempt to evaluate it.

**`sellPrice`** = `Math.floor(price / 2)` — not stored in JSON, must be
computed.

**Three `flag_config_issues` checks:**
1. `itypeId === 2` (key item) AND `consumable === true` → config error
2. `occasion === 3` (Never) → surface usage note
3. `damage.type > 0` AND `damage.formula === "0"` → damage type set but
   formula is effectively zero

**`repeatsNote`:** only when `repeats > 1`. Never for `repeats === 1`.

**`successRateNote`:** only when `successRate < 100` AND the item has at
least one effect with code 21 or 22 where `value1 < 1.0`.

**`tpGainLabel`:** only when `tpGain > 0`. e.g. `"User gains 10 TP on use"`.

**All label/decoder functions belong in `src/utils/usableResolver.ts`** —
not inline in `itemTools.ts`. `get_skill` imports them from there.

### Input interface

```typescript
interface GetItemParams {
  name?:               string;
  id?:                 number;
  all?:                boolean;
  itypeId?:            1 | 2 | 3 | 4;
  occasion?:           0 | 1 | 2 | 3;
  consumable?:         boolean;
  resolve_effects?:    boolean;
  resolve_damage?:     boolean;
  resolve_animation?:  boolean;
  resolve_drops?:      boolean;
  search_shops?:       boolean;
  flag_config_issues?: boolean;
}
```

### Output interface

```typescript
interface GetItemResult {
  id:            number;
  name:          string;
  iconIndex:     number;
  iconGrid:      { row: number; col: number };
  description:   string;
  note:          string;
  itypeId:       number;
  itypeLabel:    'regular' | 'key' | 'hidden_a' | 'hidden_b';
  consumable:    boolean;
  price:         number;
  sellPrice:     number;
  occasion:      number;
  occasionLabel: string;
  scope:         number;
  scopeLabel:    string;
  hitType:       number;
  hitTypeLabel:  string;
  speed:         number;
  repeats:       number;
  repeatsNote?:  string;
  successRate:   number;
  successRateNote?: string;
  tpGain:        number;
  tpGainLabel?:  string;
  animationId:    number;
  animationLabel: string;
  animationName?: string;
  damage: {
    type:         number;
    typeLabel?:   string;
    elementId:    number;
    elementName?: string;
    formula:      string;
    formulaNote?: string;
    variance:     number;
    critical:     boolean;
  };
  effects: Array<{
    code:    number;
    dataId:  number;
    value1:  number;
    value2:  number;
    label?:  string;
  }>;
  configIssues?: Array<{ field: string; issue: string; advice: string }>;
  dropRefs?: Array<{
    enemyId:     number;
    enemyName:   string;
    denominator: number;
    dropChance:  number;
  }>;
  shopRefs?:     ShopRef[];
  matchWarning?: string;
}
```

### `resolveEffect` — full implementation

Build this in `src/utils/usableResolver.ts`. Used identically by both
`get_item` and `get_skill`:

```typescript
function resolveEffect(e, shouldResolve, statesData, skillsData, commonEventsData) {
  const base = { code: e.code, dataId: e.dataId, value1: e.value1, value2: e.value2 };
  if (!shouldResolve) return base;

  const pct = (v: number) => Math.round(v * 100) + '%';
  const statName = (id: number) => PARAM_NAMES[id] ?? `Param #${id}`;

  switch (e.code) {
    case 11: {
      const parts = [];
      if (e.value1 > 0) parts.push(`${pct(e.value1)} of max HP`);
      if (e.value2 > 0) parts.push(`${e.value2} flat HP`);
      return { ...base, label: `Recover HP: ${parts.length ? parts.join(' + ') : '0 HP'}` };
    }
    case 12: {
      const parts = [];
      if (e.value1 > 0) parts.push(`${pct(e.value1)} of max MP`);
      if (e.value2 > 0) parts.push(`${e.value2} flat MP`);
      return { ...base, label: `Recover MP: ${parts.length ? parts.join(' + ') : '0 MP'}` };
    }
    case 13: return { ...base, label: `Gain ${e.value1} TP` };
    case 21: {
      const sName = e.dataId === 0 ? 'Normal Attack states'
                  : (statesData?.[e.dataId]?.name ?? `State #${e.dataId}`);
      return { ...base, label: `Add State: ${sName} (${pct(e.value1)} chance)` };
    }
    case 22: {
      const sName = statesData?.[e.dataId]?.name ?? `State #${e.dataId}`;
      return { ...base, label: `Remove State: ${sName} (${pct(e.value1)} chance)` };
    }
    case 31: return { ...base, label: `Buff ${statName(e.dataId)} for ${e.value1} turn(s)` };
    case 32: return { ...base, label: `Debuff ${statName(e.dataId)} for ${e.value1} turn(s)` };
    case 33: return { ...base, label: `Remove Buff: ${statName(e.dataId)}` };
    case 34: return { ...base, label: `Remove Debuff: ${statName(e.dataId)}` };
    case 41: return { ...base, label: e.dataId === 0 ? 'Special Effect: Escape' : `Special Effect #${e.dataId}` };
    case 42: return { ...base, label: `Grow: ${statName(e.dataId)} permanently +${e.value1}` };
    case 43: {
      const skName = skillsData?.[e.dataId]?.name ?? `Skill #${e.dataId}`;
      return { ...base, label: `Learn Skill: ${skName}` };
    }
    case 44: {
      const ceName = commonEventsData?.[e.dataId]?.name ?? `CommonEvent #${e.dataId}`;
      return { ...base, label: `Call Common Event: ${ceName}` };
    }
    default: return { ...base, label: `Unknown effect code ${e.code} — may be plugin-defined` };
  }
}
```

---

## Tool 4 — `get_skill`

### Critical implementation notes

**Call `buildUsableItemBase()` from `usableResolver.ts` for all inherited
fields.** Do not re-implement `scope`, `hitType`, `occasion`, `damage`,
`effects`, `repeatsNote`, `successRateNote`, `tpGainLabel`, `animationId`
decoding in `skillTools.ts` — import and call the shared function.

**`stypeId: 0` detection — use note field, not ID threshold:**
```typescript
const isSystemSkill = skill.note.includes("will be used when you select");
if (skill.stypeId === 0 && !isSystemSkill) {
  result.stypeWarning = "Skills with stypeId 0 do not appear in player skill
    menus. This is correct for system skills but may be a configuration error
    for custom skills intended to be player-selectable.";
}
```

**`zeroCostWarning`:** only when `!isSystemSkill && stypeId > 0 &&
mpCost === 0 && tpCost === 0`.

**`tpNetNote`:** only when `tpCost > 0 && tpGain > 0`.
Format: `"Net TP change: ${net >= 0 ? '+' : ''}${net} (costs ${tpCost}, gains ${tpGain} back on use)"`.

**`messageNote`:** only when `message1` or `message2` contains `%1`.

**`weaponRequirement`:** when both `requiredWtypeId1 > 0` AND
`requiredWtypeId2 > 0`, the condition is OR not AND. Label it explicitly:
`"Sword OR Dagger"` not `"Sword AND Dagger"`.

**`costSummary`** is always present:
- Both 0 → `"Free (no cost)"`
- MP only → `"${mpCost} MP"`
- TP only → `"${tpCost} TP"`
- Both → `"${mpCost} MP + ${tpCost} TP"`

**`search_users` scans four sources:** class learnings, actor traits (code
43), class traits (code 43), enemy actions. All four — not just class
learnings.

**`mpCostNote`:** scan `skill.note` for plugin cost patterns and add if
found:
```typescript
const PLUGIN_COST_PATTERNS = [
  /<MP Cost:\s*\d+%>/i,
  /<HP Cost:\s*\d+%?>/i,
  /<Gold Cost:\s*\d+>/i,
  /<TP Cost:\s*\d+%>/i,
  /<Skill Cost:/i,
];
```

### Input interface

```typescript
interface GetSkillParams {
  name?:              string;
  id?:                number;
  all?:               boolean;
  stypeId?:           number;
  occasion?:          0 | 1 | 2 | 3;
  resolve_effects?:   boolean;
  resolve_damage?:    boolean;
  resolve_animation?: boolean;
  resolve_types?:     boolean;
  flag_config_issues?: boolean;
  search_users?:      boolean;
}
```

### Output interface

```typescript
interface GetSkillResult {
  // All UsableItem fields (inherited — built by buildUsableItemBase):
  id:            number;
  name:          string;
  iconIndex:     number;
  iconGrid:      { row: number; col: number };
  description:   string;
  note:          string;
  occasion:      number;  occasionLabel: string;
  scope:         number;  scopeLabel:    string;
  hitType:       number;  hitTypeLabel:  string;
  speed:         number;
  repeats:       number;  repeatsNote?:     string;
  successRate:   number;  successRateNote?: string;
  tpGain:        number;  tpGainLabel?:     string;
  animationId:   number;  animationLabel:   string;  animationName?: string;
  damage:        DamageBlock;
  effects:       EffectEntry[];
  configIssues?: ConfigIssue[];

  // Skill-specific:
  stypeId:    number;
  stypeLabel: string;    // "Magic", "Special", or "none (not shown in skill menu)"
  stypeName?: string;    // present if resolve_types: true
  stypeWarning?: string;
  mpCost:    number;
  tpCost:    number;
  mpCostNote?: string;
  costSummary: string;   // always present
  zeroCostWarning?: string;
  tpNetNote?: string;
  message1:  string;
  message2:  string;
  messageNote?: string;
  requiredWtypeId1:  number;
  requiredWtypeId2:  number;
  weaponRequirement: string;         // always present
  requiredWtypeNames?: string[];     // present if resolve_types: true
  userRefs?: Array<{
    sourceType:      'class_learning' | 'actor_trait' | 'class_trait' | 'enemy_action';
    sourceId:        number;
    sourceName:      string;
    learnedAtLevel?: number;
    actionRating?:   number;
    conditionLabel?: string;
    context:         string;
  }>;
  matchWarning?: string;
}
```

---

## Shared constants to add to `src/utils/constants.ts`

Add these alongside the existing trait constants:

```typescript
// Scope labels — shared by items and skills
export const SCOPE_LABELS: Record<number, string> = {
  0: 'none', 1: '1 enemy', 2: 'all enemies',
  3: '1 random enemy', 4: '2 random enemies',
  5: '3 random enemies', 6: '4 random enemies',
  7: '1 ally', 8: 'all allies',
  9: "1 ally (KO'd)", 10: "all allies (KO'd)", 11: 'user',
};

export const OCCASION_LABELS: Record<number, string> = {
  0: 'always', 1: 'battle_only', 2: 'menu_only', 3: 'never',
};

export const HIT_TYPE_LABELS: Record<number, string> = {
  0: 'certain_hit', 1: 'physical', 2: 'magic',
};

export const DAMAGE_TYPE_LABELS: Record<number, string> = {
  0: 'none', 1: 'HP damage', 2: 'MP damage',
  3: 'HP recover', 4: 'MP recover', 5: 'HP drain', 6: 'MP drain',
};

export const ITYPE_LABELS: Record<number, string> = {
  1: 'regular', 2: 'key', 3: 'hidden_a', 4: 'hidden_b',
};

// Event command code names — used by get_common_event
export const EVENT_CODE_NAMES: Record<number, string> = {
  0: 'End / Block End',
  101: 'Show Text', 401: 'Show Text (line)',
  102: 'Show Choices', 402: 'Choice Branch', 403: 'Choice Cancel', 404: 'End Choices',
  103: 'Input Number', 104: 'Select Item',
  105: 'Show Scrolling Text', 405: 'Scrolling Text (line)',
  108: 'Comment', 408: 'Comment (cont.)',
  111: 'Conditional Branch', 411: 'Else', 412: 'End If',
  112: 'Loop', 413: 'Loop End (Repeat)',
  113: 'Break Loop', 115: 'Exit Event', 117: 'Call Common Event',
  118: 'Label', 119: 'Jump to Label',
  121: 'Control Switches', 122: 'Control Variables',
  123: 'Control Self Switch', 124: 'Control Timer',
  125: 'Change Gold', 126: 'Change Items',
  127: 'Change Weapons', 128: 'Change Armors', 129: 'Change Party Member',
  201: 'Transfer Player', 202: 'Set Vehicle Location',
  203: 'Set Event Location', 204: 'Scroll Map',
  205: 'Set Movement Route', 206: 'Get on/off Vehicle',
  211: 'Change Transparency', 212: 'Show Animation',
  213: 'Show Balloon Icon', 214: 'Erase Event',
  216: 'Change Player Followers', 217: 'Gather Followers',
  221: 'Fadeout Screen', 222: 'Fadein Screen',
  223: 'Tint Screen', 224: 'Flash Screen', 225: 'Shake Screen',
  230: 'Wait', 231: 'Show Picture', 232: 'Move Picture',
  233: 'Rotate Picture', 234: 'Tint Picture', 235: 'Erase Picture',
  236: 'Set Weather Effect',
  241: 'Play BGM', 242: 'Fadeout BGM', 243: 'Save BGM',
  244: 'Replay BGM', 245: 'Play BGS', 246: 'Fadeout BGS',
  249: 'Play ME', 250: 'Play SE', 251: 'Stop SE', 261: 'Play Movie',
  301: 'Battle Processing', 302: 'Shop Processing', 303: 'Name Input',
  311: 'Change HP', 312: 'Change MP', 313: 'Change TP',
  314: 'Change State', 315: 'Change EXP', 316: 'Change Level',
  317: 'Change Parameter', 318: 'Change Skill', 319: 'Change Equipment',
  320: 'Change Name', 321: 'Change Class',
  322: 'Change Actor Graphic', 323: 'Change Actor Profile',
  337: 'Show Battle Animation', 339: 'Force Action',
  351: 'Open Menu Screen', 352: 'Open Save Screen',
  353: 'Game Over', 354: 'Return to Title',
  355: 'Script', 655: 'Script (cont.)',
  356: 'Plugin Command (MV)', 357: 'Plugin Command (MZ)',
  601: 'Battle Win', 602: 'Battle Escape', 603: 'Battle Lose', 604: 'Battle End',
  605: 'Shop Item',
};

// Structural codes excluded from commandSummary and logicalCount
export const STRUCTURAL_CODES = new Set([0, 404, 411, 412, 413, 601, 602, 603, 604]);
```

---

## Suggested file structure additions

```
src/
  tools/
    commonEventTools.ts    ← NEW: get_common_event
    enemyTools.ts          ← NEW: get_enemy
    itemTools.ts           ← NEW: get_item
    skillTools.ts          ← NEW: get_skill
    (existing tools unchanged)
  utils/
    usableResolver.ts      ← NEW: shared item/skill logic
    commonEventHelper.ts   ← NEW: command codes, buildPreview, buildDependencies
    skillSearch.ts         ← NEW: searchSkillUsers
    enemyHelper.ts         ← NEW: buildConditionLabel
    (existing utils unchanged)
```

---

## Common pitfalls for this batch

1. **Enemy `params[]` ≠ Armor/Weapon `params[]`.** Enemy params are direct
   stats. Armor/weapon params are bonuses. Different semantics, same field
   name. Always output as `baseStats`, always include `baseStatsNote`.

2. **`dropItems[]` always has entries for empty slots** (`kind: 0`). Filter
   before presenting. Do not hardcode length 3.

3. **`include_commands` defaults TRUE** in `get_common_event`. Unlike all
   other flags which default false, the command list is included unless
   explicitly turned off.

4. **`dependencies` in `get_common_event` is always built** — no flag gate.
   It is not optional.

5. **`itypeId` for items is hardcoded 1–4** — do NOT look up System.json.
   The only constant in the project that works this way.

6. **HP/MP recovery uses BOTH value1 and value2** — both contribute to the
   final heal amount. Show both in the label.

7. **Effect code 21, dataId 0** = "Normal Attack states", not State #0.

8. **`stypeId: 0` system skill detection** — check `note.includes("will be
   used when you select")`, not a hardcoded ID threshold.

9. **Weapon requirement is OR not AND** when both `requiredWtypeId` fields
   are non-zero. Label as `"Sword OR Dagger"`.

10. **`statOverrideWarning` and `multiclassWarning` and `stypeWarning`** are
    all OMITTED (not null, not false) when conditions are not met. Consistent
    pattern across all tools — clean output by omission.

---

## Definition of done

- `get_enemy({ name: "Slime", resolve_drops: true, resolve_actions: true })`
  returns `baseStats` (not `params`), `baseStatsNote`, filtered drops with
  names, decoded action conditions, and `actionsNote`
- `get_enemy({ id: 1, flag_rating_conflicts: true, resolve_actions: true })`
  returns `ratingConflicts` when a conditional action shares rating with an
  Always action
- `get_common_event({ id: 1 })` returns `commandSummary` with both indent 0
  and indent 1 entries, plus `dependencies` block, plus full `commands[]` by
  default
- `get_common_event({ id: 1, resolve_switch_name: true })` returns switch
  names substituted into preview text and `dependencies.switchesRead[].name`
- `get_item({ name: "Potion", resolve_effects: true })` returns HP recovery
  label showing both flat and % components
- `get_item({ all: true, flag_config_issues: true })` returns `configIssues`
  for any key item with `consumable: true`
- `get_skill({ id: 1 })` returns `stypeLabel: "none (not shown in skill menu)"`
  with NO `stypeWarning` (system skill detected via note field)
- `get_skill({ id: 42, resolve_types: true })` returns `stypeName`,
  `weaponRequirement`, and `requiredWtypeNames`
- `get_skill({ all: true, search_users: true })` returns `userRefs` covering
  class learnings, actor traits, class traits, and enemy actions
- TypeScript compiles without errors
- All four tools registered in `index.ts` and visible in MCP tool list
