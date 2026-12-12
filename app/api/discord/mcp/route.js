// MCP-Connector für Discord.
// Adresse: https://<projekt>.vercel.app/api/discord/mcp
// Schlüssel als Request-Header: Authorization: Bearer <MCP_SECRET>

import { handleMcp, headerKeyOk, unauthorized } from "@/lib/discord-connector/mcp-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(req) {
  if (!headerKeyOk(req)) return unauthorized();
  return handleMcp(req);
}

export { handle as GET, handle as POST, handle as DELETE };
