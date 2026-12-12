// Protokoll: Jede Änderung landet im privaten Channel #claude-log – mit undo.json zum Zurückspielen.

import { getConfig } from "./config";
import { T } from "./context";
import { api, buildForm, errText } from "./discord";
import { PERMS } from "./perms";

export const LOG_NAME = "claude-log";
export const UNDONE_MARK = "(rückgängig gemacht)";
const MAX_LOG_FILES = 9;
const MAX_LOG_BYTES = 9 * 1024 * 1024;

export async function findLogChannel(ctx) {
  const fixed = getConfig().logChannelId;
  if (fixed && ctx.chMap.has(fixed)) return ctx.chMap.get(fixed);
  return ctx.channels.find((c) => c.type === T.TEXT && String(c.name).toLowerCase().includes(LOG_NAME)) ?? null;
}

export async function ensureLogChannel(ctx) {
  const found = await findLogChannel(ctx);
  if (found) return found;
  const overwrites = [{ id: ctx.guildId, type: 0, allow: "0", deny: PERMS.VIEW_CHANNEL.toString() }];
  if (!ctx.admin) {
    const allow = PERMS.VIEW_CHANNEL | PERMS.SEND_MESSAGES | PERMS.READ_MESSAGE_HISTORY | PERMS.ATTACH_FILES | PERMS.EMBED_LINKS;
    overwrites.push({ id: ctx.me.id, type: 1, allow: allow.toString(), deny: "0" });
  }
  const created = await api(`/guilds/${ctx.guildId}/channels`, {
    method: "POST",
    reason: "Claude-Connector: Protokoll-Channel",
    body: {
      name: LOG_NAME,
      type: T.TEXT,
      topic: "Protokoll aller Änderungen durch Claude. Bitte nicht löschen – wird zum Rückgängigmachen gebraucht.",
      permission_overwrites: overwrites,
      position: 999,
    },
  });
  ctx.channels.push(created);
  ctx.chMap.set(created.id, created);
  return created;
}

const COLORS = { change: 0xf0b232, create: 0x23a55a, delete: 0xf23f43, undo: 0x5865f2 };

export function colorFor(kind) {
  if (/deleted/.test(kind)) return COLORS.delete;
  if (/created|posted/.test(kind)) return COLORS.create;
  return COLORS.change;
}

/** Schreibt einen Protokolleintrag. Gibt die Nachrichten-ID (= Log-ID) zurück. */
export async function commit(ctx, title, lines, undo, files = [], isUndo = false) {
  if (!undo) return { id: null };
  try {
    const log = await ensureLogChannel(ctx);
    let description = "";
    for (const [i, line] of lines.entries()) {
      const next = `${description}${line}\n`;
      if (next.length > 3800) {
        description += `… und ${lines.length - i} weitere`;
        break;
      }
      description = next;
    }
    const payload = { v: 1, guild_id: ctx.guildId, created_at: new Date().toISOString(), ...undo };
    const json = new TextEncoder().encode(JSON.stringify(payload));
    const attach = [{ name: "undo.json", data: json, type: "application/json" }];
    let total = json.byteLength;
    let skipped = 0;
    for (const f of files) {
      if (attach.length >= MAX_LOG_FILES + 1 || total + f.data.byteLength > MAX_LOG_BYTES) {
        skipped++;
        continue;
      }
      attach.push(f);
      total += f.data.byteLength;
    }
    if (skipped) description += `\n⚠️ ${skipped} Datei(en) waren zu groß für das Protokoll und können nicht wiederhergestellt werden.`;
    const embed = {
      title: title.slice(0, 250),
      description: description.trim() || "–",
      color: isUndo ? COLORS.undo : colorFor(undo.kind),
      footer: { text: "Rückgängig machen: Claude Bescheid sagen (undo_change mit dieser Nachrichten-ID)" },
      timestamp: new Date().toISOString(),
    };
    const form = buildForm({ embeds: [embed], allowed_mentions: { parse: [] } }, attach);
    const msg = await api(`/channels/${log.id}/messages`, { method: "POST", form });
    return { id: msg.id, warning: skipped ? `${skipped} Datei(en) zu groß für das Protokoll` : undefined };
  } catch (e) {
    return { id: null, warning: `Protokoll konnte nicht geschrieben werden: ${errText(e)}` };
  }
}

export async function loadUndo(ctx, logMessageId) {
  const log = await findLogChannel(ctx);
  if (!log) throw new Error("Es gibt noch keinen Protokoll-Channel (#claude-log).");
  const msg = await api(`/channels/${log.id}/messages/${logMessageId}`);
  const embed = msg.embeds?.[0] ?? {};
  const file = (msg.attachments ?? []).find((a) => a.filename === "undo.json");
  if (!file) throw new Error("Dieser Protokolleintrag enthält keine Rückgängig-Daten.");
  const res = await fetch(file.url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Rückgängig-Daten konnten nicht geladen werden (${res.status}).`);
  const undo = await res.json();
  if (undo.guild_id && undo.guild_id !== ctx.guildId) throw new Error("Dieser Eintrag gehört zu einem anderen Server.");
  const files = (msg.attachments ?? [])
    .filter((a) => a.filename !== "undo.json")
    .map((a) => ({ name: a.filename, url: a.url }));
  return { log, msg, embed, undo, files, undone: String(embed.title ?? "").includes(UNDONE_MARK) };
}

export async function markUndone(logChannelId, msg, newLogId) {
  const embed = { ...(msg.embeds?.[0] ?? {}) };
  delete embed.type;
  embed.title = `↩️ ${String(embed.title ?? "").replace(/^↩️\s*/, "")} ${UNDONE_MARK}`.slice(0, 256);
  embed.color = 0x80848e;
  embed.description = `${embed.description ?? ""}\n\n↩️ Rückgängig gemacht${newLogId ? ` – siehe Eintrag ${newLogId}` : ""}`.slice(0, 4000);
  await api(`/channels/${logChannelId}/messages/${msg.id}`, { method: "PATCH", body: { embeds: [embed] } }).catch(() => undefined);
}
