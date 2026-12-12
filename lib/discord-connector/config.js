// Einstellungen aus den Environment Variables (bei Vercel unter Settings → Environment Variables).

export function getConfig() {
  const env = process.env;
  return {
    token: (env.DISCORD_BOT_TOKEN || "").trim(),
    guildId: (env.DISCORD_GUILD_ID || "").trim(),
    secret: (env.MCP_SECRET || "").trim(),
    logChannelId: (env.LOG_CHANNEL_ID || "").trim(),
    postName: (env.POST_USERNAME || "Bennys").trim() || "Bennys",
    postAvatar: (env.POST_AVATAR_URL || "").trim(),
    apiBase: (env.DISCORD_API_BASE || "https://discord.com/api/v10").replace(/\/+$/, ""),
    allowLocalFetch: env.ALLOW_LOCAL_FETCH === "1",
  };
}

export const MIN_SECRET_LENGTH = 24;

export function configProblems() {
  const c = getConfig();
  const problems = [];
  if (!c.token) problems.push("DISCORD_BOT_TOKEN fehlt");
  if (!/^\d{15,22}$/.test(c.guildId)) problems.push("DISCORD_GUILD_ID fehlt oder ist keine gültige Server-ID");
  if (c.secret.length < MIN_SECRET_LENGTH) problems.push(`MCP_SECRET fehlt oder ist kürzer als ${MIN_SECRET_LENGTH} Zeichen`);
  return problems;
}
