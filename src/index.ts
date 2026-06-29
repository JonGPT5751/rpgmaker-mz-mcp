import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({
  name: "rpgmaker-mz-mcp",
  version: "0.1.0"
});

server.registerTool(
  "ping",
  {
    title: "Ping",
    description: "Simple test tool to confirm the RPG Maker MZ MCP server is running.",
    inputSchema: {}
  },
  async () => {
    return {
      content: [
        {
          type: "text",
          text: "pong from rpgmaker-mz-mcp"
        }
      ]
    };
  }
);

server.registerTool(
  "echo",
  {
    title: "Echo",
    description: "Echoes back a message. Useful for testing tool arguments.",
    inputSchema: {
      message: z.string().describe("The message to echo back.")
    }
  },
  async ({ message }) => {
    return {
      content: [
        {
          type: "text",
          text: `You said: ${message}`
        }
      ]
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);