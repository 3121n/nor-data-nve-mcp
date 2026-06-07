/**
 * Apify Actor entry point — serves the NVE MCP server over Streamable HTTP
 * transport in Standby mode. Mirrors Apify's official `ts-mcp-empty` template
 * (Express + StreamableHTTPServerTransport on APIFY_CONTAINER_PORT, path /mcp).
 *
 * The npm-published binary remains the stdio server in `index.ts`; this file is
 * only used inside the Apify Docker image (CMD node dist/apify.js).
 */
import express, { type Request, type Response } from "express";
import cors from "cors";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Actor, log } from "apify";
import { registerNveTools } from "./nve.js";

await Actor.init();

// Charge the per-run start event once at boot (pay_per_event: "actor-start").
try {
  await Actor.charge({ eventName: "actor-start" });
} catch (err) {
  log.warning(`Could not charge actor-start event: ${String(err)}`);
}

function buildServer(): McpServer {
  const server = new McpServer({ name: "nve-mcp", version: "0.1.0" });
  // Emit a pay-per-event charge for every tool call (priced in pay_per_event.json).
  registerNveTools(server, async (toolName) => {
    try {
      await Actor.charge({ eventName: "tool-call" });
      log.info(`Charged tool-call event for ${toolName}`);
    } catch (err) {
      log.warning(`Could not charge tool-call event: ${String(err)}`);
    }
  });
  return server;
}

const app = express();
app.use(express.json());
app.use(
  cors({
    origin: "*",
    exposedHeaders: ["Mcp-Session-Id"],
  }),
);

// Apify Standby readiness probe.
app.get("/", (req: Request, res: Response) => {
  if (req.headers["x-apify-container-server-readiness-probe"]) {
    res.end("ok\n");
    return;
  }
  res.status(404).end();
});

app.post("/mcp", async (req: Request, res: Response) => {
  const server = buildServer();
  try {
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
    res.on("close", () => {
      transport.close();
      server.close();
    });
  } catch (err) {
    log.error(`Error handling MCP request: ${String(err)}`);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    }
  }
});

const methodNotAllowed = (_req: Request, res: Response) => {
  res.writeHead(405).end(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed." },
      id: null,
    }),
  );
};
app.get("/mcp", methodNotAllowed);
app.delete("/mcp", methodNotAllowed);

const PORT = process.env.APIFY_CONTAINER_PORT ? parseInt(process.env.APIFY_CONTAINER_PORT, 10) : 3000;
app.listen(PORT, () => {
  log.info(`NVE MCP server listening on port ${PORT} (path /mcp)`);
});

process.on("SIGINT", async () => {
  log.info("Shutting down NVE MCP server...");
  process.exit(0);
});
