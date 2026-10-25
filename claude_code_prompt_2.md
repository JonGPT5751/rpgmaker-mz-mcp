# Claude Code — RPG Maker MZ MCP: Build Batch 2

## Context — where we left off

You previously built the first batch of tools for the `rpgmaker-mz-mcp`
server. Here is what you built and what the codebase looks like right now:

### Already built and working
- `ping`, `echo`, `get_maps` — simple stubs, leave untouched
- `get_actor` — full actor tool with class/equip/trait resolution and map search
- `get_animation` — handles both Effekseer and MV-compatible schemas
- `get_armor` — full equip item tool with type resolution, shop/drop search
- `get_class` — full class tool with EXP computation and stat curve analysis

### Already in `src/utils/`
- `fileHandler.ts` — `readJson()`, `zeroPad()`, `fileExists()`
- `constants.ts` — trait name tables (`PARAM_NAMES`, `XPARAM_NAMES`, etc.)
- `traitResolver.ts` — `resolveTraits()`, `resolveSingleTrait()`
- `shopSearch.ts` — `searchShopsForItem(itemId, itemKind)`
- `mapSearch.ts` — `searchMapsForActor()`
- `expFormula.ts` — `expForLevel()`
- `queryHelper.ts` — shared name/id/all resolution with `matchWarning`
- `types.ts` — shared RPG Maker type definitions

The project root path comes from the `RPGMAKER_PROJECT_PATH` environment
variable. All data files are at `$RPGMAKER_PROJECT_PATH/data/`.

---

## Your task

Build four new tools in this order:

1. `get_enemy`
2. `get_common_event`
3. `get_item`
4. `get_skill`

The attached briefing document (`rpgmaker_mz_mcp_briefing_2.md`) is the
authoritative specification. Read it completely before writing any code.

---

## How to approach this

### Step 1 — Read the briefing fully before touching anything

The briefing contains complete TypeScript interfaces, critical implementation
notes, a full `resolveEffect()` implementation ready to copy, and a 10-item
pitfall list. The pitfalls in particular represent things that cause silently
wrong output if missed.

### Step 2 — Inspect the real project data first

Before implementing each tool, read the actual JSON file from the live project
to confirm schemas match the spec. The project data is at:
`$RPGMAKER_PROJECT_PATH/data/`

Key files to inspect before coding:
- `Enemies.json` — confirm `hasBossCollapseEffect` dataId (the spec assumes
  trait code 62, dataId 1 for "Boss" collapse, but verify against real data)
- `CommonEvents.json` — confirm the `flashTimings` structure and any edge cases
- `Items.json` and `Skills.json` — confirm all fields match the spec

This is the same workflow from batch 1, where inspecting real data revealed
that all 120 animations were Effekseer (not mixed schemas) and that
`system.plugins` doesn't exist in MZ's System.json. Real data catches
spec assumptions before they become bugs.

### Step 3 — Build new shared utilities before any tool files

The briefing specifies three new utility files. Build them first:

**`src/utils/usableResolver.ts`** — shared by `get_item` AND `get_skill`.
Contains `buildUsableItemBase()`, `resolveEffect()`, `resolveDamage()`,
and all the label decoder functions. The full `resolveEffect()` implementation
is provided verbatim in the briefing — copy it directly.

**`src/utils/commonEventHelper.ts`** — `getCodeName()`, `buildPreview()`,
`buildConditionalPreview()`, `buildDependencies()`. The full event command
code table (100+ entries) is in the briefing's `constants.ts` section —
add `EVENT_CODE_NAMES` and `STRUCTURAL_CODES` to the existing
`src/utils/constants.ts` rather than a separate file.

**`src/utils/enemyHelper.ts`** — `buildConditionLabel()`.

**`src/utils/skillSearch.ts`** — `searchSkillUsers()`.

### Step 4 — Implement tools one at a time, verify before continuing

Suggested test calls after each tool (run against real project data):

After `get_enemy`:
```
get_enemy({ name: "..." })  // use an actual enemy name from the project
get_enemy({ id: 1, resolve_drops: true, resolve_actions: true })
```

After `get_common_event`:
```
get_common_event({ id: 1 })  // should return commandSummary + dependencies
get_common_event({ id: 1, include_commands: false })  // no commands[]
```

After `get_item`:
```
get_item({ id: 1, resolve_effects: true })  // check HP recovery label format
get_item({ all: true, itypeId: 2 })  // filter key items only
```

After `get_skill`:
```
get_skill({ id: 1 })  // Attack — should have stypeLabel "none (not shown...)"
                       // with NO stypeWarning (system skill via note check)
get_skill({ id: 1, resolve_types: true, search_users: true })
```

### Step 5 — Register all four tools in `index.ts`

Add them alongside the existing six tools. The tool descriptions Claude
sees when deciding which to call should be clear and distinct:

- `get_enemy`: "Get enemy data including base stats, battle AI actions, drop
  table, and traits. Use for balance analysis, drop table queries, or
  understanding enemy behavior patterns."
- `get_common_event`: "Get common event data including the full command list
  with readable previews, dependency analysis (which switches/variables the
  event reads and writes), and caller search (which maps/items/skills call
  this event)."
- `get_item`: "Get item data including effects, damage, shop appearances, and
  which enemies drop it. Use for consumables, key items, and hidden items."
- `get_skill`: "Get skill data including cost, effects, damage formula, weapon
  requirements, and who can use the skill (via class learnings, traits, or
  enemy actions)."

---

## Key decisions already made — do not re-decide

- **Enemy `params[]` → output as `baseStats`**, always with `baseStatsNote`.
  Never call it `params` in output.

- **`dropItems[]` empty slots** (`kind: 0`) are filtered out. The array
  length is NOT hardcoded to 3 — iterate defensively.

- **`include_commands` defaults TRUE** in `get_common_event`. This is the
  only flag across all tools that defaults to true.

- **`dependencies` in `get_common_event` is always built** with no flag. Not
  optional. This is the bridge to the future Debug tier.

- **`parse_commands` / tree reconstruction is v2.** Do not implement
  `commandTree`, `parseCommandTree`, or `CommandBlock`. Flat list only.

- **`itypeId` for items is hardcoded 1–4**, NOT looked up in System.json.
  This is the one exception to the "always resolve from System.json" rule.

- **System skill detection** uses `skill.note.includes("will be used when
  you select")` — NOT a hardcoded ID threshold.

- **`weaponRequirement` is OR** when both `requiredWtypeId` fields are
  non-zero. Must be labeled `"Sword OR Dagger"`, not `"Sword AND Dagger"`.

- **Warning fields (`stypeWarning`, `statOverrideWarning`, `multiclassWarning`,
  `zeroCostWarning`)** are OMITTED (not null, not false) when their conditions
  are not met. Consistent omission pattern across all tools.

- **`search_troops` in `get_enemy` is STUBBED** — return `troopRefs: []`
  until Troops.json is designed. Include the parameter in the schema.

- **`flag_rating_conflicts`** only checks conditional actions vs Always
  actions. Does not check conditional vs conditional.

---

## Things to watch out for

1. **`resolveEffect` code 21, dataId 0** is "Normal Attack states" — not a
   reference to State #0. Special-case it before the states array lookup.

2. **HP/MP recovery (codes 11/12)** use BOTH `value1` (% of max) AND
   `value2` (flat). Both must appear in the label string.

3. **`animationId: -1`** means "default attack animation" — do NOT look up
   in Animations.json. Return `animationLabel: "default_attack"`.

4. **`commandSummary`** includes indent 0 AND indent 1. Not just top-level.
   Exclude structural end markers at both levels.

5. **`buildPreview` for Conditional Branch (code 111) type 4** (actor
   condition) returns the generic `"If Actor #N [condition M]"` — no
   further decoding of actor condition sub-types.

6. **The `dependencies` block** in `get_common_event` scans the FULL
   command list, not just the summary. All switch reads (code 111 type 0),
   switch writes (code 121), variable reads (code 111 type 1), variable
   writes (code 122), item changes (code 126), weapon changes (code 127),
   armor changes (code 128), actor commands (codes 311–323), and common
   event calls (code 117) must be aggregated and deduplicated.

7. **`tpNetNote`** only appears when BOTH `tpCost > 0` AND `tpGain > 0`.
   A skill that only costs or only gains TP does not get this field.

8. **`messageNote`** only appears when the message strings contain `%1`.
   Most skills won't trigger it.

---

## Definition of done

All four tools are complete when:

- `get_enemy({ id: 1, resolve_drops: true, resolve_actions: true })` returns
  `baseStats` (not `params`), `baseStatsNote`, filtered drops, decoded
  action conditions with labels, and `actionsNote`
- `get_common_event({ id: 1 })` returns `commandSummary` (indent 0 + 1),
  `dependencies`, AND full `commands[]` by default (without any flag)
- `get_common_event({ id: 1, include_commands: false })` returns everything
  EXCEPT the `commands[]` array
- `get_item({ id: 1, resolve_effects: true })` returns HP recovery label
  correctly showing both % and flat components
- `get_item({ all: true, flag_config_issues: true })` flags key items with
  `consumable: true` and items with damage type set but formula `"0"`
- `get_skill({ id: 1 })` returns `stypeLabel: "none (not shown in skill menu)"`
  with NO `stypeWarning` (note field check correctly identifies system skill)
- `get_skill({ id: 9, search_users: true })` returns `userRefs` from all four
  sources: class learnings, actor traits, class traits, enemy actions
- TypeScript compiles without errors
- All four tools are registered in `index.ts` and visible in the MCP tool list
