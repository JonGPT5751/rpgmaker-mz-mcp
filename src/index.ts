import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { readJson } from "./utils/fileHandler.js";
import { getActor } from "./tools/actorTools.js";
import { getAnimation } from "./tools/animationTools.js";
import { getArmor } from "./tools/armorTools.js";
import { getClass } from "./tools/classTools.js";
import { getEnemy } from "./tools/enemyTools.js";
import { getCommonEvent } from "./tools/commonEventTools.js";
import { getItem } from "./tools/itemTools.js";
import { getSkill } from "./tools/skillTools.js";
import { getWeapon } from "./tools/weaponTools.js";
import { getState } from "./tools/stateTools.js";
import { getSystem } from "./tools/systemTools.js";
import { getTroop } from "./tools/troopTools.js";

const server = new McpServer({
  name: "rpgmaker-mz-mcp",
  version: "1.0.0",
});

// Wraps a structured-result tool function as an MCP text response, serialising
// the result to pretty JSON and surfacing errors as readable text.
function jsonResult(fn: () => unknown) {
  try {
    const data = fn();
    return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      content: [{ type: "text" as const, text: `Error: ${message}` }],
      isError: true,
    };
  }
}

// ── Scaffolding tools (kept as-is) ──────────────────────────────────────────

server.tool("ping", "Responds with pong", {}, async () => ({
  content: [{ type: "text", text: "pong" }],
}));

server.tool(
  "echo",
  "Echoes back a message",
  { message: z.string() },
  async ({ message }) => ({ content: [{ type: "text", text: message }] }),
);

server.tool(
  "get_maps",
  "Returns all map names and IDs from the RPG Maker MZ project",
  {},
  async () => {
    const mapInfos = readJson("data/MapInfos.json") as Array<{
      id: number;
      name: string;
    } | null>;
    const maps = mapInfos
      .filter((m): m is { id: number; name: string } => m !== null && m.name !== "")
      .map((m) => `[${m.id}] ${m.name}`);
    return { content: [{ type: "text", text: maps.join("\n") }] };
  },
);

// ── Query-mode shared input fields ──────────────────────────────────────────

const queryFields = {
  name: z.string().optional().describe("Case-insensitive partial name match; returns all matches"),
  id: z.number().int().optional().describe("Direct ID (array index) lookup"),
  all: z.boolean().optional().describe("Return every record"),
};

// ── get_actor ───────────────────────────────────────────────────────────────

server.tool(
  "get_actor",
  "Query RPG Maker MZ actors by name, id, or all. Resolves class, equipment " +
    "slots (from System.json equipTypes), equip items, and traits; can search " +
    "maps and common events for actor references. Supersedes get_actors.",
  {
    ...queryFields,
    resolve_class: z.boolean().optional().describe("Resolve class name, learnings, and param curve"),
    resolve_equips: z.boolean().optional().describe("Resolve equipped weapon/armor names, params, traits"),
    resolve_traits: z.boolean().optional().describe("Decode trait codes into human-readable descriptions"),
    search_maps: z.boolean().optional().describe("Scan all map events for references to this actor (expensive)"),
    search_events: z.boolean().optional().describe("Scan common events for references to this actor"),
  },
  async (params) => jsonResult(() => getActor(params)),
);

// ── get_animation ────────────────────────────────────────────────────────────

server.tool(
  "get_animation",
  "Query RPG Maker MZ animations by name, id, or all. Classifies each record " +
    "as Effekseer or MV-compatible, decodes flash/sound timings, optionally " +
    "verifies asset files exist and searches skills/items for usages.",
  {
    ...queryFields,
    include_frames: z.boolean().optional().describe("Include the large MV frames[][][] array (MV records only)"),
    verify_assets: z.boolean().optional().describe("Check that referenced effect/image/SE files exist on disk"),
    search_usages: z.boolean().optional().describe("Search Skills/Items/Weapons for animationId references"),
  },
  async (params) => jsonResult(() => getAnimation(params)),
);

// ── get_armor ────────────────────────────────────────────────────────────────

server.tool(
  "get_armor",
  "Query RPG Maker MZ armors by name, id, or all. Resolves armor type " +
    "(atypeId -> armorTypes) and equip slot (etypeId -> equipTypes), computes " +
    "sell price, and can find equippers, current wearers, enemy drops, and shops.",
  {
    ...queryFields,
    atypeId: z.number().int().optional().describe("Filter by armor type id"),
    etypeId: z.number().int().optional().describe("Filter by equip slot id"),
    min_price: z.number().optional().describe("Filter: minimum price"),
    max_price: z.number().optional().describe("Filter: maximum price"),
    resolve_types: z.boolean().optional().describe("Populate atypeName and etypeName from System.json"),
    resolve_traits: z.boolean().optional().describe("Decode trait codes into descriptions"),
    resolve_equippers: z.boolean().optional().describe("Find actors/classes whose traits allow this armor type"),
    resolve_equipped_by: z.boolean().optional().describe("Find actors with this armor currently equipped"),
    resolve_drops: z.boolean().optional().describe("Find enemies that drop this armor"),
    search_shops: z.boolean().optional().describe("Find shop events selling this armor (expensive)"),
  },
  async (params) => jsonResult(() => getArmor(params)),
);

// ── get_class ────────────────────────────────────────────────────────────────

server.tool(
  "get_class",
  "Query RPG Maker MZ classes by name, id, or all. Computes the EXP curve, " +
    "summarises stat growth at key levels, resolves skill learnings and equip " +
    "access, detects multiclass plugins, and can compare multiple classes.",
  {
    ...queryFields,
    resolve_learnings: z.boolean().optional().describe("Resolve learned skill names"),
    resolve_traits: z.boolean().optional().describe("Decode trait codes into descriptions"),
    compute_exp_table: z.boolean().optional().describe("Compute level-by-level EXP table (null if a plugin override is detected)"),
    compute_params_summary: z.boolean().optional().describe("Summarise each stat at key levels (1/10/20/30/50/75/99) plus min/max"),
    include_full_params: z.boolean().optional().describe("Include the full 99-level params table for every stat"),
    search_actors: z.boolean().optional().describe("Find actors that use this class"),
    check_unreachable_learnings: z.boolean().optional().describe("Flag learnings at levels outside 1..99"),
    compare_with: z.array(z.number().int()).optional().describe("Other class IDs to compare side-by-side"),
    detect_multiclass: z.boolean().optional().describe("Scan plugins and notetags for multiclass/class-change systems"),
  },
  async (params) => jsonResult(() => getClass(params)),
);

// ── get_enemy ────────────────────────────────────────────────────────────────

server.tool(
  "get_enemy",
  "Get enemy data including base stats, battle AI actions, drop table, and " +
    "traits. Use for balance analysis, drop table queries, or understanding " +
    "enemy behavior patterns.",
  {
    ...queryFields,
    min_exp: z.number().optional().describe("Filter: minimum EXP reward"),
    max_exp: z.number().optional().describe("Filter: maximum EXP reward"),
    resolve_drops: z.boolean().optional().describe("Resolve dropped item/weapon/armor names"),
    resolve_actions: z.boolean().optional().describe("Resolve skill names and decode action condition targets"),
    resolve_traits: z.boolean().optional().describe("Decode trait codes into descriptions"),
    flag_rating_conflicts: z.boolean().optional().describe("Flag conditional actions that share a rating with Always actions"),
    search_troops: z.boolean().optional().describe("(Stubbed) find troops containing this enemy — returns [] for now"),
  },
  async (params) => jsonResult(() => getEnemy(params)),
);

// ── get_common_event ─────────────────────────────────────────────────────────

server.tool(
  "get_common_event",
  "Get common event data including the full command list with readable " +
    "previews, dependency analysis (which switches/variables the event reads " +
    "and writes), and caller search (which maps/items/skills call this event).",
  {
    ...queryFields,
    trigger: z.number().int().optional().describe("Filter by trigger: 0=none, 1=autorun, 2=parallel"),
    include_commands: z.boolean().optional().describe("Include the full commands[] list (DEFAULT true; pass false to omit)"),
    resolve_switch_name: z.boolean().optional().describe("Resolve switch/variable names into previews and dependencies"),
    search_callers: z.boolean().optional().describe("Find maps/common events/items/skills that call this event (expensive)"),
    check_parallel_safety: z.boolean().optional().describe("For parallel events, warn about loops with no break/exit"),
  },
  async (params) => jsonResult(() => getCommonEvent(params)),
);

// ── get_item ─────────────────────────────────────────────────────────────────

server.tool(
  "get_item",
  "Get item data including effects, damage, shop appearances, and which " +
    "enemies drop it. Use for consumables, key items, and hidden items.",
  {
    ...queryFields,
    itypeId: z.number().int().optional().describe("Filter by item type: 1=regular, 2=key, 3=hidden_a, 4=hidden_b"),
    occasion: z.number().int().optional().describe("Filter by occasion: 0=always, 1=battle, 2=menu, 3=never"),
    consumable: z.boolean().optional().describe("Filter by consumable flag"),
    resolve_effects: z.boolean().optional().describe("Decode effect codes into readable labels"),
    resolve_damage: z.boolean().optional().describe("Resolve damage type/element labels"),
    resolve_animation: z.boolean().optional().describe("Resolve the animation name"),
    resolve_drops: z.boolean().optional().describe("Find enemies that drop this item"),
    search_shops: z.boolean().optional().describe("Find shop events selling this item (expensive)"),
    flag_config_issues: z.boolean().optional().describe("Flag likely misconfigurations (consumable key items, never-usable, zero-formula damage)"),
  },
  async (params) => jsonResult(() => getItem(params)),
);

// ── get_skill ────────────────────────────────────────────────────────────────

server.tool(
  "get_skill",
  "Get skill data including cost, effects, damage formula, weapon " +
    "requirements, and who can use the skill (via class learnings, traits, or " +
    "enemy actions).",
  {
    ...queryFields,
    stypeId: z.number().int().optional().describe("Filter by skill type id"),
    occasion: z.number().int().optional().describe("Filter by occasion: 0=always, 1=battle, 2=menu, 3=never"),
    resolve_effects: z.boolean().optional().describe("Decode effect codes into readable labels"),
    resolve_damage: z.boolean().optional().describe("Resolve damage type/element labels"),
    resolve_animation: z.boolean().optional().describe("Resolve the animation name"),
    resolve_types: z.boolean().optional().describe("Resolve skill type and weapon-requirement names"),
    flag_config_issues: z.boolean().optional().describe("Flag likely misconfigurations"),
    search_users: z.boolean().optional().describe("Find who can use this skill: class learnings, actor/class traits, enemy actions"),
  },
  async (params) => jsonResult(() => getSkill(params)),
);

// ── get_weapon ───────────────────────────────────────────────────────────────

server.tool(
  "get_weapon",
  "Get weapon data including stat bonuses, weapon type, attack animation, who " +
    "can equip it, who has it equipped, enemy drops, shop appearances, and which " +
    "skills require this weapon type.",
  {
    ...queryFields,
    wtypeId: z.number().int().optional().describe("Filter by weapon type id"),
    min_price: z.number().optional().describe("Filter: minimum price"),
    max_price: z.number().optional().describe("Filter: maximum price"),
    resolve_types: z.boolean().optional().describe("Populate wtypeName and etypeName from System.json"),
    resolve_traits: z.boolean().optional().describe("Decode trait codes into descriptions"),
    resolve_animation: z.boolean().optional().describe("Resolve the attack animation name"),
    resolve_equippers: z.boolean().optional().describe("Find actors/classes whose traits allow this weapon type"),
    resolve_equipped_by: z.boolean().optional().describe("Find actors with this weapon currently equipped"),
    resolve_drops: z.boolean().optional().describe("Find enemies that drop this weapon"),
    search_shops: z.boolean().optional().describe("Find shop events selling this weapon (expensive)"),
    search_skills: z.boolean().optional().describe("Find skills that require this weapon type"),
  },
  async (params) => jsonResult(() => getWeapon(params)),
);

// ── get_state ────────────────────────────────────────────────────────────────

server.tool(
  "get_state",
  "Get state (status effect) data including removal conditions, messages, " +
    "traits applied to afflicted battlers, and usage search across all files " +
    "that inflict, remove, or resist this state.",
  {
    ...queryFields,
    restriction: z.number().int().optional().describe("Filter by restriction: 0=none,1=attack enemy,2=attack anyone,3=attack ally,4=cannot move"),
    resolve_traits: z.boolean().optional().describe("Decode trait codes into descriptions"),
    search_usages: z.boolean().optional().describe("Search all files for what inflicts/removes/resists this state (expensive, 7 files)"),
    flag_patterns: z.boolean().optional().describe("Detect structural patterns (permanent, restriction conflict, silent, possible immortal)"),
  },
  async (params) => jsonResult(() => getState(params)),
);

// ── get_system ───────────────────────────────────────────────────────────────

server.tool(
  "get_system",
  "Get project-level system configuration: game title, battle system mode " +
    "(front/side view), type registries (elements, weapon types, armor types, " +
    "skill types, equip slots), named switches and variables, installed plugins, " +
    "and game vocabulary (HP/MP names etc). Call this first at the start of a new session.",
  {
    include_registries: z.boolean().optional().describe("Include full type arrays (elements, weapon/armor/skill/equip types)"),
    include_named_switches: z.boolean().optional().describe("Include named (non-empty) switches with ids"),
    include_named_variables: z.boolean().optional().describe("Include named (non-empty) variables with ids"),
    include_all_switches: z.boolean().optional().describe("Include the full raw switches array"),
    include_all_variables: z.boolean().optional().describe("Include the full raw variables array"),
    include_terms: z.boolean().optional().describe("Include the full terms object (basic/params/commands/messages)"),
    include_audio: z.boolean().optional().describe("Include system audio (title/battle BGM, MEs, sounds)"),
    include_plugins: z.boolean().optional().describe("Include the plugins array (note: MZ stores active plugins in js/plugins.js, not System.json)"),
  },
  async (params) => jsonResult(() => getSystem(params)),
);

// ── get_troop ────────────────────────────────────────────────────────────────

server.tool(
  "get_troop",
  "Get troop (enemy encounter) data including member composition, battle event " +
    "pages with conditions and command lists, issue detection (hidden members, " +
    "span configuration), and map encounter search.",
  {
    ...queryFields,
    has_enemy: z.number().int().optional().describe("Filter to troops containing this enemy id"),
    has_pages: z.boolean().optional().describe("Filter by whether the troop has battle event pages"),
    resolve_members: z.boolean().optional().describe("Resolve enemy names for each member"),
    resolve_conditions: z.boolean().optional().describe("Resolve actor names in page conditions"),
    include_commands: z.boolean().optional().describe("Include each page's full commands[] (DEFAULT true; pass false to omit)"),
    resolve_switch_name: z.boolean().optional().describe("Resolve switch/variable names into previews and dependencies"),
    flag_issues: z.boolean().optional().describe("Flag empty troops, unrevealed hidden members, and moment/HP span issues"),
    search_map_encounters: z.boolean().optional().describe("Find maps whose random encounters or events use this troop (expensive)"),
  },
  async (params) => jsonResult(() => getTroop(params)),
);

const transport = new StdioServerTransport();
await server.connect(transport);
