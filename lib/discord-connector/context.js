// Lädt den aktuellen Stand des Servers (Channels, Rollen, Bot-Rechte) für einen Werkzeug-Aufruf.

import { getConfig } from "./config";
import { api, cmpId, DiscordError } from "./discord";
import { has, PERMS } from "./perms";

export const T = {
  TEXT: 0,
  VOICE: 2,
  CATEGORY: 4,
  NEWS: 5,
  NEWS_THREAD: 10,
  PUBLIC_THREAD: 11,
  PRIVATE_THREAD: 12,
  STAGE: 13,
  FORUM: 15,
  MEDIA: 16,
};

export const TYPE_NAME = {
  0: "text",
  2: "voice",
  4: "category",
  5: "news",
  10: "news-thread",
  11: "thread",
  12: "private-thread",
  13: "stage",
  15: "forum",
  16: "media",
};

export const TEXT_LIKE = new Set([T.TEXT, T.NEWS, T.FORUM, T.MEDIA]);
export const VOICE_LIKE = new Set([T.VOICE, T.STAGE]);
export const THREAD_TYPES = new Set([T.NEWS_THREAD, T.PUBLIC_THREAD, T.PRIVATE_THREAD]);
export const MESSAGE_CHANNELS = new Set([T.TEXT, T.NEWS, T.VOICE, T.STAGE, ...THREAD_TYPES]);

export async function loadCtx() {
  const { guildId } = getConfig();
  const [guild, channels, me] = await Promise.all([
    api(`/guilds/${guildId}`, { query: { with_counts: true } }),
    api(`/guilds/${guildId}/channels`),
    api(`/users/@me`),
  ]);
  const member = await api(`/guilds/${guildId}/members/${me.id}`);
  const roles = [...(guild.roles ?? [])].sort((a, b) => b.position - a.position || cmpId(a.id, b.id));
  const roleMap = new Map(roles.map((r) => [r.id, r]));
  let perms = BigInt(roleMap.get(guildId)?.permissions ?? "0");
  let topPos = 0;
  for (const rid of member.roles ?? []) {
    const role = roleMap.get(rid);
    if (role) {
      perms |= BigInt(role.permissions ?? "0");
      topPos = Math.max(topPos, role.position);
    }
  }
  const admin = has(perms, PERMS.ADMINISTRATOR) || guild.owner_id === me.id;
  return {
    guildId,
    guild,
    channels,
    chMap: new Map(channels.map((c) => [c.id, c])),
    roles,
    roleMap,
    me,
    member,
    admin,
    perms,
    topPos,
    hooks: new Map(),
  };
}

export const bucket = (c) => (VOICE_LIKE.has(c.type) ? 1 : 0);

/** Channels in der Reihenfolge der Discord-Seitenleiste. */
export function sidebar(channels) {
  const byPos = (a, b) => (a.position ?? 0) - (b.position ?? 0) || cmpId(a.id, b.id);
  const byBucket = (a, b) => bucket(a) - bucket(b) || byPos(a, b);
  const list = channels.filter((c) => !THREAD_TYPES.has(c.type));
  const cats = list.filter((c) => c.type === T.CATEGORY).sort(byPos);
  const catIds = new Set(cats.map((c) => c.id));
  const out = list
    .filter((c) => c.type !== T.CATEGORY && (!c.parent_id || !catIds.has(c.parent_id)))
    .sort(byBucket)
    .map((ch) => ({ ch, depth: 0 }));
  for (const cat of cats) {
    out.push({ ch: cat, depth: 0 });
    for (const ch of list.filter((c) => c.parent_id === cat.id).sort(byBucket)) out.push({ ch, depth: 1 });
  }
  return out;
}

export function requireChannel(ctx, id) {
  const ch = ctx.chMap.get(String(id));
  if (!ch) throw new DiscordError(404, `Channel ${id} gibt es auf diesem Server nicht`);
  return ch;
}

/** Channel oder Thread auf diesem Server finden (Threads stehen nicht in der Channel-Liste). */
export async function resolveChannel(ctx, id) {
  const known = ctx.chMap.get(String(id));
  if (known) return known;
  const fetched = await api(`/channels/${id}`).catch(() => null);
  if (!fetched || fetched.guild_id !== ctx.guildId) {
    throw new DiscordError(404, `Channel/Thread ${id} gibt es auf diesem Server nicht`);
  }
  return fetched;
}

function overwrite(ch, id) {
  return (ch?.permission_overwrites ?? []).find((o) => o.id === id);
}

export function isPrivate(ctx, ch) {
  const ow = overwrite(ch, ctx.guildId);
  return Boolean(ow && has(BigInt(ow.deny ?? "0"), PERMS.VIEW_CHANNEL));
}

/** Rollen und Mitglieder, die per eigener Freigabe sehen dürfen (Admins sehen sowieso alles). */
export function visibleTo(ctx, ch) {
  const roles = [];
  let members = 0;
  for (const o of ch?.permission_overwrites ?? []) {
    if (o.id === ctx.guildId || !has(BigInt(o.allow ?? "0"), PERMS.VIEW_CHANNEL)) continue;
    if (Number(o.type) === 1) members++;
    else roles.push(ctx.roleMap.get(o.id)?.name ?? `Rolle ${o.id}`);
  }
  if (members) roles.push(members === 1 ? "1 Mitglied" : `${members} Mitglieder`);
  return roles;
}

export function isReadOnly(ctx, ch) {
  const ow = overwrite(ch, ctx.guildId);
  return Boolean(ow && has(BigInt(ow.deny ?? "0"), PERMS.SEND_MESSAGES));
}

function owKey(list) {
  return JSON.stringify(
    (list ?? [])
      .map((o) => [o.id, Number(o.type), String(o.allow ?? "0"), String(o.deny ?? "0")])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );
}

/** true = Rechte wie die Kategorie, false = eigene Rechte, null = keine Kategorie. */
export function isSynced(ctx, ch) {
  if (!ch.parent_id) return null;
  const parent = ctx.chMap.get(ch.parent_id);
  if (!parent) return null;
  return owKey(ch.permission_overwrites) === owKey(parent.permission_overwrites);
}

export function roleState(ctx, role) {
  if (!role) return { ok: false, why: "Rolle gibt es nicht" };
  if (role.id === ctx.guildId) return { ok: false, why: "@everyone kann nicht umbenannt werden" };
  if (role.managed) return { ok: false, why: "wird von einem Bot oder Discord verwaltet" };
  if (role.position >= ctx.topPos) {
    return { ok: false, why: "steht über der Bot-Rolle – Bot-Rolle in den Servereinstellungen weiter nach oben ziehen" };
  }
  if (!ctx.admin && !has(ctx.perms, PERMS.MANAGE_ROLES)) return { ok: false, why: "dem Bot fehlt „Rollen verwalten“" };
  return { ok: true };
}

export function roleLabel(ctx, id) {
  if (id === ctx.guildId) return "@everyone";
  const r = ctx.roleMap.get(id);
  return r ? `Rolle „${r.name}“` : `ID ${id}`;
}

export function chLabel(ch) {
  return ch?.type === T.CATEGORY ? `Kategorie „${ch.name}“` : `„${ch?.name}“`;
}

export function jumpLink(guildId, channelId, messageId) {
  return `https://discord.com/channels/${guildId}/${channelId}${messageId ? `/${messageId}` : ""}`;
}

export async function channelHooks(ctx, channelId) {
  if (!ctx.hooks.has(channelId)) {
    const list = await api(`/channels/${channelId}/webhooks`).catch(() => []);
    ctx.hooks.set(channelId, Array.isArray(list) ? list : []);
  }
  return ctx.hooks.get(channelId);
}

export function hexColor(value) {
  return value ? `#${value.toString(16).padStart(6, "0")}` : null;
}
