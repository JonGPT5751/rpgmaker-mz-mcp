# RPG Maker MZ MCP — Implementation Briefing

This document is the complete specification for the first four data-gathering
tools to be built into the `rpgmaker-mz-mcp` server. Read it fully before
writing any code. It contains field references, TypeScript interfaces,
pseudocode, shared helpers, and critical gotchas for each tool.

---

## Project context

The MCP server provides Claude with structured access to an RPG Maker MZ
project's data files. The project root is configured via the environment
variable `RPGMAKER_PROJECT_PATH`. All JSON data files live under
`$RPGMAKER_PROJECT_PATH/data/`.

The existing server already has `get_actors` and `get_maps` tools as
scaffolding. This briefing adds four richer tools that supersede or extend
that scaffolding:

- `get_actor` — query actors with deep resolution
- `get_animation` — query animations, handling two distinct schemas
- `get_armor` — query armor items with equip/drop/shop cross-references
- `get_class` — query classes with EXP curve computation and stat analysis

---

## Architecture requirements

### 1. Shared utilities — build these first

Before implementing any individual tool, build a `src/utils/` layer that all
tools share. These helpers are referenced throughout every tool design below.

#### `readJson(relativePath: string): unknown`
Reads and parses a JSON file relative to `RPGMAKER_PROJECT_PATH`. All tools
use this. Do NOT cache aggressively — files may be edited between calls.

#### `zeroPad(n: number, width: number): string`
`zeroPad(3, 3)` → `"003"`. Used for map file names (`Map001.json`, etc.).

#### `resolveTraits(traits, system, statesData?, skillsData?): RawTrait[] | ResolvedTrait[]`
The single most-reused helper. Shared across get_actor, get_armor, get_class,
and future tools (weapons, enemies, states). Full implementation spec is in
Section A below.

#### `searchShopsForItem(itemId, itemKind, projectPath): ShopRef[]`
Scans all map files for Shop Processing events referencing a given item.
`itemKind`: 1=item, 2=weapon, 3=armor. Full spec in Section B below.

#### `searchMapsForActor(actor, system, projectPath): MapRef[]`
Scans all map event command lists for references to a given actor. Full spec
in Section C below.

#### `expForLevel(level, expParams): number`
Computes the EXP required to reach a given level using the RPG Maker formula.
Used only by get_class but isolated for testability.

```typescript
function expForLevel(level: number, expParams: number[]): number {
  const basis = expParams[0];
  const extra = expParams[1];
  const acc_a = expParams[2];
  const acc_b = expParams[3];
  return Math.round(
    basis * Math.pow(level - 1, 0.9 + acc_a / 250) * level * (level + 1)
    / (6 + Math.pow(level, 2) / 50 / acc_b)
    + (level - 1) * extra
  );
}
```

### 2. System.json — load once per tool call, pass as argument
`System.json` is required by get_actor, get_armor, and get_class. Load it
once at the top of each tool handler and pass it down to helpers. Do not
re-read it inside helpers. The relevant arrays extracted from it are:

```typescript
const system     = readJson('data/System.json') as RpgSystem;
const equipTypes = system.equipTypes;   // ["", "Weapon", "Shield", "Head", "Body", "Accessory", ...]
const elements   = system.elements;     // ["", "Physical", "Fire", "Ice", ...]
const skillTypes = system.skillTypes;   // ["", "Magic", "Special", ...]
const weaponTypes = system.weaponTypes; // ["", "Dagger", "Sword", ...]
const armorTypes  = system.armorTypes;  // ["", "General Armor", "Magic Armor", ...]
```

### 3. Null index 0 — filter on every array
Every RPG Maker MZ data array has `null` at index 0. Every loop or filter over
these arrays must skip null entries. Pattern: `array.filter(x => x != null)`.

### 4. Query mode pattern — used by all four tools
Every tool supports the same three mutually-exclusive query modes:
- `name?: string` — case-insensitive partial match; warn on multiple matches
- `id?: number` — direct index lookup
- `all?: boolean` — return the full array

Validate that exactly one is provided. For `name`, return all matches as an
array with a `matchWarning` field if more than one match is found, rather
than erroring — let Claude handle the ambiguity.

---

## Shared lookup tables (constants)

These are pure constants used by `resolveTraits`. Define them in `src/utils/constants.ts`.

```typescript
export const PARAM_NAMES: Record<number, string> = {
  0: 'MaxHP', 1: 'MaxMP', 2: 'ATK', 3: 'DEF',
  4: 'MATK',  5: 'MDEF',  6: 'AGI', 7: 'LUK',
};

export const XPARAM_NAMES: Record<number, string> = {
  0: 'Hit Rate',       1: 'Evasion Rate',   2: 'Critical Rate',
  3: 'Critical Evade', 4: 'Magic Evade',    5: 'Magic Reflect',
  6: 'Counter',        7: 'HP Regen',       8: 'MP Regen',     9: 'TP Regen',
};

export const SPARAM_NAMES: Record<number, string> = {
  0: 'Target Rate',  1: 'Guard Effect',  2: 'Recovery Effect',
  3: 'Pharmacology', 4: 'MP Cost Rate',  5: 'TP Charge Rate',
  6: 'Physical Dmg', 7: 'Magical Dmg',   8: 'Floor Dmg',      9: 'EXP Gain',
};

export const SPECIAL_FLAG_NAMES: Record<number, string> = {
  0: 'Auto-Battle', 1: 'Guard', 2: 'Substitute', 3: 'Preserve TP',
};

export const PARTY_ABILITY_NAMES: Record<number, string> = {
  0: 'Encounter Half',    1: 'Encounter None',    2: 'Cancel Surprise',
  3: 'Raise Pre-Emptive', 4: 'Gold Double',       5: 'Drop Item Double',
};
```

---

## Section A — `resolveTraits` helper

This is the most important shared helper. It takes a raw traits array and
either returns it as-is (when `resolveTraits` flag is false) or decodes each
trait into human-readable form.

```typescript
interface RawTrait {
  code:   number;
  dataId: number;
  value:  number;
}

interface ResolvedTrait extends RawTrait {
  category:    string;
  targetName:  string;
  description: string;
}

function resolveTraits(
  traits: RawTrait[],
  shouldResolve: boolean,
  system: RpgSystem,
  statesData?: (RpgState | null)[],
  skillsData?: (RpgSkill | null)[],
): RawTrait[] | ResolvedTrait[] {
  if (!shouldResolve) return traits;
  return traits.map(t => resolveSingleTrait(t, system, statesData, skillsData));
}

function resolveSingleTrait(
  t: RawTrait,
  system: RpgSystem,
  statesData?: (RpgState | null)[],
  skillsData?: (RpgSkill | null)[],
): ResolvedTrait {
  const pct = (v: number) => Math.round(v * 100) + '%';
  const stateName = (id: number) => statesData?.[id]?.name ?? `State #${id}`;
  const skillName = (id: number) => skillsData?.[id]?.name ?? `Skill #${id}`;
  const elem  = (id: number) => system.elements[id]   ?? `Element #${id}`;
  const stype = (id: number) => system.skillTypes[id] ?? `SkillType #${id}`;
  const wtype = (id: number) => system.weaponTypes[id] ?? `WeaponType #${id}`;
  const atype = (id: number) => system.armorTypes[id]  ?? `ArmorType #${id}`;
  const etype = (id: number) => system.equipTypes[id]  ?? `Slot #${id}`;

  switch (t.code) {
    // ── RATES ──
    case 11: return { ...t, category: 'Element Rate',
      targetName: elem(t.dataId),
      description: `${elem(t.dataId)} damage ×${pct(t.value)}` };
    case 12: return { ...t, category: 'Debuff Rate',
      targetName: PARAM_NAMES[t.dataId] ?? `Param #${t.dataId}`,
      description: `${PARAM_NAMES[t.dataId]} debuff chance ×${pct(t.value)}` };
    case 13: return { ...t, category: 'State Rate',
      targetName: stateName(t.dataId),
      description: `${stateName(t.dataId)} infliction chance ×${pct(t.value)}` };
    case 14: return { ...t, category: 'State Resist',
      targetName: stateName(t.dataId),
      description: `Immune to ${stateName(t.dataId)}` };

    // ── PARAMETERS ──
    case 21: return { ...t, category: 'Parameter Rate',
      targetName: PARAM_NAMES[t.dataId] ?? `Param #${t.dataId}`,
      description: `${PARAM_NAMES[t.dataId]} ×${pct(t.value)}` };
    case 22: return { ...t, category: 'Extra Parameter',
      targetName: XPARAM_NAMES[t.dataId] ?? `XParam #${t.dataId}`,
      description: `${XPARAM_NAMES[t.dataId]} +${pct(t.value)}` };
    case 23: return { ...t, category: 'Special Parameter',
      targetName: SPARAM_NAMES[t.dataId] ?? `SParam #${t.dataId}`,
      description: `${SPARAM_NAMES[t.dataId]} ×${pct(t.value)}` };

    // ── ATTACK MODIFIERS ──
    case 31: return { ...t, category: 'Attack Element',
      targetName: elem(t.dataId),
      description: `Normal attacks treated as ${elem(t.dataId)}` };
    case 32: return { ...t, category: 'Attack State',
      targetName: stateName(t.dataId),
      description: `Normal attacks may inflict ${stateName(t.dataId)} at ${pct(t.value)}` };
    case 33: return { ...t, category: 'Attack Speed',
      targetName: 'Speed',
      description: `Attack speed +${t.value}` };
    case 34: return { ...t, category: 'Attack Times',
      targetName: 'Hits',
      description: `+${t.value} extra attack hit(s)` };
    case 35: return { ...t, category: 'Attack Skill',
      targetName: skillName(t.dataId),
      description: `Normal attack replaced with ${skillName(t.dataId)}` };

    // ── SKILLS & EQUIPMENT ──
    case 41: return { ...t, category: 'Add Skill Type',
      targetName: stype(t.dataId),
      description: `Unlocks skill type: ${stype(t.dataId)}` };
    case 42: return { ...t, category: 'Seal Skill Type',
      targetName: stype(t.dataId),
      description: `Seals skill type: ${stype(t.dataId)}` };
    case 43: return { ...t, category: 'Add Skill',
      targetName: skillName(t.dataId),
      description: `Grants skill: ${skillName(t.dataId)}` };
    case 44: return { ...t, category: 'Seal Skill',
      targetName: skillName(t.dataId),
      description: `Seals skill: ${skillName(t.dataId)}` };
    case 51: return { ...t, category: 'Equip Weapon Type',
      targetName: wtype(t.dataId),
      description: `Can equip weapon type: ${wtype(t.dataId)}` };
    case 52: return { ...t, category: 'Equip Armor Type',
      targetName: atype(t.dataId),
      description: `Can equip armor type: ${atype(t.dataId)}` };
    case 53: return { ...t, category: 'Lock Equip',
      targetName: etype(t.dataId),
      description: `Equipment locked in slot: ${etype(t.dataId)}` };
    case 54: return { ...t, category: 'Seal Equip Slot',
      targetName: etype(t.dataId),
      description: `Slot sealed (cannot equip): ${etype(t.dataId)}` };
    case 55: return { ...t, category: 'Slot Type',
      targetName: t.dataId === 1 ? 'Dual Wield' : 'Normal',
      description: t.dataId === 1 ? 'Dual wield enabled' : 'Normal equipment' };

    // ── BATTLE ACTIONS ──
    case 61: return { ...t, category: 'Action Times+',
      targetName: 'Actions',
      description: `Extra action per turn, probability ${pct(t.value)}` };
    case 62: return { ...t, category: 'Special Flag',
      targetName: SPECIAL_FLAG_NAMES[t.dataId] ?? `Flag #${t.dataId}`,
      description: `Special: ${SPECIAL_FLAG_NAMES[t.dataId] ?? `Flag #${t.dataId}`}` };
    case 64: return { ...t, category: 'Party Ability',
      targetName: PARTY_ABILITY_NAMES[t.dataId] ?? `Ability #${t.dataId}`,
      description: `Party: ${PARTY_ABILITY_NAMES[t.dataId] ?? `Ability #${t.dataId}`}` };

    default: return { ...t,
      category:    `Unknown (code ${t.code})`,
      targetName:  '?',
      description: `Unrecognised trait code — may be plugin-defined` };
  }
}
```

---

## Section B — `searchShopsForItem` helper

```typescript
interface ShopRef {
  mapId:        number;
  mapName:      string;
  eventId:      number;
  eventName:    string;
  page:         number;
  commandIndex: number;
  // null = use the item's default price; number = shop-specific override
  price:        number | null;
}

function searchShopsForItem(
  itemId: number,
  itemKind: 1 | 2 | 3,  // 1=item, 2=weapon, 3=armor
  projectPath: string,
): ShopRef[] {
  const refs: ShopRef[] = [];
  const mapInfos = readJson('data/MapInfos.json') as (RpgMapInfo | null)[];

  for (const mapInfo of mapInfos) {
    if (!mapInfo) continue;
    const mapFile = `data/Map${zeroPad(mapInfo.id, 3)}.json`;
    const mapData = readJson(mapFile) as RpgMap;

    for (const event of mapData.events) {
      if (!event) continue;
      for (let pageIdx = 0; pageIdx < event.pages.length; pageIdx++) {
        const page = event.pages[pageIdx];
        for (let cmdIdx = 0; cmdIdx < page.list.length; cmdIdx++) {
          const cmd = page.list[cmdIdx];
          // code 605 = individual shop item in a Shop Processing command
          if (cmd.code === 605) {
            const [kind, dataId, priceType, price] = cmd.parameters;
            if (kind === itemKind && dataId === itemId) {
              refs.push({
                mapId:        mapInfo.id,
                mapName:      mapInfo.name,
                eventId:      event.id,
                eventName:    event.name,
                page:         pageIdx,
                commandIndex: cmdIdx,
                price:        priceType === 0 ? null : price,
              });
            }
          }
        }
      }
    }
  }
  return refs;
}
```

---

## Section C — `searchMapsForActor` helper

```typescript
interface MapRef {
  mapId:        number;
  mapName:      string;
  eventId:      number;
  eventName:    string;
  page:         number;
  commandIndex: number;
  commandCode:  number;
  context:      string;
}

function searchMapsForActor(actor: RpgActor, projectPath: string): MapRef[] {
  const refs: MapRef[] = [];
  const mapInfos = readJson('data/MapInfos.json') as (RpgMapInfo | null)[];

  for (const mapInfo of mapInfos) {
    if (!mapInfo) continue;
    const mapData = readJson(`data/Map${zeroPad(mapInfo.id, 3)}.json`) as RpgMap;

    for (const event of mapData.events) {
      if (!event) continue;
      for (let pageIdx = 0; pageIdx < event.pages.length; pageIdx++) {
        const page = event.pages[pageIdx];
        for (let cmdIdx = 0; cmdIdx < page.list.length; cmdIdx++) {
          const cmd = page.list[cmdIdx];
          let match = false;
          let context = '';

          switch (cmd.code) {
            case 101:  // Show Text (message header — contains face name)
              if (cmd.parameters[0] === actor.faceName) {
                match = true; context = 'Show Text — actor face graphic used';
              }
              break;
            case 401:  // Show Text (body line — search for name in dialogue)
              if (String(cmd.parameters[0]).includes(actor.name)) {
                match = true;
                context = `Show Text — actor name in dialogue: "${String(cmd.parameters[0]).slice(0, 40)}…"`;
              }
              break;
            case 303:  // Change Actor Name
            case 304:  // Change Actor Nickname
            case 311:  // Change HP
            case 312:  // Change MP
            case 315:  // Change EXP
            case 316:  // Change Level
            case 319:  // Change Equipment
            case 322:  // Change Actor Graphic
              if (cmd.parameters[0] === actor.id) {
                match = true;
                context = `Event command code ${cmd.code} targets this actor`;
              }
              break;
            case 355:  // Script call
              if (String(cmd.parameters[0]).includes(actor.name) ||
                  String(cmd.parameters[0]).includes(`actor(${actor.id})`)) {
                match = true; context = 'Script call references actor';
              }
              break;
          }

          if (match) {
            refs.push({
              mapId: mapInfo.id, mapName: mapInfo.name,
              eventId: event.id, eventName: event.name,
              page: pageIdx, commandIndex: cmdIdx,
              commandCode: cmd.code, context,
            });
          }
        }
      }
    }
  }
  return refs;
}
```

---

## Tool 1 — `get_actor`

### Critical implementation notes

**Equip slot resolution:** The `equips[]` array in Actors.json is positional.
Index 0 maps to `equipTypes[1]`, index 1 maps to `equipTypes[2]`, etc.
(index 0 of equipTypes is always the empty/null slot). The array length is
determined by `System.json equipTypes.length - 1` for a vanilla project, but
can differ when plugins modify slots. Always drive the loop from the actor's
`equips` array length, not a hardcoded 5.

**Plugin slot override detection:** If the actor's `note` field contains
`<Equip Slot` (case-insensitive), set `equip_slots_overridden: true`. The
equips[] data may then not match the runtime slot layout.

**Class resolution:** When `resolve_class: true`, load `Classes.json` and
return `class.name`, `class.learnings`, and `class.params` (the 2D stat
curve). The learnings array on the class has its own per-entry `note` field —
include it.

### Input interface

```typescript
interface GetActorParams {
  name?:           string;
  id?:             number;
  all?:            boolean;
  resolve_class?:  boolean;
  resolve_equips?: boolean;
  resolve_traits?: boolean;
  search_maps?:    boolean;
  search_events?:  boolean;
}
```

### Output interface

```typescript
interface GetActorResult {
  id:        number;
  name:      string;
  nickname:  string;
  profile:   string;
  note:      string;
  levels:    { initial: number; max: number };
  sprites: {
    overworld: { file: string; index: number };
    face:      { file: string; index: number };
    battler:   { file: string };
  };
  class: {
    id:          number;
    name?:       string;
    learnings?:  Array<{ level: number; skillId: number; note: string; skillName?: string }>;
    paramCurve?: Record<number, number[]>;
  };
  equips: Array<{
    slotIndex:  number;
    slotTypeId: number;
    slotName:   string;
    itemId:     number;
    isEmpty:    boolean;
    name?:      string;
    itemType?:  'weapon' | 'armor';
    params?:    number[];
    traits?:    RawTrait[] | ResolvedTrait[];
  }>;
  equip_slots_overridden?: boolean;
  traits:      RawTrait[] | ResolvedTrait[];
  mapRefs?:    MapRef[];
  eventRefs?:  Array<{ eventId: number; eventName: string; commandIndex: number; commandCode: number; context: string }>;
  matchWarning?: string;
}
```

---

## Tool 2 — `get_animation`

### Critical implementation notes

**Two schemas in one file:** Every record must be individually classified
before any field is read. Detection rule:
- `effectName` is a non-empty string → **Effekseer** record
- `effectName` is empty/null → **MV-compatible** record

**MV frames array is opt-in:** `frames[][][]` can be very large (hundreds of
numbers per animation). Only include it when `include_frames: true`.

**Name suffix detection:** Scan `name` for known plugin suffixes (`:GIF`,
`:WEBM`, `:LOOP`). Surface them in `nameSuffixFlags[]` without interpreting
what they mean.

**flashDuration units:** Duration is in 1/15 second units. Convert to ms:
`flashDurationMs = Math.round((flashDuration / 15) * 1000)`.

**No `note` field:** Animations.json entries do not have a `note` property.
Do not attempt to read one.

### Input interface

```typescript
interface GetAnimationParams {
  name?:            string;
  id?:              number;
  all?:             boolean;
  include_frames?:  boolean;
  verify_assets?:   boolean;
  search_usages?:   boolean;
}
```

### Output interface

```typescript
interface GetAnimationResult {
  id:               number;
  name:             string;
  displayType:      number;
  displayTypeLabel: 'per battler' | 'whole screen';
  animationType:    'effekseer' | 'mv_compatible';
  nameSuffixFlags:  string[];

  effekseer?: {
    effectName:  string;
    effectPath:  string;
    scale:       number;
    speed:       number;
    offset:      { x: number; y: number };
    rotation:    { x: number; y: number; z: number };
    assetExists?: boolean;
  };

  mv?: {
    position:      number;
    positionLabel: 'above head' | 'centre' | 'at feet' | 'screen';
    images: Array<{ file: string; path: string; hue: number; assetExists?: boolean }>;
    frameMax:  number;
    frames?:   number[][][];
  };

  flashTimings: Array<{
    frame:            number;
    flashScope:       number;
    flashScopeLabel:  string;
    flashColor:       [number, number, number, number];
    flashColorHex:    string;
    flashDuration:    number;
    flashDurationMs:  number;
  }>;

  soundTimings: Array<{
    frame: number;
    se: { name: string; volume: number; pitch: number; pan: number; assetExists?: boolean };
  }>;

  usageRefs?: Array<{
    sourceFile: string;
    sourceId:   number;
    sourceName: string;
    context:    string;
  }>;
}
```

---

## Tool 3 — `get_armor`

### Critical implementation notes

**atypeId vs etypeId — do not confuse:**
- `atypeId` → "what kind of armor" → resolves via `system.armorTypes[]`
- `etypeId` → "which slot it goes in" → resolves via `system.equipTypes[]`
Both come from `System.json` but from **different arrays**. Label them
distinctly in output.

**Sell price:** Always `Math.floor(price / 2)`. Not stored in JSON, must be computed.

**`params[]` is always exactly 8 elements:** Unlike actor equip slots, armor
params never vary. Safe to map directly: `[MaxHP, MaxMP, ATK, DEF, MATK, MDEF, AGI, LUK]`.

**`activeParams`:** Convenience field — only include non-zero param entries.
Include negatives (stat penalties like `agi: -2` should appear).

**Shared equip-item logic with Weapons:** The `resolve_equipped_by` scan of
`Actors.json equips[]` and the `search_shops_for_item` helper are identical
for armors and weapons. Build them as shared utilities now even though
`get_weapon` comes later.

**`resolve_equippers`:** Scan both `Actors.json` and `Classes.json` for
trait code 52 where `dataId === armor.atypeId`. Both can independently grant
equip access.

**Drop items structure in Enemies.json:** Each enemy has a `dropItems` array
where each entry has `{kind, dataId, denominator}`. `kind === 3` means armor.
The drop chance is `1/denominator`.

### Input interface

```typescript
interface GetArmorParams {
  name?:               string;
  id?:                 number;
  all?:                boolean;
  atypeId?:            number;
  etypeId?:            number;
  min_price?:          number;
  max_price?:          number;
  resolve_types?:      boolean;
  resolve_traits?:     boolean;
  resolve_equippers?:  boolean;
  resolve_equipped_by?: boolean;
  resolve_drops?:      boolean;
  search_shops?:       boolean;
}
```

### Output interface

```typescript
interface GetArmorResult {
  id:          number;
  name:        string;
  iconIndex:   number;
  iconGrid:    { row: number; col: number };
  description: string;
  note:        string;
  price:       number;
  sellPrice:   number;
  atypeId:     number;
  atypeName?:  string;
  etypeId:     number;
  etypeName?:  string;
  params: {
    maxHp: number; maxMp: number; atk:  number; def:  number;
    matk:  number; mdef:  number; agi:  number; luk:  number;
  };
  activeParams: Array<{ stat: string; value: number }>;
  traits:       RawTrait[] | ResolvedTrait[];
  equipperRefs?: Array<{ sourceFile: string; sourceId: number; sourceName: string; context: string }>;
  equippedByRefs?: Array<{ actorId: number; actorName: string; slotIndex: number; slotName: string }>;
  dropRefs?: Array<{ enemyId: number; enemyName: string; dropKind: number; dropRate: number }>;
  shopRefs?: ShopRef[];
  matchWarning?: string;
}
```

---

## Tool 4 — `get_class`

### Critical implementation notes

**`params[paramId][level - 1]` — off-by-one is the primary trap:**
The inner dimension is 0-indexed but levels are 1-indexed. Always use
`params[paramId][level - 1]` to get a stat at a given level. Getting
this wrong will silently produce incorrect values with no error.

**EXP formula override detection:** Before computing any EXP table, scan
the class `note` for these regex patterns:
- `/<ExpForLevel:\s*(.+?)>/i` (NRP_ExpCurve plugin)
- `/<exp[_ ]curve:\s*(.+?)>/i` (generic)
If found, set `expFormulaOverride` to the matched string and return
`expTable: null`. Never compute an EXP table when an override is detected.

**`learnings[]` — per-entry note field:** Each learning object has its own
`note` field (distinct from the class-level `note`). Do not discard it.
Always include it in output, even if empty string.

**Sort learnings by level:** The editor allows learnings in any order.
Sort ascending by `level`, then by `skillId` for stable ordering.

**`equipAccess` — always derive from traits, always include:**
This is not a flag-gated field. Always scan traits for codes 51 (weapon type)
and 52 (armor type), resolve names from System.json, and include the
`equipAccess` block in every response. It's cheap and always useful.

**`paramsCurveNote` — always include:**
Always add this string to every `get_class` response:
`"These values represent the base stat curve as stored in Classes.json. Runtime plugins (e.g. EliMZ_ClassCurve, NRP_ClassGrowth) may override paramBase() and produce different in-game values. If stat discrepancies are observed, check installed plugins for paramBase overrides."`

**Multiclass plugin detection:** Scan `system.plugins` array (each entry has
a `name` field) for: `ClassChangeSystem`, `YEP_ClassChangeCore`, `MultiClass`,
`CGMZ_ClassChange`. Also scan class `note` for `/<class[ _]change/i`,
`/<multiclass/i`, `/<unlock[ _]class/i`. If any found, add `multiclassWarning`
to output. If none found, omit the field entirely (don't set it to null or false).

**`compare_with`:** When provided alongside a primary `id` or `name` query,
fetch all listed class IDs and build a `comparison` block. Requires
`compute_params_summary: true` and/or `compute_exp_table: true` to have
meaningful data. If neither is set, still include the block but with empty
data structures (don't error).

### Input interface

```typescript
interface GetClassParams {
  name?:                       string;
  id?:                         number;
  all?:                        boolean;
  resolve_learnings?:          boolean;
  resolve_traits?:             boolean;
  compute_exp_table?:          boolean;
  compute_params_summary?:     boolean;
  include_full_params?:        boolean;
  search_actors?:              boolean;
  check_unreachable_learnings?: boolean;
  compare_with?:               number[];
  detect_multiclass?:          boolean;
}
```

### Output interface

```typescript
interface GetClassResult {
  id:   number;
  name: string;
  note: string;

  expParams: {
    basis:         number;
    extra:         number;
    accelerationA: number;
    accelerationB: number;
  };

  expFormulaOverride?: string;

  expTable?: Array<{
    level:          number;
    expToNextLevel: number;
    expTotal:       number;
  }>;

  learnings: Array<{
    level:       number;
    skillId:     number;
    note:        string;
    skillName?:  string;
    unreachable?: boolean;
  }>;

  traits: RawTrait[] | ResolvedTrait[];

  equipAccess: {
    weaponTypeIds:   number[];
    weaponTypeNames: string[];
    armorTypeIds:    number[];
    armorTypeNames:  string[];
  };

  skillTypesUnlocked: Array<{ id: number; name: string }>;

  paramsSummary?: {
    [statName: string]: {
      atLevel1: number; atLevel10: number; atLevel20: number;
      atLevel30: number; atLevel50: number; atLevel75: number;
      atLevel99: number; min: number; max: number;
    };
  };

  paramsTable?: {
    maxHp: number[]; maxMp: number[]; atk:  number[];
    def:   number[]; matk:  number[]; mdef: number[];
    agi:   number[]; luk:   number[];
  };

  actorRefs?: Array<{
    actorId:      number;
    actorName:    string;
    initialLevel: number;
    maxLevel:     number;
  }>;

  paramsCurveNote: string;

  comparison?: {
    classes: Array<{ id: number; name: string }>;
    paramsSummaryByClass: Record<string, Record<string, Record<string, number>>>;
    expAtKeyLevels: Record<string, Record<string, number | null>>;
  };

  multiclassWarning?: {
    detected: true;
    plugins:  string[];
    note:     string;
  };

  matchWarning?: string;
}
```

---

## Key numbers and constants to hardcode

These are stable engine constants, not developer-extensible, safe to hardcode:

| Constant | Value | Used in |
|----------|-------|---------|
| Icon sheet width | 16 icons per row | get_armor iconGrid |
| Params array length | Always 8 | get_armor, get_class |
| Levels per class | Always 99 | get_class |
| EXP at level 1 | Always 0 | get_class expTable |
| Sell price ratio | `floor(price / 2)` | get_armor |
| Flash duration unit | 1/15 second | get_animation |
| Shop item command code | 605 | searchShopsForItem |
| Actor face command code | 101 | searchMapsForActor |
| Actor dialogue command code | 401 | searchMapsForActor |
| Show Animation battle code | 337 | animation usageRefs |

---

## File structure suggestion

```
src/
  tools/
    actorTools.ts       ← get_actor
    animationTools.ts   ← get_animation
    armorTools.ts       ← get_armor
    classTools.ts       ← get_class
  utils/
    fileHandler.ts      ← readJson, zeroPad, file_exists
    constants.ts        ← PARAM_NAMES, XPARAM_NAMES, etc.
    traitResolver.ts    ← resolveTraits, resolveSingleTrait
    shopSearch.ts       ← searchShopsForItem
    mapSearch.ts        ← searchMapsForActor
    expFormula.ts       ← expForLevel
  types.ts              ← RawTrait, ResolvedTrait, MapRef, ShopRef,
                          RpgSystem, RpgActor, RpgAnimation, RpgArmor, RpgClass
  index.ts              ← MCP server registration
```

---

## Common pitfalls summary

1. **index 0 is always null** in every RPG Maker data array. Filter it.
2. **`params[paramId][level - 1]`** in Classes.json — off-by-one on levels.
3. **`atypeId` vs `etypeId`** in Armors.json — different lookup arrays.
4. **equips[] length varies** with project's equipTypes count — never hardcode 5.
5. **Two animation schemas** coexist in Animations.json — detect per record.
6. **`learnings[n].note`** is a per-entry field, not the class-level note.
7. **EXP formula can be overridden** by plugin notetags — detect before computing.
8. **`resolve_traits` requires loading States.json AND Skills.json** — load both
   whenever this flag is true, not conditionally based on which codes are present.
9. **`paramsCurveNote` is always included** in get_class output — not optional.
10. **multiclassWarning is omitted** (not null/false) when no multiclass plugin
    is detected — keep output clean.
