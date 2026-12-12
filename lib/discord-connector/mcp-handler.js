// MCP-Handler für die Adresse /api/discord/mcp (Schlüssel als Header).

import { timingSafeEqual } from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getConfig, MIN_SECRET_LENGTH } from "./config";
import { buildServer } from "./server";

function safeEqual(given, secret) {
  if (secret.length < MIN_SECRET_LENGTH || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Schlüssel im Header: Authorization: Bearer <MCP_SECRET> (oder X-API-Key). */
export function headerKeyOk(req) {
  const secret = getConfig().secret;
  const auth = (req.headers.get("authorization") ?? "").trim();
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : auth;
  const apiKey = (req.headers.get("x-api-key") ?? "").trim();
  return safeEqual(bearer, secret) || safeEqual(apiKey, secret);
}

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

export async function handleMcp(req) {
  if (req.method !== "POST") {
    // Zustandslos: kein Event-Stream per GET, keine Sitzungen zum Beenden.
    return json(405, { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null }, { Allow: "POST" });
  }
  const server = buildServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  try {
    await server.connect(transport);
    return await transport.handleRequest(req);
  } catch (e) {
    console.error("MCP-Fehler:", e);
    return json(500, { jsonrpc: "2.0", error: { code: -32603, message: "Interner Fehler im Connector" }, id: null });
  } finally {
    void transport.close().catch(() => undefined);
    void server.close().catch(() => undefined);
  }
}

export function unauthorized() {
  return json(401, { jsonrpc: "2.0", error: { code: -32001, message: "Nicht autorisiert" }, id: null });
}
