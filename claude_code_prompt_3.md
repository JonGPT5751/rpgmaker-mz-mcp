# Claude Code — RPG Maker MZ MCP: Build Batch 3

## Context — where we left off

You previously built two batches of tools for the `rpgmaker-mz-mcp` server.
Here is the complete current state:

### Already built and working

**Batch 1:** `ping`, `echo`, `get_maps`, `get_actor`, `get_animation`,
`get_armor`, `get_class`

**Batch 2:** `get_common_event`, `get_enemy`, `get_item`, `get_skill`

### Already in `src/utils/`

- `fileHandler.ts` — `readJson()`, `zeroPad()`, `fileExists()`
- `constants.ts` — trait tables, scope/occasion/hitType/damage labels,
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

The project root path comes from `RPGMAKER_PROJECT_PATH`. Data files are at
`$RPGMAKER_PROJECT_PATH/data/`.

---

## Your task

Implement four new tools plus one existing stub fix:

1. **`get_weapon`** — nearly identical to `get_armor`, two new fields
2. **`get_state`** — removal condition system, pattern detection, usage search
3. **`get_system`** — no query mode, project-level orientation tool
4. **`get_troop`** — battle encounters with enemy members and battle events
5. **Fix `get_enemy` `search_troops` stub** — was returning `[]`, now wire it

The attached briefing (`rpgmaker_mz_mcp_briefing_3.md`) is the authoritative
specification. Read it fully before writing any code.

---

## How to approach this

### Step 1 — Read the briefing completely before touching anything

The briefing contains:
- Complete TypeScript interfaces for all four tools
- A 14-item pitfall list — things that cause silent wrong behavior
- Constants to add to `constants.ts` (state lookup tables, battle command codes)
- The exact TypeScript needed to wire the `get_enemy` stub

### Step 2 — Inspect real project data first

Before implementing each tool, read the actual JSON from the live project:

```
$RPGMAKER_PROJECT_PATH/data/States.json    — confirm stepToRemove field name
                                             and trait code 62 dataId values
$RPGMAKER_PROJECT_PATH/data/Weapons.json   — confirm animationId typical values
$RPGMAKER_PROJECT_PATH/data/System.json    — confirm battleSystem value and
                                             whether plugins[] is present
$RPGMAKER_PROJECT_PATH/data/Troops.json    — confirm pages structure and
                                             encounterList format
```

**Critical for `get_state`:** Inspect the actual trait code 62 entries in
States.json to determine which `dataId` values represent death prevention vs
boss collapse vs other special flags. Do NOT hardcode assumptions — use what
the live data shows. The briefing deliberately leaves this open pending
live-data verification.

### Step 3 — Build new utilities before any tool files

**`src/utils/troopHelper.ts`** — build first, needed by `get_troop`:
- `extractBattleMemberRefs(list, members)` — scans command list for codes
  331–337, 339 and collects unique 1-based member references, cross-referenced
  against the troop's members array for enemy names
- `extractAnimationRefs(list)` — scans for code 337 and collects unique
  animation IDs
- `buildTroopConditionSummary(conditions, members, system, actorsData?)` —
  decodes the conditions object into human-readable summary strings

**Add to `src/utils/constants.ts`:**
- Battle-specific command codes to `EVENT_CODE_NAMES` (331–340)
- State lookup tables: `RESTRICTION_LABELS`, `AUTO_REMOVAL_LABELS`,
  `MOTION_LABELS`, `OVERLAY_LABELS`
- Terms defaults: `DEFAULT_BASIC_TERMS`, `DEFAULT_PARAMS_TERMS`

**Add to `src/utils/commonEventHelper.ts`** (if not already there):
- `buildPreview()` cases for battle codes 331–340

### Step 4 — Implement tools one at a time

**Suggested order:** `get_weapon` → `get_state` → `get_system` → `get_troop`

**`get_weapon` first** because it's the simplest — start from `get_armor`'s
implementation and make the substitutions listed in the briefing. Validates
the shared equip-item helper pattern.

**`get_state` second** — introduces the new removal condition system and
pattern detection. The two-tier immortal detection requires care; read the
briefing pitfall #3 before implementing.

**`get_system` third** — unique in having no query mode. Straightforward
once the output shape is clear. The main thing to get right is the
`plugins ?? []` guard and the `battleSystem: 2` error case.

**`get_troop` last** — reuses `commonEventHelper.ts` heavily, so it's
cheapest to build after the troop helper is in place.

**After `get_troop`:** wire the `get_enemy` `search_troops` stub. The exact
code is in the briefing Section D. It requires loading `Troops.json` and
scanning `members[]`.

### Step 5 — Register all four tools in `index.ts`

Tool descriptions for Claude's tool-selection reasoning:

- `get_weapon`: "Get weapon data including stat bonuses, weapon type, attack
  animation, who can equip it, who has it equipped, enemy drops, shop
  appearances, and which skills require this weapon type."
- `get_state`: "Get state (status effect) data including removal conditions,
  messages, traits applied to afflicted battlers, and usage search across all
  files that inflict, remove, or resist this state."
- `get_system`: "Get project-level system configuration: game title, battle
  system mode (front/side view), type registries (elements, weapon types,
  armor types, skill types, equip slots), named switches and variables,
  installed plugins, and game vocabulary (HP/MP names etc). Call this first
  at the start of a new session."
- `get_troop`: "Get troop (enemy encounter) data including member composition,
  battle event pages with conditions and command lists, issue detection
  (hidden members, span configuration), and map encounter search."

---

## Key decisions already made — do not re-decide

- **`get_weapon` `animationId: 0`** = `"default (system attack animation)"`,
  NOT `"none"`. Differs from Skills/Items.

- **`get_weapon` `wtypeId: 0`** = `"none (no weapon type restriction)"`.
  Returns `skillRefs: []` (empty array, not omitted) when `search_skills`
  is set with `wtypeId === 0`.

- **`get_weapon` `etypeWarning`** fires when `etypeId !== 1`. Always include
  the resolved slot name in the warning text.

- **`get_weapon` uses trait code 51** for `resolve_equippers`, not 52.
  (Code 52 is armor; code 51 is weapon.)

- **Immortal state detection is two-tier:**
  - Primary (reliable): trait code 62 presence + structural permanence →
    `"immortal_state"`
  - Secondary (hint): notetag patterns with no trait signal →
    `"possible_immortal_state"` labeled as plugin-dependent
  - Never use VisuStella notetags as the primary/sole detection mechanism

- **`restriction_conflict_risk`** suppressed when `restriction === 0`.
  Only fires for `restriction > 0`.

- **`get_system` has no query mode** — all params are optional content flags.

- **`pluginCount` and `pluginNames`** always present in `get_system` output,
  no flag required. Active plugins only (`status: true`).

- **`editMapId` always present** in `get_system` output.

- **`get_troop` `include_commands` defaults TRUE** — same convention as
  `get_common_event`.

- **`get_troop` `span: 2` (Moment) always flagged** by `flag_issues` —
  unconditionally, regardless of whether conditions look safe.

- **`get_troop` `encounterRefs`** for random encounters includes `weight`
  and `regionSet` (empty array = all regions).

- **`get_troop` member indexes** — always expose both `memberIndex` (0-based)
  and `editorIndex` (1-based). Normalize all battle command previews to use
  the 1-based editor index.

---

## Things to watch out for

1. **`stepToRemove` is singular** — not `stepsToRemove`. Returns `undefined`
   silently if wrong. Confirmed by official scripting reference.

2. **State #1 (Knockout)** — `flag_patterns` must be entirely skipped for
   `id === 1`. Knockout's fields are engine-controlled; pattern detection
   would produce false positives.

3. **`system.plugins` may be undefined** — always `system.plugins ?? []`.
   Confirmed in batch 1 build.

4. **`battleSystem: 2` is an error state** — the editor sets this during
   battle tests. If saved, it persists. Label it `"battle_test_ERROR"` and
   warn explicitly.

5. **`windowTone` RGBA range is -255 to +255**, not 0–255. Fourth component
   is grey, not alpha.

6. **Troop `conditions.enemyIndex` is 0-based in JSON** but battle event
   command parameters for member references (codes 331–337) are 1-based.
   Keep them consistent: always display as `editorIndex` (1-based) in previews.

7. **`get_troop` `dependencies` block extends `buildDependencies()`** with
   two extra fields: `enemyMembersReferenced` (from `extractBattleMemberRefs`)
   and `animationsReferenced` (from `extractAnimationRefs`). The base
   `buildDependencies()` function doesn't know about battle-specific codes,
   so these are added separately.

8. **Immortal detection dataId** — inspect the live project's States.json
   before hardcoding any dataId for trait code 62. The briefing intentionally
   leaves this open.

9. **`get_weapon` `search_skills`** scans `requiredWtypeId1` AND
   `requiredWtypeId2` — a skill matching either field qualifies.

10. **`get_state` `search_usages` self-scan** — after scanning actors,
    classes, armors, weapons, and enemies for trait codes 13/14, also scan
    `statesRaw` itself for cross-state references. `statesRaw` is already
    loaded — no extra file I/O.

---

## Definition of done

- `get_weapon({ name: "Long Sword", resolve_types: true })` returns `wtypeLabel`,
  `animationLabel: "Animation #N"`, no `etypeWarning`
- `get_weapon({ id: X })` where `wtypeId === 0` returns
  `wtypeLabel: "none (no weapon type restriction)"`
- `get_weapon({ id: X, search_skills: true })` where `wtypeId === 0` returns
  `skillRefs: []` (not omitted)
- `get_state({ id: 1 })` returns `isKnockout: true`, no `patternFlags`
- `get_state({ name: "Poison", flag_patterns: true })` correctly evaluates
  all four pattern checks; `restriction_conflict_risk` never fires when
  `restriction === 0`
- `get_state({ id: X, search_usages: true })` returns `usageRefs` including
  `state_trait_rate`/`state_trait_resist` entries from cross-state scan
- `get_system()` returns `battleSystemLabel`, `termsSummary`, `registrySizes`,
  `pluginNames`, `editMapId` — all always-present
- `get_system({ include_registries: true, include_named_switches: true })`
  returns full type arrays and only non-empty named switch entries with IDs
- `get_troop({ id: 1, resolve_members: true })` returns members with
  `enemyName`, `memberIndex`, and `editorIndex`
- `get_troop({ id: 1, flag_issues: true })` flags `span_moment` for any
  `span: 2` page; flags `hidden_member_never_revealed` when appropriate
- `get_troop({ id: 1, search_map_encounters: true })` returns encounter refs
  with `weight` and `regionSet` for random encounter entries
- `get_enemy({ id: 1, search_troops: true })` returns real `troopRefs` with
  `troopId`, `troopName`, `memberIndex` — no longer returns empty stub
- TypeScript compiles without errors
- All four tools registered in `index.ts` and visible in MCP tool list
