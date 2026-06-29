import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { readJson } from "./utils/fileHandler.js";
import { getActor } from "./tools/actorTools.js";
import { getAnimation } from "./tools/animationTools.js";
import { getArmor } from "./tools/armorTools.js";
import { getClass } from "./tools/classTools.js";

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

const transport = new StdioServerTransport();
await server.connect(transport);
