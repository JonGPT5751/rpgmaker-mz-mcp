# Claude Code — RPG Maker MZ MCP: Build the Data Gathering Tools

## What this project is

You are working on an MCP (Model Context Protocol) server called
`rpgmaker-mz-mcp`. Its job is to give Claude structured access to an RPG
Maker MZ project's data files so Claude can assist with game development —
querying characters, animations, equipment, classes, and eventually helping
with debugging and balance analysis.

The server is written in TypeScript and uses the MCP SDK. The project root
path is configured via the environment variable `RPGMAKER_PROJECT_PATH`. All
RPG Maker data files live under `$RPGMAKER_PROJECT_PATH/data/`.

---

## What already exists

The server currently has four tools, all minimal stubs built for scaffolding
purposes:

- **`ping`** — returns "pong". Keep as-is.
- **`echo`** — echoes a message back. Keep as-is.
- **`get_maps`** — reads `MapInfos.json` and returns a simple list of map
  names and IDs. Keep as-is; it's fine for its purpose.
- **`get_actors`** — reads `Actors.json` and returns a list of actor names
  and IDs. **This tool must be replaced.** The new `get_actor` tool (note:
  singular, not plural) completely supersedes it with rich querying,
  resolution, and cross-file search. Remove or deprecate the old `get_actors`
  once the new one is working.

---

## Your task

Implement four new production-quality tools according to the attached
briefing document (`rpgmaker_mz_mcp_briefing.md`). The briefing is the
authoritative specification — read it fully before writing any code.

The four tools to build:

1. **`get_actor`** — query actors by name, ID, or all; resolve class, equips,
   traits; search map events and common events for actor references.

2. **`get_animation`** — query animations by name, ID, or all; handle the
   two distinct schemas (Effekseer vs MV-compatible) that coexist in
   `Animations.json`; verify assets; search for usages.

3. **`get_armor`** — query armors by name, ID, or all; resolve armor type
   and equipment slot names; find who can equip, who has it equipped, enemy
   drops, and shop appearances.

4. **`get_class`** — query classes by name, ID, or all; compute the EXP
   curve table; summarise stat growth at key levels; resolve skill learnings;
   detect multiclass plugins; compare multiple classes side-by-side.

---

## How to approach this

### Step 1 — Read the briefing completely before touching any code

The briefing contains:
- The complete TypeScript interfaces for every input and output type
- The shared utility functions written in full (copy them, don't rewrite)
- A list of the 10 most common pitfalls that cause silent wrong behavior
- A suggested file structure

### Step 2 — Build `src/utils/` first

Before writing any tool, implement the shared utilities the briefing defines:

- `fileHandler.ts` — `readJson()`, `zeroPad()`, `fileExists()`
- `constants.ts` — `PARAM_NAMES`, `XPARAM_NAMES`, `SPARAM_NAMES`, etc.
- `traitResolver.ts` — `resolveTraits()` and `resolveSingleTrait()`
- `shopSearch.ts` — `searchShopsForItem()`
- `mapSearch.ts` — `searchMapsForActor()`
- `expFormula.ts` — `expForLevel()`
- `types.ts` — all shared interfaces (`RawTrait`, `ResolvedTrait`, `MapRef`,
  `ShopRef`, and the RPG Maker data types)

These are used by multiple tools. Getting them right once is far better than
implementing similar logic three different ways.

### Step 3 — Implement tools one at a time

Implement and verify each tool before starting the next. Suggested order:
`get_class` → `get_armor` → `get_animation` → `get_actor`

This order works because:
- `get_class` uses the most shared utilities and validates them
- `get_armor` proves the `resolveTraits` and `searchShopsForItem` helpers
- `get_animation` is independent (no shared trait logic)
- `get_actor` is last because it calls the most other files and is the most
  complex

### Step 4 — Register tools in `index.ts`

Each tool needs to be registered in the MCP server's main entry point with:
- The tool name (snake_case)
- A clear description Claude will see when deciding which tool to call
- The input schema (derived from the TypeScript interfaces in the briefing)
- The handler function

---

## Key decisions already made (do not re-decide these)

These were deliberately chosen during design — implement them as specified:

- **Single tool per file, not one monolithic file.** Each tool gets its own
  file in `src/tools/`.

- **System.json is loaded once per tool call** at the top of the handler and
  passed down to helpers as an argument. Do not re-read it inside helpers.

- **`name` query returns all matches** (not just the first) when multiple
  entries match, with a `matchWarning` field. Don't error on ambiguity.

- **Resolution flags default to false.** Raw IDs are always returned.
  Resolved names are opt-in. Expensive searches (maps, shops, drops) are
  always opt-in.

- **`paramsCurveNote` is always included** in every `get_class` response —
  it's not gated behind a flag. The string is specified in the briefing.

- **`multiclassWarning` is omitted entirely** (not set to `null` or `false`)
  when no multiclass plugin is detected.

- **`get_actors` (plural, old tool) is replaced by `get_actor` (singular,
  new tool).** The old tool returned only names. The new tool accepts params
  and returns rich structured data.

---

## Things to watch out for

The briefing has a "Common pitfalls" section at the bottom — read it. The
most dangerous ones:

1. **`params[paramId][level - 1]`** in Classes.json — levels are 1-indexed
   but the array is 0-indexed. Off-by-one here produces silently wrong stats.

2. **`atypeId` vs `etypeId`** in Armors.json — both are integers but they
   resolve from different arrays in System.json (`armorTypes[]` vs
   `equipTypes[]`). Mixing these up is a common mistake.

3. **Every data array has `null` at index 0.** Filter nulls before any loop.

4. **Two animation schemas coexist** in Animations.json — detect per record,
   not per file.

5. **`learnings[n].note`** is a per-entry field on each skill learning, not
   the class-level `note`. Don't discard it.

---

## Definition of done

The implementation is complete when:

- All four tools are registered and callable via the MCP server
- `get_actor({ name: "Reid" })` returns structured actor data with equip slot
  names resolved from System.json (not hardcoded)
- `get_actor({ name: "Reid", resolve_traits: true })` returns decoded trait
  descriptions
- `get_animation({ id: 1 })` correctly identifies whether the record is
  Effekseer or MV-compatible
- `get_armor({ all: true, resolve_types: true })` returns all armors with
  `atypeName` and `etypeName` populated from System.json
- `get_class({ name: "Warrior", compute_exp_table: true })` returns a
  level-by-level EXP table computed from the formula in the briefing
- `get_class({ id: 1, compute_params_summary: true, compare_with: [2] })`
  returns a side-by-side stat comparison
- The old `get_actors` tool is removed or clearly marked deprecated
- TypeScript compiles without errors
- The server starts and all tools appear in the MCP tool list
