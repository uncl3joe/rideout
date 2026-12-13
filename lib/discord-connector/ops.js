// Alle Änderungen am Server. Jede Operation liefert Rückgängig-Daten für das Protokoll.

import { getConfig } from "./config";
import {
  bucket,
  channelHooks,
  chLabel,
  hexColor,
  jumpLink,
  MESSAGE_CHANNELS,
  resolveChannel,
  roleLabel,
  roleState,
  T,
  TEXT_LIKE,
  THREAD_TYPES,
} from "./context";
import { api, buildForm, cmpId, DiscordError, errText } from "./discord";
import {
  cleanEmbed,
  mapMedia,
  mediaUrls,
  messageProblems,
  messageSignature,
  parseCdnAttachment,
  richOnly,
  toDiscordEmbed,
  urlPath,
} from "./embeds";
import { download, MAX_TOTAL_BYTES, safeFilename, uniqueNames } from "./files";
import { findLogChannel } from "./log";
import { bitsFrom, namesFrom, PERMS } from "./perms";
import { ROLE } from "../discord-bot";

const result = () => ({ ok: [], errors: [], undo: null });

// --------------------------------------------------------------------------- Channels

const TOPIC_TYPES = new Set([T.TEXT, T.NEWS, T.FORUM, T.MEDIA]);
const SETTING_TYPES = new Set([T.TEXT, T.NEWS, T.FORUM, T.MEDIA, T.VOICE, T.STAGE]);

function chField(ch, key) {
  if (key === "name") return ch.name;
  if (key === "topic") return ch.topic ?? "";
  if (key === "nsfw") return Boolean(ch.nsfw);
  if (key === "slowmode_seconds") return ch.rate_limit_per_user ?? 0;
  return undefined;
}

export async function opUpdateChannels(ctx, changes, reason, force = false) {
  const r = result();
  const items = [];
  for (const c of changes) {
    const ch = ctx.chMap.get(String(c.channel_id));
    if (!ch) {
      r.errors.push(`${c.channel_id}: Channel gibt es auf diesem Server nicht`);
      continue;
    }
    const label = chLabel(ch);
    if (c.expect && !force) {
      const moved = Object.entries(c.expect).some(([k, v]) => chField(ch, k) !== v);
      if (moved) {
        r.errors.push(`${label}: wurde inzwischen erneut geändert – übersprungen (mit force trotzdem zurücksetzen)`);
        continue;
      }
    }
    const patch = {};
    const before = {};
    if (c.name !== undefined && c.name !== ch.name) {
      const name = c.name.trim();
      if (!name || name.length > 100) {
        r.errors.push(`${label}: Der Name muss 1–100 Zeichen lang sein`);
        continue;
      }
      patch.name = name;
      before.name = ch.name;
    }
    if (c.topic !== undefined && c.topic !== (ch.topic ?? "")) {
      if (!TOPIC_TYPES.has(ch.type)) {
        r.errors.push(`${label}: Dieser Channel-Typ hat kein Thema`);
        continue;
      }
      if (c.topic.length > (ch.type === T.TEXT || ch.type === T.NEWS ? 1024 : 4096)) {
        r.errors.push(`${label}: Das Thema ist zu lang`);
        continue;
      }
      patch.topic = c.topic === "" ? null : c.topic;
      before.topic = ch.topic ?? "";
    }
    if (c.nsfw !== undefined && c.nsfw !== Boolean(ch.nsfw)) {
      if (!SETTING_TYPES.has(ch.type)) {
        r.errors.push(`${label}: NSFW gibt es bei diesem Typ nicht`);
        continue;
      }
      patch.nsfw = c.nsfw;
      before.nsfw = Boolean(ch.nsfw);
    }
    if (c.slowmode_seconds !== undefined && c.slowmode_seconds !== (ch.rate_limit_per_user ?? 0)) {
      if (!SETTING_TYPES.has(ch.type)) {
        r.errors.push(`${label}: Slowmode gibt es bei diesem Typ nicht`);
        continue;
      }
      patch.rate_limit_per_user = c.slowmode_seconds;
      before.slowmode_seconds = ch.rate_limit_per_user ?? 0;
    }
    if (!Object.keys(patch).length) {
      r.ok.push(`${label}: ist schon so – nichts geändert`);
      continue;
    }
    try {
      const updated = await api(`/channels/${ch.id}`, { method: "PATCH", body: patch, reason });
      const oldName = ch.name;
      Object.assign(ch, updated);
      const after = {};
      for (const k of Object.keys(before)) after[k] = chField(ch, k);
      items.push({ channel_id: ch.id, before, after });
      const parts = [];
      if ("topic" in before) parts.push(after.topic ? "Thema geändert" : "Thema entfernt");
      if ("nsfw" in before) parts.push(`NSFW ${after.nsfw ? "an" : "aus"}`);
      if ("slowmode_seconds" in before) parts.push(`Slowmode ${after.slowmode_seconds} s`);
      const prefix = ch.type === T.CATEGORY ? "Kategorie " : "";
      if ("name" in before) {
        const adjusted = patch.name !== ch.name ? ` (Discord hat daraus „${ch.name}“ gemacht)` : "";
        r.ok.push(`${prefix}${oldName} → ${ch.name}${adjusted}${parts.length ? ` · ${parts.join(" · ")}` : ""}`);
      } else {
        r.ok.push(`${prefix}„${ch.name}“: ${parts.join(" · ")}`);
      }
    } catch (e) {
      r.errors.push(`${label}: ${errText(e)}`);
    }
  }
  if (items.length) r.undo = { kind: "channels", items };
  return r;
}

export async function opMoveChannels(ctx, moves, sync, reason) {
  const r = result();
  const work = new Map();
  for (const c of ctx.channels) {
    if (!THREAD_TYPES.has(c.type)) work.set(c.id, { id: c.id, type: c.type, parent_id: c.parent_id ?? null, position: c.position ?? 0 });
  }
  const orig = new Map([...work].map(([k, v]) => [k, { ...v }]));
  const siblings = (w) =>
    [...work.values()]
      .filter(
        (x) =>
          x.id !== w.id &&
          (w.type === T.CATEGORY
            ? x.type === T.CATEGORY
            : x.type !== T.CATEGORY && x.parent_id === w.parent_id && bucket(x) === bucket(w)),
      )
      .sort((a, b) => a.position - b.position || cmpId(a.id, b.id));
  const renumber = (list) => list.forEach((x, i) => (x.position = i));
  const described = [];

  for (const m of moves) {
    const w = work.get(String(m.channel_id));
    const ch = ctx.chMap.get(String(m.channel_id));
    if (!w || !ch) {
      r.errors.push(`${m.channel_id}: Channel gibt es auf diesem Server nicht`);
      continue;
    }
    if (w.type === T.CATEGORY && m.category_id) {
      r.errors.push(`${chLabel(ch)}: Kategorien können nicht in andere Kategorien`);
      continue;
    }
    if (m.category_id) {
      const cat = ctx.chMap.get(String(m.category_id));
      if (!cat || cat.type !== T.CATEGORY) {
        r.errors.push(`${chLabel(ch)}: ${m.category_id} ist keine Kategorie`);
        continue;
      }
    }
    renumber(siblings(w));
    if (m.category_id !== undefined && w.type !== T.CATEGORY) w.parent_id = m.category_id === null ? null : String(m.category_id);
    const list = siblings(w);
    const idx =
      m.position === undefined || m.position === null ? list.length : Math.max(0, Math.min(Math.floor(m.position), list.length));
    list.splice(idx, 0, w);
    renumber(list);
    const catName = w.parent_id ? ctx.chMap.get(w.parent_id)?.name : null;
    const where = w.type === T.CATEGORY ? "" : catName ? `in „${catName}“, ` : "ohne Kategorie, ";
    described.push(`${chLabel(ch)} → ${where}Position ${idx + 1}`);
  }

  const changed = [...work.values()].filter((w) => {
    const o = orig.get(w.id);
    return o.position !== w.position || o.parent_id !== w.parent_id;
  });
  if (!changed.length) {
    if (!r.errors.length) r.ok.push("Die Reihenfolge ist schon so – nichts geändert");
    return r;
  }
  const moved = changed.filter((w) => orig.get(w.id).parent_id !== w.parent_id);
  const overwritesBefore = sync
    ? Object.fromEntries(moved.map((w) => [w.id, ctx.chMap.get(w.id)?.permission_overwrites ?? []]))
    : undefined;
  const payload = changed.map((w) => {
    const o = orig.get(w.id);
    const entry = { id: w.id, position: w.position };
    if (o.parent_id !== w.parent_id) {
      entry.parent_id = w.parent_id;
      if (sync) entry.lock_permissions = true;
    }
    return entry;
  });
  try {
    await api(`/guilds/${ctx.guildId}/channels`, { method: "PATCH", body: payload, reason });
  } catch (e) {
    r.errors.push(`Verschieben fehlgeschlagen: ${errText(e)}`);
    return r;
  }
  for (const w of changed) {
    const ch = ctx.chMap.get(w.id);
    if (!ch) continue;
    ch.position = w.position;
    ch.parent_id = w.parent_id;
    if (sync && moved.includes(w) && w.parent_id) {
      ch.permission_overwrites = structuredClone(ctx.chMap.get(w.parent_id)?.permission_overwrites ?? []);
    }
  }
  r.ok.push(...described);
  if (sync && moved.length) r.ok.push("Rechte der verschobenen Channels an die neue Kategorie angeglichen");
  r.undo = {
    kind: "positions",
    items: changed.map((w) => ({
      channel_id: w.id,
      before: { parent_id: orig.get(w.id).parent_id, position: orig.get(w.id).position },
      after: { parent_id: w.parent_id, position: w.position },
    })),
    overwrites_before: overwritesBefore,
  };
  return r;
}

export async function opRestorePositions(ctx, items, overwritesBefore, reason) {
  const r = result();
  const valid = items.filter((i) => ctx.chMap.has(i.channel_id));
  const missing = items.length - valid.length;
  if (missing) r.errors.push(`${missing} Channel(s) gibt es nicht mehr`);
  const payload = valid.map((i) => {
    const ch = ctx.chMap.get(i.channel_id);
    const entry = { id: i.channel_id, position: i.before.position };
    const parent = i.before.parent_id;
    if ((ch.parent_id ?? null) !== parent && (parent === null || ctx.chMap.has(parent))) entry.parent_id = parent;
    return entry;
  });
  const undoItems = valid.map((i) => {
    const ch = ctx.chMap.get(i.channel_id);
    return { channel_id: i.channel_id, before: { parent_id: ch.parent_id ?? null, position: ch.position ?? 0 }, after: i.before };
  });
  const currentOverwrites = {};
  try {
    if (payload.length) await api(`/guilds/${ctx.guildId}/channels`, { method: "PATCH", body: payload, reason });
    for (const [id, overwrites] of Object.entries(overwritesBefore ?? {})) {
      const ch = ctx.chMap.get(id);
      if (!ch) continue;
      currentOverwrites[id] = ch.permission_overwrites ?? [];
      await api(`/channels/${id}`, { method: "PATCH", body: { permission_overwrites: overwrites }, reason });
      ch.permission_overwrites = overwrites;
    }
  } catch (e) {
    r.errors.push(`Zurücksetzen fehlgeschlagen: ${errText(e)}`);
    return r;
  }
  for (const i of valid) {
    const ch = ctx.chMap.get(i.channel_id);
    ch.position = i.before.position;
    if (payload.find((p) => p.id === i.channel_id && "parent_id" in p)) ch.parent_id = i.before.parent_id;
  }
  r.ok.push(`${valid.length} Channel(s) an die alte Stelle zurückgeschoben`);
  r.undo = {
    kind: "positions",
    items: undoItems,
    overwrites_before: Object.keys(currentOverwrites).length ? currentOverwrites : undefined,
  };
  return r;
}

const TYPE_IN = { text: T.TEXT, voice: T.VOICE, category: T.CATEGORY, news: T.NEWS, forum: T.FORUM, stage: T.STAGE };

function mergeOverwrite(list, id, type, allowAdd, denyAdd) {
  let ow = list.find((o) => o.id === id);
  if (!ow) {
    ow = { id, type, allow: "0", deny: "0" };
    list.push(ow);
  }
  const allow = (BigInt(ow.allow ?? "0") | allowAdd) & ~denyAdd;
  const deny = (BigInt(ow.deny ?? "0") | denyAdd) & ~allowAdd;
  ow.allow = allow.toString();
  ow.deny = deny.toString();
}

export async function opCreateChannel(ctx, spec, reason) {
  const r = result();
  const type = TYPE_IN[spec.type];
  if (type === undefined) {
    r.errors.push(`Unbekannter Typ „${spec.type}“`);
    return r;
  }
  let parent = null;
  if (spec.category_id) {
    if (type === T.CATEGORY) {
      r.errors.push("Eine Kategorie kann nicht in einer Kategorie liegen");
      return r;
    }
    parent = ctx.chMap.get(String(spec.category_id));
    if (!parent || parent.type !== T.CATEGORY) {
      r.errors.push(`${spec.category_id} ist keine Kategorie auf diesem Server`);
      return r;
    }
  }
  const overwrites = parent ? structuredClone(parent.permission_overwrites ?? []) : [];
  const voice = type === T.VOICE || type === T.STAGE;
  const roles = spec.visible_for_role_ids ?? [];
  const makePrivate = Boolean(spec.private || roles.length);
  if (makePrivate) {
    mergeOverwrite(overwrites, ctx.guildId, 0, 0n, PERMS.VIEW_CHANNEL);
    for (const rid of roles) {
      if (!ctx.roleMap.has(rid)) {
        r.errors.push(`Rolle ${rid} gibt es auf diesem Server nicht`);
        return r;
      }
      mergeOverwrite(overwrites, rid, 0, PERMS.VIEW_CHANNEL | (voice ? PERMS.CONNECT : 0n), 0n);
    }
    if (!ctx.admin) {
      const allow = PERMS.VIEW_CHANNEL | PERMS.MANAGE_CHANNELS | PERMS.MANAGE_ROLES | PERMS.SEND_MESSAGES | PERMS.READ_MESSAGE_HISTORY | PERMS.CONNECT;
      mergeOverwrite(overwrites, ctx.me.id, 1, allow, 0n);
    }
  }
  if (spec.read_only) {
    const deny = PERMS.SEND_MESSAGES | PERMS.CREATE_PUBLIC_THREADS | PERMS.CREATE_PRIVATE_THREADS | PERMS.SEND_MESSAGES_IN_THREADS;
    mergeOverwrite(overwrites, ctx.guildId, 0, 0n, deny);
  }
  const body = { name: spec.name.trim(), type, permission_overwrites: overwrites };
  if (parent) body.parent_id = parent.id;
  if (spec.topic && TEXT_LIKE.has(type)) body.topic = spec.topic;
  let created;
  try {
    created = await api(`/guilds/${ctx.guildId}/channels`, { method: "POST", body, reason });
  } catch (e) {
    r.errors.push(`Anlegen fehlgeschlagen: ${errText(e)}`);
    return r;
  }
  ctx.channels.push(created);
  ctx.chMap.set(created.id, created);
  const what = type === T.CATEGORY ? "Kategorie" : "Channel";
  const flags = [makePrivate ? "privat" : "", spec.read_only ? "nur lesen" : ""].filter(Boolean).join(", ");
  r.ok.push(`${what} „${created.name}“ angelegt${parent ? ` in „${parent.name}“` : ""}${flags ? ` (${flags})` : ""} – ID ${created.id}`);
  r.data = { channel_id: created.id };
  r.undo = { kind: "channel_created", channel_id: created.id, name: created.name };
  if (spec.position !== undefined && spec.position !== null) {
    const mv = await opMoveChannels(ctx, [{ channel_id: created.id, position: spec.position }], false, reason);
    r.ok.push(...mv.ok.filter((l) => !l.includes("nichts geändert")));
    r.errors.push(...mv.errors);
  }
  return r;
}

const SNAPSHOT_KEYS = [
  "name",
  "type",
  "topic",
  "parent_id",
  "position",
  "permission_overwrites",
  "nsfw",
  "rate_limit_per_user",
  "bitrate",
  "user_limit",
  "rtc_region",
  "video_quality_mode",
  "default_auto_archive_duration",
  "default_thread_rate_limit_per_user",
  "available_tags",
  "default_reaction_emoji",
  "default_sort_order",
  "default_forum_layout",
];

export async function opDeleteChannel(ctx, channelId, confirmName, reason, requireEmpty = false) {
  const r = result();
  const ch = ctx.chMap.get(String(channelId));
  if (!ch) {
    r.errors.push(`${channelId}: Channel gibt es auf diesem Server nicht`);
    return r;
  }
  const log = await findLogChannel(ctx);
  if (log?.id === ch.id) {
    r.errors.push("Der Protokoll-Channel wird zum Rückgängigmachen gebraucht und wird nicht gelöscht");
    return r;
  }
  if (confirmName !== null && confirmName !== ch.name) {
    r.errors.push(`Sicherheitsabfrage: confirm_name muss genau „${ch.name}“ lauten – nichts gelöscht`);
    return r;
  }
  if (requireEmpty && MESSAGE_CHANNELS.has(ch.type)) {
    const msgs = await api(`/channels/${ch.id}/messages`, { query: { limit: 1 } }).catch(() => []);
    if (msgs.length) {
      r.errors.push(`${chLabel(ch)} enthält inzwischen Nachrichten – nicht gelöscht (bei Bedarf delete_channel benutzen)`);
      return r;
    }
  }
  const snapshot = {};
  for (const k of SNAPSHOT_KEYS) if (ch[k] !== undefined && ch[k] !== null) snapshot[k] = ch[k];
  const children = ch.type === T.CATEGORY ? ctx.channels.filter((c) => c.parent_id === ch.id).map((c) => c.id) : [];
  try {
    await api(`/channels/${ch.id}`, { method: "DELETE", reason });
  } catch (e) {
    r.errors.push(`${chLabel(ch)}: ${errText(e)}`);
    return r;
  }
  ctx.chMap.delete(ch.id);
  ctx.channels.splice(ctx.channels.indexOf(ch), 1);
  for (const id of children) {
    const child = ctx.chMap.get(id);
    if (child) child.parent_id = null;
  }
  const childInfo = children.length ? ` – ${children.length} Channel(s) daraus stehen jetzt ohne Kategorie` : "";
  r.ok.push(`${chLabel(ch)} gelöscht${childInfo}`);
  r.undo = { kind: "channel_deleted", snapshot, children };
  return r;
}

export async function opRecreateChannel(ctx, snapshot, children, reason) {
  const r = result();
  const body = {};
  for (const k of SNAPSHOT_KEYS) {
    if (k === "position" || snapshot[k] === undefined) continue;
    body[k] = snapshot[k];
  }
  if (body.parent_id && !ctx.chMap.has(body.parent_id)) delete body.parent_id;
  if (Array.isArray(body.permission_overwrites)) {
    body.permission_overwrites = body.permission_overwrites.filter((o) => Number(o.type) === 1 || ctx.roleMap.has(o.id));
  }
  if (Array.isArray(body.available_tags)) {
    body.available_tags = body.available_tags.map(({ id: _id, ...tag }) => tag);
  }
  let created;
  try {
    created = await api(`/guilds/${ctx.guildId}/channels`, { method: "POST", body, reason });
  } catch (e) {
    r.errors.push(`Wiederherstellen fehlgeschlagen: ${errText(e)}`);
    return r;
  }
  ctx.channels.push(created);
  ctx.chMap.set(created.id, created);
  const reparent = children.filter((id) => ctx.chMap.has(id) && !ctx.chMap.get(id).parent_id);
  try {
    const payload = [{ id: created.id, position: snapshot.position ?? 0 }];
    for (const id of reparent) payload.push({ id, parent_id: created.id, position: ctx.chMap.get(id).position ?? 0 });
    await api(`/guilds/${ctx.guildId}/channels`, { method: "PATCH", body: payload, reason });
    for (const id of reparent) ctx.chMap.get(id).parent_id = created.id;
    created.position = snapshot.position ?? 0;
  } catch (e) {
    r.errors.push(`Position/Unterkanäle konnten nicht wiederhergestellt werden: ${errText(e)}`);
  }
  const back = reparent.length ? `, ${reparent.length} Channel(s) wieder hineingeschoben` : "";
  r.ok.push(`${chLabel(created)} wiederhergestellt (neue ID ${created.id}${back}) – frühere Nachrichten lassen sich nicht zurückholen`);
  r.undo = { kind: "channel_created", channel_id: created.id, name: created.name };
  return r;
}

// --------------------------------------------------------------------------- Rechte

export async function opSetPermission(ctx, channelId, targetId, targetType, change, reason, expectAfter, force = false) {
  const r = result();
  const ch = ctx.chMap.get(String(channelId));
  if (!ch) {
    r.errors.push(`${channelId}: Channel gibt es auf diesem Server nicht`);
    return r;
  }
  if (targetType === "role" && !ctx.roleMap.has(targetId)) {
    r.errors.push(`Rolle ${targetId} gibt es nicht (für @everyone die Server-ID ${ctx.guildId} nehmen)`);
    return r;
  }
  const existing = (ch.permission_overwrites ?? []).find((o) => o.id === targetId);
  const before = existing ? { allow: String(existing.allow ?? "0"), deny: String(existing.deny ?? "0") } : null;
  if (expectAfter !== undefined && !force && JSON.stringify(before) !== JSON.stringify(expectAfter)) {
    r.errors.push(`${chLabel(ch)}: Rechte wurden inzwischen erneut geändert – übersprungen (mit force trotzdem)`);
    return r;
  }
  let after;
  if (change.exact !== undefined) {
    after = change.exact;
  } else if (change.remove) {
    after = null;
  } else {
    const add = bitsFrom(change.allow);
    const del = bitsFrom(change.deny);
    const neutral = bitsFrom(change.neutral);
    const allow = ((BigInt(before?.allow ?? "0") | add) & ~del) & ~neutral;
    const deny = ((BigInt(before?.deny ?? "0") | del) & ~add) & ~neutral;
    after = allow === 0n && deny === 0n ? null : { allow: allow.toString(), deny: deny.toString() };
  }
  const who = targetType === "member" ? `Mitglied ${targetId}` : roleLabel(ctx, targetId);
  if (JSON.stringify(before) === JSON.stringify(after)) {
    r.ok.push(`${chLabel(ch)} / ${who}: ist schon so – nichts geändert`);
    return r;
  }
  try {
    if (after === null) {
      await api(`/channels/${ch.id}/permissions/${targetId}`, { method: "DELETE", reason });
    } else {
      await api(`/channels/${ch.id}/permissions/${targetId}`, {
        method: "PUT",
        body: { allow: after.allow, deny: after.deny, type: targetType === "member" ? 1 : 0 },
        reason,
      });
    }
  } catch (e) {
    r.errors.push(`${chLabel(ch)} / ${who}: ${errText(e)}`);
    return r;
  }
  const list = (ch.permission_overwrites ?? []).filter((o) => o.id !== targetId);
  if (after) list.push({ id: targetId, type: targetType === "member" ? 1 : 0, ...after });
  ch.permission_overwrites = list;
  const desc = after
    ? [
        namesFrom(BigInt(after.allow)).length ? `erlaubt: ${namesFrom(BigInt(after.allow)).join(", ")}` : "",
        namesFrom(BigInt(after.deny)).length ? `verboten: ${namesFrom(BigInt(after.deny)).join(", ")}` : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "eigene Regel entfernt (gilt wieder die allgemeine Einstellung)";
  r.ok.push(`${chLabel(ch)} / ${who}: ${desc}`);
  r.undo = { kind: "permission", channel_id: ch.id, target_id: targetId, target_type: targetType, before, after };
  return r;
}

export async function opReplaceOverwrites(ctx, channelId, overwrites, reason, label) {
  const r = result();
  const ch = ctx.chMap.get(String(channelId));
  if (!ch) {
    r.errors.push(`${channelId}: Channel gibt es auf diesem Server nicht`);
    return r;
  }
  const before = ch.permission_overwrites ?? [];
  const clean = overwrites
    .filter((o) => Number(o.type) === 1 || ctx.roleMap.has(o.id))
    .map((o) => ({ id: o.id, type: Number(o.type), allow: String(o.allow ?? "0"), deny: String(o.deny ?? "0") }));
  try {
    await api(`/channels/${ch.id}`, { method: "PATCH", body: { permission_overwrites: clean }, reason });
  } catch (e) {
    r.errors.push(`${chLabel(ch)}: ${errText(e)}`);
    return r;
  }
  ch.permission_overwrites = clean;
  r.ok.push(`${chLabel(ch)}: ${label}`);
  r.undo = { kind: "overwrites", channel_id: ch.id, before, after: clean };
  return r;
}

// --------------------------------------------------------------------------- Server & Rollen

export async function opUpdateServer(ctx, change, reason, expect, force = false) {
  const r = result();
  const g = ctx.guild;
  if (expect && !force) {
    const moved = Object.entries(expect).some(([k, v]) => (g[k] ?? null) !== (v ?? null));
    if (moved) {
      r.errors.push("Server-Einstellungen wurden inzwischen erneut geändert – übersprungen (mit force trotzdem)");
      return r;
    }
  }
  const patch = {};
  const before = {};
  if (change.name !== undefined && change.name !== g.name) {
    if (change.name.trim().length < 2 || change.name.length > 100) {
      r.errors.push("Der Servername muss 2–100 Zeichen lang sein");
      return r;
    }
    patch.name = change.name.trim();
    before.name = g.name;
  }
  if (change.description !== undefined && (change.description || null) !== (g.description || null)) {
    patch.description = change.description || null;
    before.description = g.description ?? null;
  }
  if (!Object.keys(patch).length) {
    r.ok.push("Server: ist schon so – nichts geändert");
    return r;
  }
  try {
    const updated = await api(`/guilds/${ctx.guildId}`, { method: "PATCH", body: patch, reason });
    Object.assign(g, { name: updated.name, description: updated.description });
  } catch (e) {
    r.errors.push(`Server: ${errText(e)}`);
    return r;
  }
  const after = {};
  for (const k of Object.keys(before)) after[k] = g[k] ?? null;
  if ("name" in before) r.ok.push(`Servername: ${before.name} → ${g.name}`);
  if ("description" in before) r.ok.push("Serverbeschreibung geändert");
  r.undo = { kind: "server", before, after };
  return r;
}

function roleField(role, key) {
  if (key === "name") return role.name;
  if (key === "color") return hexColor(role.color);
  if (key === "hoist") return Boolean(role.hoist);
  if (key === "mentionable") return Boolean(role.mentionable);
  return undefined;
}

function colorInt(value) {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") return value;
  return parseInt(value.replace("#", ""), 16) || 0;
}

export async function opUpdateRoles(ctx, changes, reason, force = false) {
  const r = result();
  const items = [];
  for (const c of changes) {
    const role = ctx.roleMap.get(String(c.role_id));
    const state = roleState(ctx, role);
    const label = role ? `Rolle „${role.name}“` : `Rolle ${c.role_id}`;
    if (!state.ok) {
      r.errors.push(`${label}: ${state.why}`);
      continue;
    }
    if (c.expect && !force && Object.entries(c.expect).some(([k, v]) => roleField(role, k) !== v)) {
      r.errors.push(`${label}: wurde inzwischen erneut geändert – übersprungen (mit force trotzdem)`);
      continue;
    }
    const patch = {};
    const before = {};
    if (c.name !== undefined && c.name !== role.name) {
      if (!c.name.trim() || c.name.length > 100) {
        r.errors.push(`${label}: Der Name muss 1–100 Zeichen lang sein`);
        continue;
      }
      patch.name = c.name.trim();
      before.name = role.name;
    }
    if (c.color !== undefined && colorInt(c.color) !== (role.color ?? 0)) {
      patch.color = colorInt(c.color);
      before.color = hexColor(role.color);
    }
    if (c.hoist !== undefined && c.hoist !== Boolean(role.hoist)) {
      patch.hoist = c.hoist;
      before.hoist = Boolean(role.hoist);
    }
    if (c.mentionable !== undefined && c.mentionable !== Boolean(role.mentionable)) {
      patch.mentionable = c.mentionable;
      before.mentionable = Boolean(role.mentionable);
    }
    if (!Object.keys(patch).length) {
      r.ok.push(`${label}: ist schon so – nichts geändert`);
      continue;
    }
    try {
      const updated = await api(`/guilds/${ctx.guildId}/roles/${role.id}`, { method: "PATCH", body: patch, reason });
      const oldName = role.name;
      Object.assign(role, updated);
      const after = {};
      for (const k of Object.keys(before)) after[k] = roleField(role, k);
      items.push({ role_id: role.id, before, after });
      const parts = [];
      if ("color" in before) parts.push(`Farbe ${after.color ?? "keine"}`);
      if ("hoist" in before) parts.push(after.hoist ? "wird separat angezeigt" : "nicht mehr separat");
      if ("mentionable" in before) parts.push(after.mentionable ? "erwähnbar" : "nicht erwähnbar");
      r.ok.push(
        "name" in before
          ? `Rolle ${oldName} → ${role.name}${parts.length ? ` · ${parts.join(" · ")}` : ""}`
          : `Rolle „${role.name}“: ${parts.join(" · ")}`,
      );
    } catch (e) {
      r.errors.push(`${label}: ${errText(e)}`);
    }
  }
  if (items.length) r.undo = { kind: "roles", items };
  return r;
}

export async function opCreateRole(ctx, spec, reason) {
  const r = result();
  try {
    const role = await api(`/guilds/${ctx.guildId}/roles`, {
      method: "POST",
      reason,
      body: {
        name: spec.name.trim(),
        color: colorInt(spec.color),
        hoist: Boolean(spec.hoist),
        mentionable: Boolean(spec.mentionable),
        permissions: "0",
      },
    });
    ctx.roles.push(role);
    ctx.roleMap.set(role.id, role);
    r.ok.push(`Rolle „${role.name}“ angelegt (ohne Sonderrechte) – ID ${role.id}`);
    r.data = { role_id: role.id };
    r.undo = { kind: "role_created", role_id: role.id, name: role.name };
  } catch (e) {
    r.errors.push(`Rolle anlegen fehlgeschlagen: ${errText(e)}`);
  }
  return r;
}

// Rollen, die die Website selbst benutzt (Regeln-Buttons und Pings). Die löscht der Connector nicht.
const SITE_ROLES = new Map([
  [ROLE.buerger, "Regeln akzeptieren"],
  [ROLE.auction, "Auktions-Pings"],
  [ROLE.shop, "Fahrzeughandel-Pings"],
]);

// Alle Channel-Regeln, die eine Rolle hat (für Löschen/Wiederherstellen).
function roleOverwrites(ctx, roleId) {
  const out = [];
  for (const ch of ctx.channels) {
    const o = (ch.permission_overwrites ?? []).find((x) => x.id === roleId && Number(x.type) === 0);
    if (o) out.push({ channel_id: ch.id, allow: String(o.allow ?? "0"), deny: String(o.deny ?? "0") });
  }
  return out;
}

export async function opDeleteRole(ctx, roleId, reason) {
  const r = result();
  const role = ctx.roleMap.get(String(roleId));
  const state = roleState(ctx, role);
  if (!state.ok) {
    r.errors.push(`Rolle ${role?.name ?? roleId}: ${state.why}`);
    return r;
  }
  if (SITE_ROLES.has(role.id)) {
    r.errors.push(`Rolle „${role.name}“ wird von der Website gebraucht (${SITE_ROLES.get(role.id)}) – nicht gelöscht`);
    return r;
  }
  const snapshot = {
    name: role.name,
    color: role.color ?? 0,
    hoist: Boolean(role.hoist),
    mentionable: Boolean(role.mentionable),
    permissions: String(role.permissions ?? "0"),
    position: role.position,
    overwrites: roleOverwrites(ctx, role.id),
  };
  try {
    await api(`/guilds/${ctx.guildId}/roles/${role.id}`, { method: "DELETE", reason });
  } catch (e) {
    r.errors.push(`Rolle „${role.name}“: ${errText(e)}`);
    return r;
  }
  ctx.roleMap.delete(role.id);
  ctx.roles = ctx.roles.filter((x) => x.id !== role.id);
  for (const ch of ctx.channels) {
    if (ch.permission_overwrites) ch.permission_overwrites = ch.permission_overwrites.filter((o) => o.id !== role.id);
  }
  const n = snapshot.overwrites.length;
  r.ok.push(`Rolle „${role.name}“ gelöscht${n ? ` (hatte in ${n} Channel${n === 1 ? "" : "s"} eigene Regeln)` : ""}`);
  r.undo = { kind: "role_deleted", snapshot };
  return r;
}

export async function opRecreateRole(ctx, snapshot, reason) {
  const r = result();
  try {
    const role = await api(`/guilds/${ctx.guildId}/roles`, {
      method: "POST",
      reason,
      body: {
        name: snapshot.name,
        color: snapshot.color ?? 0,
        hoist: Boolean(snapshot.hoist),
        mentionable: Boolean(snapshot.mentionable),
        permissions: snapshot.permissions ?? "0",
      },
    });
    ctx.roleMap.set(role.id, role);
    ctx.roles.push(role);
    if (snapshot.position && snapshot.position < ctx.topPos) {
      await api(`/guilds/${ctx.guildId}/roles`, { method: "PATCH", body: [{ id: role.id, position: snapshot.position }], reason }).catch(
        () => undefined,
      );
    }
    // Channel-Regeln der alten Rolle wieder auf die neue legen.
    let restored = 0;
    for (const o of snapshot.overwrites ?? []) {
      const ch = ctx.chMap.get(o.channel_id);
      if (!ch) continue;
      try {
        await api(`/channels/${ch.id}/permissions/${role.id}`, { method: "PUT", body: { allow: o.allow, deny: o.deny, type: 0 }, reason });
        ch.permission_overwrites = [...(ch.permission_overwrites ?? []), { id: role.id, type: 0, allow: o.allow, deny: o.deny }];
        restored++;
      } catch (e) {
        r.errors.push(`${chLabel(ch)}: Regel nicht wiederhergestellt – ${errText(e)}`);
      }
    }
    r.ok.push(
      `Rolle „${role.name}“ wiederhergestellt (neue ID ${role.id})${restored ? `, Channel-Regeln in ${restored} Channel${restored === 1 ? "" : "s"}` : ""} – Mitglieder müssen neu zugewiesen werden`,
    );
    r.undo = { kind: "role_created", role_id: role.id, name: role.name };
  } catch (e) {
    r.errors.push(`Rolle wiederherstellen fehlgeschlagen: ${errText(e)}`);
  }
  return r;
}

// Rollen umsortieren: order = Rollen-IDs von oben nach unten. Die genannten Rollen landen
// genau in dieser Reihenfolge direkt untereinander, an der Stelle der höchsten von ihnen.
// Alle anderen behalten ihre Reihenfolge. Rollen über der Bot-Rolle werden nicht angefasst.
export async function opMoveRoles(ctx, order, reason) {
  const r = result();
  const ids = order.map(String);
  if (new Set(ids).size !== ids.length) {
    r.errors.push("Eine Rolle steht doppelt in der Liste");
    return r;
  }
  for (const id of ids) {
    const role = ctx.roleMap.get(id);
    const state = roleState(ctx, role);
    if (!state.ok) r.errors.push(`${role ? `Rolle „${role.name}“` : `Rolle ${id}`}: ${state.why}`);
  }
  if (r.errors.length) return r;

  const below = ctx.roles
    .filter((x) => x.id !== ctx.guildId && x.position < ctx.topPos)
    .sort((a, b) => b.position - a.position || cmpId(a.id, b.id));
  const listed = ids.map((id) => ctx.roleMap.get(id));
  const rest = below.filter((x) => !ids.includes(x.id));
  const firstIdx = Math.min(...listed.map((x) => below.indexOf(x)));
  const restAbove = below.slice(0, firstIdx).filter((x) => !ids.includes(x.id)).length;
  const next = [...rest.slice(0, restAbove), ...listed, ...rest.slice(restAbove)];

  const before = below.map((x) => ({ id: x.id, position: x.position }));
  const after = next.map((x, i) => ({ id: x.id, position: next.length - i }));
  if (after.every((a) => ctx.roleMap.get(a.id).position === a.position)) {
    r.ok.push("Reihenfolge stimmt schon – nichts geändert");
    return r;
  }
  try {
    const updated = await api(`/guilds/${ctx.guildId}/roles`, { method: "PATCH", body: after, reason });
    const fresh = new Map((Array.isArray(updated) ? updated : after).map((u) => [u.id, u.position]));
    for (const role of ctx.roles) if (fresh.has(role.id)) role.position = fresh.get(role.id);
  } catch (e) {
    r.errors.push(`Rollen-Reihenfolge: ${errText(e)}`);
    return r;
  }
  ctx.roles.sort((a, b) => b.position - a.position || cmpId(a.id, b.id));
  r.ok.push(`Rollen von oben nach unten: ${next.map((x) => x.name).join(", ")}`);
  r.undo = {
    kind: "role_positions",
    before,
    after: ctx.roles.filter((x) => x.id !== ctx.guildId && x.position < ctx.topPos).map((x) => ({ id: x.id, position: x.position })),
  };
  return r;
}

export async function opRestoreRolePositions(ctx, before, reason, expectAfter, force = false) {
  const r = result();
  if (expectAfter && !force && expectAfter.some((a) => ctx.roleMap.has(a.id) && ctx.roleMap.get(a.id).position !== a.position)) {
    r.errors.push("Die Rollen-Reihenfolge wurde inzwischen erneut geändert – übersprungen (mit force trotzdem)");
    return r;
  }
  const items = (before ?? []).filter((b) => roleState(ctx, ctx.roleMap.get(b.id)).ok);
  if (!items.length) {
    r.errors.push("Keine der Rollen gibt es noch");
    return r;
  }
  const current = ctx.roles.filter((x) => x.id !== ctx.guildId && x.position < ctx.topPos).map((x) => ({ id: x.id, position: x.position }));
  try {
    const updated = await api(`/guilds/${ctx.guildId}/roles`, { method: "PATCH", body: items, reason });
    const fresh = new Map((Array.isArray(updated) ? updated : items).map((u) => [u.id, u.position]));
    for (const role of ctx.roles) if (fresh.has(role.id)) role.position = fresh.get(role.id);
  } catch (e) {
    r.errors.push(`Rollen-Reihenfolge: ${errText(e)}`);
    return r;
  }
  ctx.roles.sort((a, b) => b.position - a.position || cmpId(a.id, b.id));
  r.ok.push("Rollen-Reihenfolge wiederhergestellt");
  r.undo = {
    kind: "role_positions",
    before: current,
    after: ctx.roles.filter((x) => x.id !== ctx.guildId && x.position < ctx.topPos).map((x) => ({ id: x.id, position: x.position })),
  };
  return r;
}

// Gibt einer Rolle dieselben Channel-Regeln wie einer anderen (in allen Channels und
// Kategorien, in denen die Quell-Rolle eine eigene Regel hat; mit channelIds nur dort).
export async function opCopyRolePermissions(ctx, fromId, toId, channelIds, reason) {
  const r = result();
  const from = ctx.roleMap.get(String(fromId));
  const to = ctx.roleMap.get(String(toId));
  if (!from) r.errors.push(`Rolle ${fromId} gibt es nicht`);
  if (!to) r.errors.push(`Rolle ${toId} gibt es nicht`);
  if (from && to && from.id === to.id) r.errors.push("Quelle und Ziel sind dieselbe Rolle");
  if (to && to.id === ctx.guildId) r.errors.push("Auf @everyone wird nichts kopiert");
  const only = channelIds?.length ? new Set(channelIds.map(String)) : null;
  if (only) for (const id of only) if (!ctx.chMap.has(id)) r.errors.push(`${id}: Channel gibt es auf diesem Server nicht`);
  if (r.errors.length) return r;

  // Kategorien zuerst, dann die Channels darin – wie in Discord.
  const chans = [...ctx.channels]
    .filter((c) => !only || only.has(c.id))
    .sort((a, b) => (a.type === T.CATEGORY ? 0 : 1) - (b.type === T.CATEGORY ? 0 : 1) || (a.position ?? 0) - (b.position ?? 0));
  const items = [];
  for (const ch of chans) {
    const src = (ch.permission_overwrites ?? []).find((o) => o.id === from.id && Number(o.type) === 0);
    if (!src) {
      if (only) r.errors.push(`${chLabel(ch)}: Rolle „${from.name}“ hat dort keine eigene Regel – nichts kopiert`);
      continue;
    }
    const res = await opSetPermission(ctx, ch.id, to.id, "role", { exact: { allow: String(src.allow ?? "0"), deny: String(src.deny ?? "0") } }, reason);
    r.ok.push(...res.ok);
    r.errors.push(...res.errors);
    if (res.undo) items.push({ channel_id: ch.id, target_id: to.id, target_type: "role", before: res.undo.before, after: res.undo.after });
  }
  if (!items.length && !r.errors.length && !r.ok.length) r.ok.push(`Rolle „${from.name}“ hat keine eigenen Channel-Regeln – nichts zu kopieren`);
  if (items.length) r.undo = { kind: "permissions", items };
  return r;
}

// Rückgängig für mehrere Channel-Regeln auf einmal.
export async function opUndoPermissions(ctx, items, reason, force = false) {
  const r = result();
  const back = [];
  for (const i of items ?? []) {
    const res = await opSetPermission(ctx, i.channel_id, i.target_id, i.target_type ?? "role", { exact: i.before }, reason, i.after, force);
    r.ok.push(...res.ok);
    r.errors.push(...res.errors);
    if (res.undo) back.push({ channel_id: i.channel_id, target_id: i.target_id, target_type: i.target_type ?? "role", before: res.undo.before, after: res.undo.after });
  }
  if (back.length) r.undo = { kind: "permissions", items: back };
  return r;
}

export async function opMemberRoles(ctx, userId, add, remove, reason) {
  const r = result();
  let member;
  try {
    member = await api(`/guilds/${ctx.guildId}/members/${userId}`);
  } catch (e) {
    r.errors.push(`Mitglied ${userId}: ${errText(e)}`);
    return r;
  }
  const name = member.nick || member.user?.global_name || member.user?.username || userId;
  const added = [];
  const removed = [];
  const work = [...add.map((id) => [id, true]), ...remove.map((id) => [id, false])];
  for (const [rid, isAdd] of work) {
    const role = ctx.roleMap.get(String(rid));
    const state = roleState(ctx, role);
    if (!state.ok) {
      r.errors.push(`Rolle ${role?.name ?? rid}: ${state.why}`);
      continue;
    }
    const hasRole = (member.roles ?? []).includes(role.id);
    if (hasRole === isAdd) {
      r.ok.push(`${name} ${isAdd ? "hat" : "hat nicht"} die Rolle „${role.name}“ schon – nichts geändert`);
      continue;
    }
    try {
      await api(`/guilds/${ctx.guildId}/members/${userId}/roles/${role.id}`, { method: isAdd ? "PUT" : "DELETE", reason });
      (isAdd ? added : removed).push(role.id);
      member.roles = isAdd ? [...(member.roles ?? []), role.id] : (member.roles ?? []).filter((x) => x !== role.id);
      r.ok.push(`${name}: Rolle „${role.name}“ ${isAdd ? "vergeben" : "entzogen"}`);
    } catch (e) {
      r.errors.push(`${name} / „${role.name}“: ${errText(e)}`);
    }
  }
  if (added.length || removed.length) r.undo = { kind: "member_roles", user_id: userId, user_name: name, added, removed };
  return r;
}

// --------------------------------------------------------------------------- Threads

export async function opRenameThreads(ctx, changes, reason, force = false) {
  const r = result();
  const items = [];
  for (const c of changes) {
    let th;
    try {
      th = await api(`/channels/${c.thread_id}`);
    } catch (e) {
      r.errors.push(`Thread ${c.thread_id}: ${errText(e)}`);
      continue;
    }
    if (th.guild_id !== ctx.guildId || !THREAD_TYPES.has(th.type)) {
      r.errors.push(`${c.thread_id}: ist kein Thread auf diesem Server`);
      continue;
    }
    if (c.expect !== undefined && !force && th.name !== c.expect) {
      r.errors.push(`Thread „${th.name}“: wurde inzwischen erneut umbenannt – übersprungen`);
      continue;
    }
    const name = c.name.trim();
    if (!name || name.length > 100) {
      r.errors.push(`Thread „${th.name}“: Der Name muss 1–100 Zeichen lang sein`);
      continue;
    }
    if (th.name === name) {
      r.ok.push(`Thread „${th.name}“: heißt schon so`);
      continue;
    }
    const archived = Boolean(th.thread_metadata?.archived);
    const locked = Boolean(th.thread_metadata?.locked);
    try {
      if (archived) {
        await api(`/channels/${th.id}`, { method: "PATCH", body: { name, archived: false }, reason });
        await api(`/channels/${th.id}`, { method: "PATCH", body: { archived: true, locked }, reason });
      } else {
        await api(`/channels/${th.id}`, { method: "PATCH", body: { name }, reason });
      }
      items.push({ thread_id: th.id, before: { name: th.name }, after: { name } });
      r.ok.push(`Thread ${th.name} → ${name}${archived ? " (bleibt archiviert)" : ""}`);
    } catch (e) {
      r.errors.push(`Thread „${th.name}“: ${errText(e)}`);
    }
  }
  if (items.length) r.undo = { kind: "threads", items };
  return r;
}

// --------------------------------------------------------------------------- Nachrichten

async function messageTarget(ctx, channelId) {
  const ch = await resolveChannel(ctx, channelId);
  if (THREAD_TYPES.has(ch.type)) {
    const parent = ctx.chMap.get(ch.parent_id) ?? (await resolveChannel(ctx, ch.parent_id));
    return { ch, parent };
  }
  return { ch, parent: null };
}

export function avatarUrl(user) {
  if (!user?.id) return undefined;
  if (user.avatar) return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`;
  try {
    return `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(user.id) >> 22n) % 6n)}.png`;
  } catch {
    return undefined;
  }
}

function cleanUsername(name) {
  const cleaned = (name || getConfig().postName).replace(/discord|clyde/gi, "").trim();
  return (cleaned || "NOX").slice(0, 80);
}

async function postWebhook(ctx, channel) {
  const hooks = await channelHooks(ctx, channel.id);
  let hook = hooks.find((h) => h.token && Number(h.type) === 1 && h.user?.id === ctx.me.id);
  if (!hook) {
    hook = await api(`/channels/${channel.id}/webhooks`, {
      method: "POST",
      body: { name: cleanUsername(getConfig().postName) },
      reason: "Claude-Connector: Webhook für Nachrichten",
    });
    hooks.push(hook);
  }
  return hook;
}

const WEBHOOK_TYPES = new Set([T.TEXT, T.NEWS, T.FORUM, T.MEDIA]);

async function sendMessage(ctx, target, payload, files, opts) {
  const { ch, parent } = target;
  if (ch.type === T.FORUM || ch.type === T.MEDIA) {
    if (!opts.forumTitle) throw new DiscordError(400, "Für einen Forum-Channel braucht der Beitrag einen Titel (forum_post_title)");
    const name = opts.forumTitle.slice(0, 100);
    let thread;
    if (files.length) {
      const form = new FormData();
      form.append(
        "payload_json",
        JSON.stringify({ name, message: { ...payload, attachments: files.map((f, i) => ({ id: i, filename: f.name })) } }),
      );
      files.forEach((f, i) => form.append(`files[${i}]`, new Blob([f.data], { type: f.type }), f.name));
      thread = await api(`/channels/${ch.id}/threads`, { method: "POST", form });
    } else {
      thread = await api(`/channels/${ch.id}/threads`, { method: "POST", body: { name, message: payload } });
    }
    return { message: { id: thread.message?.id ?? thread.id }, via: "bot", channel_id: thread.id, thread_created: true };
  }
  const hookChannel = parent ?? ch;
  if (opts.asBot || !WEBHOOK_TYPES.has(hookChannel.type)) {
    const path = `/channels/${ch.id}/messages`;
    const message = files.length
      ? await api(path, { method: "POST", form: buildForm(payload, files) })
      : await api(path, { method: "POST", body: payload });
    return { message, via: "bot", channel_id: ch.id };
  }
  const hook = await postWebhook(ctx, hookChannel);
  const body = { ...payload, username: cleanUsername(opts.username) };
  const avatar = opts.avatarUrl || getConfig().postAvatar;
  if (avatar) body.avatar_url = avatar;
  const path = `/webhooks/${hook.id}/${hook.token}`;
  const query = { wait: true, thread_id: parent ? ch.id : undefined };
  const message = files.length
    ? await api(path, { method: "POST", query, form: buildForm(body, files), auth: false })
    : await api(path, { method: "POST", query, body, auth: false });
  return { message, via: "webhook", webhook_id: hook.id, channel_id: ch.id };
}

async function pinMessage(ctx, channelId, messageId, pin, reason) {
  const method = pin ? "PUT" : "DELETE";
  try {
    await api(`/channels/${channelId}/messages/pins/${messageId}`, { method, reason });
  } catch (e) {
    if (!(e instanceof DiscordError) || (e.status !== 404 && e.status !== 405) || e.code === 10008) throw e;
    await api(`/channels/${channelId}/pins/${messageId}`, { method, reason });
  }
  if (pin) {
    const recent = await api(`/channels/${channelId}/messages`, { query: { limit: 5 } }).catch(() => []);
    const notice = recent.find(
      (m) => m.type === 6 && m.author?.id === ctx.me.id && (!m.message_reference || m.message_reference.message_id === messageId),
    );
    if (notice) await api(`/channels/${channelId}/messages/${notice.id}`, { method: "DELETE" }).catch(() => undefined);
  }
}

export async function opPostMessage(ctx, spec, reason) {
  const r = result();
  const target = await messageTarget(ctx, spec.channel_id);
  if (target.ch.type === T.CATEGORY) {
    r.errors.push("In eine Kategorie kann man keine Nachrichten posten – bitte einen Channel wählen");
    return r;
  }
  let files = [...(spec.files ?? [])];
  for (const a of spec.attachments ?? []) {
    try {
      const f = await download(a.url, a.filename);
      files.push({ ...f, attachmentId: parseCdnAttachment(a.url)?.attachmentId });
    } catch (e) {
      r.errors.push(`Datei ${a.url.slice(0, 80)}: ${errText(e)}`);
    }
  }
  const total = files.reduce((sum, f) => sum + f.data.byteLength, 0);
  if (total > MAX_TOTAL_BYTES) {
    r.errors.push("Die Dateien sind zusammen zu groß (max. ca. 9 MB)");
    return r;
  }
  if (files.length > 10) {
    r.errors.push("Höchstens 10 Dateien pro Nachricht");
    return r;
  }
  files = uniqueNames(files);
  const byAttachment = new Map(files.filter((f) => f.attachmentId).map((f) => [f.attachmentId, f.name]));
  const bySource = new Map(files.filter((f) => f.source).map((f) => [urlPath(f.source), f.name]));
  const embeds = (spec.embeds ?? []).map((e) =>
    mapMedia(toDiscordEmbed(e), (url) => {
      const parsed = parseCdnAttachment(url);
      if (parsed && byAttachment.has(parsed.attachmentId)) return `attachment://${byAttachment.get(parsed.attachmentId)}`;
      const name = bySource.get(urlPath(url));
      return name ? `attachment://${name}` : url;
    }),
  );
  for (const e of embeds) {
    for (const url of mediaUrls(e)) {
      if (url.startsWith("attachment://") && !files.some((f) => f.name === url.slice(13))) {
        r.errors.push(`Das Embed verweist auf ${url}, die Datei fehlt aber (über attachments mitschicken)`);
        return r;
      }
    }
  }
  const problems = messageProblems(spec.content, embeds, files.length > 0);
  if (problems.length) {
    r.errors.push(...problems);
    return r;
  }
  const payload = {
    embeds,
    allowed_mentions: spec.allow_pings ? { parse: ["everyone", "roles", "users"] } : { parse: [] },
  };
  if (spec.content) payload.content = spec.content;
  let sent;
  try {
    sent = await sendMessage(ctx, target, payload, files, {
      asBot: spec.as_bot,
      username: spec.username,
      avatarUrl: spec.avatar_url,
      forumTitle: spec.forum_post_title,
    });
  } catch (e) {
    r.errors.push(`Posten in „${target.ch.name}“ fehlgeschlagen: ${errText(e)}`);
    return r;
  }
  const link = jumpLink(ctx.guildId, sent.channel_id, sent.message.id);
  let pinned = "";
  if (spec.pin && !sent.thread_created) {
    try {
      await pinMessage(ctx, sent.channel_id, sent.message.id, true, reason);
      pinned = " und angepinnt";
    } catch (e) {
      r.errors.push(`Anpinnen fehlgeschlagen: ${errText(e)}`);
    }
  }
  const as = sent.via === "webhook" ? ` als „${cleanUsername(spec.username)}“` : " als Bot";
  r.ok.push(`${sent.thread_created ? "Forenbeitrag" : "Nachricht"} in „${target.ch.name}“ gepostet${as}${pinned}: ${link}`);
  r.data = { message_id: sent.message.id, channel_id: sent.channel_id, link };
  r.undo = {
    kind: "messages_posted",
    channel_id: sent.channel_id,
    items: [{ message_id: sent.message.id, via: sent.via, webhook_id: sent.webhook_id, thread_created: sent.thread_created }],
  };
  return r;
}

export async function opEditMessage(ctx, channelId, messageId, change, reason, expectSig, force = false) {
  const r = result();
  const { ch, parent } = await messageTarget(ctx, channelId);
  let msg;
  try {
    msg = await api(`/channels/${ch.id}/messages/${messageId}`);
  } catch (e) {
    r.errors.push(`Nachricht ${messageId}: ${errText(e)}`);
    return r;
  }
  if (expectSig && !force && messageSignature(msg.content, msg.embeds) !== expectSig) {
    r.errors.push("Die Nachricht wurde inzwischen erneut geändert – übersprungen (mit force trotzdem)");
    return r;
  }
  let via = null;
  let hook = null;
  if (msg.webhook_id) {
    hook = (await channelHooks(ctx, (parent ?? ch).id)).find((h) => h.id === msg.webhook_id && h.token);
    if (hook) via = "webhook";
  } else if (msg.author?.id === ctx.me.id) {
    via = "bot";
  }
  if (!via) {
    const who = msg.author?.global_name || msg.author?.username || "jemand anderem";
    r.errors.push(
      `Die Nachricht stammt von ${who} – bearbeiten kann sie nur der Absender. Alternative: neu posten (post_message) und die alte löschen (delete_messages).`,
    );
    return r;
  }
  const fresh = new Map();
  for (const a of msg.attachments ?? []) fresh.set(urlPath(a.url), a.url);
  for (const e of msg.embeds ?? []) for (const u of mediaUrls(e)) fresh.set(urlPath(u), u);
  const patch = { allowed_mentions: { parse: [] } };
  if (change.content !== undefined) patch.content = change.content ? change.content : null;
  if (change.embeds !== undefined) {
    patch.embeds = change.embeds.map((e) => mapMedia(toDiscordEmbed(e), (u) => fresh.get(urlPath(u)) ?? u));
  }
  const newContent = change.content !== undefined ? patch.content ?? "" : msg.content;
  const newEmbeds = change.embeds !== undefined ? patch.embeds : richOnly(msg.embeds);
  const problems = messageProblems(newContent, newEmbeds, (msg.attachments ?? []).length > 0);
  if (problems.length) {
    r.errors.push(...problems);
    return r;
  }
  let updated;
  try {
    if (via === "webhook") {
      updated = await api(`/webhooks/${hook.id}/${hook.token}/messages/${msg.id}`, {
        method: "PATCH",
        body: patch,
        query: { thread_id: parent ? ch.id : undefined },
        auth: false,
      });
    } else {
      updated = await api(`/channels/${ch.id}/messages/${msg.id}`, { method: "PATCH", body: patch, reason });
    }
  } catch (e) {
    r.errors.push(`Bearbeiten fehlgeschlagen: ${errText(e)}`);
    return r;
  }
  r.ok.push(`Nachricht in „${ch.name}“ bearbeitet: ${jumpLink(ctx.guildId, ch.id, msg.id)}`);
  r.undo = {
    kind: "message_edited",
    channel_id: ch.id,
    message_id: msg.id,
    before: { content: msg.content ?? "", embeds: richOnly(msg.embeds).map(cleanEmbed) },
    after_sig: messageSignature(updated?.content ?? newContent, updated?.embeds ?? newEmbeds),
  };
  return r;
}

function preview(snap) {
  const text = (snap.content || snap.embeds?.[0]?.title || snap.embeds?.[0]?.description || "ohne Text").replace(/\s+/g, " ");
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

export async function opDeleteMessages(ctx, channelId, ids, reason) {
  const r = result();
  const { ch } = await messageTarget(ctx, channelId);
  const items = [];
  const files = [];
  let total = 0;
  let notSaved = 0;
  for (const id of ids) {
    let msg;
    try {
      msg = await api(`/channels/${ch.id}/messages/${id}`);
    } catch (e) {
      r.errors.push(`Nachricht ${id}: ${errText(e)}`);
      continue;
    }
    const snap = {
      id: msg.id,
      author_name: msg.author?.global_name || msg.author?.username || "Unbekannt",
      author_avatar: avatarUrl(msg.author),
      created_at: msg.timestamp,
      content: msg.content ?? "",
      embeds: richOnly(msg.embeds).map(cleanEmbed),
      pinned: Boolean(msg.pinned),
      had_buttons: (msg.components ?? []).length > 0,
      files: [],
    };
    const sources = [];
    for (const a of msg.attachments ?? []) sources.push({ url: a.url, name: a.filename, attachmentId: a.id });
    for (const e of msg.embeds ?? []) {
      for (const u of mediaUrls(e)) {
        const parsed = parseCdnAttachment(u);
        if (parsed && !sources.some((s) => s.attachmentId === parsed.attachmentId)) {
          sources.push({ url: u, name: parsed.filename, attachmentId: parsed.attachmentId });
        }
      }
    }
    for (const s of sources) {
      try {
        const f = await download(s.url, s.name);
        if (files.length >= 9 || total + f.data.byteLength > MAX_TOTAL_BYTES) {
          notSaved++;
          continue;
        }
        const name = `${items.length}_${files.length}_${safeFilename(s.name)}`;
        files.push({ ...f, name });
        total += f.data.byteLength;
        snap.files.push({ name, original_name: s.name, attachment_id: s.attachmentId });
      } catch {
        notSaved++;
      }
    }
    try {
      await api(`/channels/${ch.id}/messages/${msg.id}`, { method: "DELETE", reason });
      items.push(snap);
      r.ok.push(`Nachricht von ${snap.author_name} gelöscht („${preview(snap)}“)${snap.had_buttons ? " – hatte Buttons" : ""}`);
    } catch (e) {
      r.errors.push(`Nachricht ${id}: ${errText(e)}`);
      for (const f of snap.files) {
        const idx = files.findIndex((x) => x.name === f.name);
        if (idx >= 0) files.splice(idx, 1);
      }
    }
  }
  if (notSaved) r.ok.push(`⚠️ ${notSaved} Datei(en) konnten nicht gesichert werden (zu groß oder nicht erreichbar)`);
  if (items.length) {
    r.undo = { kind: "messages_deleted", channel_id: ch.id, items };
    r.files = files;
  }
  return r;
}

export async function opRepostMessages(ctx, channelId, items, logFiles, reason) {
  const r = result();
  const target = await messageTarget(ctx, channelId);
  const posted = [];
  for (const snap of [...items].sort((a, b) => cmpId(a.id, b.id))) {
    const files = [];
    for (const f of snap.files ?? []) {
      const stored = logFiles.find((x) => x.name === f.name);
      if (!stored) continue;
      try {
        const d = await download(stored.url, f.original_name);
        files.push({ ...d, name: safeFilename(f.original_name), attachmentId: f.attachment_id });
      } catch (e) {
        r.errors.push(`Datei ${f.original_name}: ${errText(e)}`);
      }
    }
    const unique = uniqueNames(files);
    const byAttachment = new Map(unique.filter((f) => f.attachmentId).map((f) => [f.attachmentId, f.name]));
    const embeds = (snap.embeds ?? []).map((e) =>
      mapMedia(e, (u) => {
        const parsed = parseCdnAttachment(u);
        return parsed && byAttachment.has(parsed.attachmentId) ? `attachment://${byAttachment.get(parsed.attachmentId)}` : u;
      }),
    );
    const payload = { embeds, allowed_mentions: { parse: [] } };
    if (snap.content) payload.content = snap.content;
    try {
      const sent = await sendMessage(ctx, target, payload, unique, {
        username: snap.author_name,
        avatarUrl: snap.author_avatar,
      });
      if (snap.pinned) await pinMessage(ctx, sent.channel_id, sent.message.id, true, reason).catch(() => undefined);
      posted.push({ message_id: sent.message.id, via: sent.via, webhook_id: sent.webhook_id });
      r.ok.push(`Nachricht von ${snap.author_name} wiederhergestellt („${preview(snap)}“)`);
    } catch (e) {
      r.errors.push(`Nachricht von ${snap.author_name}: ${errText(e)}`);
    }
  }
  if (posted.length) r.undo = { kind: "messages_posted", channel_id: target.ch.id, items: posted };
  return r;
}

export async function opPin(ctx, channelId, messageId, pin, reason) {
  const r = result();
  const { ch } = await messageTarget(ctx, channelId);
  try {
    await pinMessage(ctx, ch.id, messageId, pin, reason);
  } catch (e) {
    r.errors.push(`${pin ? "Anpinnen" : "Lösen"} fehlgeschlagen: ${errText(e)}`);
    return r;
  }
  r.ok.push(`Nachricht in „${ch.name}“ ${pin ? "angepinnt" : "losgelöst"}: ${jumpLink(ctx.guildId, ch.id, messageId)}`);
  r.undo = { kind: "pin", channel_id: ch.id, message_id: messageId, pinned: pin };
  return r;
}

async function opUndoPosted(ctx, undo, reason) {
  const threads = (undo.items ?? []).filter((i) => i.thread_created);
  const messages = (undo.items ?? []).filter((i) => !i.thread_created);
  const r = result();
  if (threads.length) {
    try {
      await api(`/channels/${undo.channel_id}`, { method: "DELETE", reason });
      r.ok.push("Forenbeitrag gelöscht");
    } catch (e) {
      r.errors.push(`Forenbeitrag: ${errText(e)}`);
    }
  }
  if (messages.length) {
    const del = await opDeleteMessages(ctx, undo.channel_id, messages.map((m) => m.message_id), reason);
    r.ok.push(...del.ok);
    r.errors.push(...del.errors);
    r.undo = del.undo;
    r.files = del.files;
  }
  return r;
}

// --------------------------------------------------------------------------- Rückgängig

export async function runUndo(ctx, undo, logFiles, force, reason) {
  switch (undo.kind) {
    case "channels":
      return opUpdateChannels(
        ctx,
        (undo.items ?? []).map((i) => ({ channel_id: i.channel_id, ...i.before, expect: i.after })),
        reason,
        force,
      );
    case "positions":
      return opRestorePositions(ctx, undo.items ?? [], undo.overwrites_before, reason);
    case "channel_created":
      return opDeleteChannel(ctx, undo.channel_id, null, reason, true);
    case "channel_deleted":
      return opRecreateChannel(ctx, undo.snapshot, undo.children ?? [], reason);
    case "permission":
      return opSetPermission(ctx, undo.channel_id, undo.target_id, undo.target_type, { exact: undo.before }, reason, undo.after, force);
    case "overwrites":
      return opReplaceOverwrites(ctx, undo.channel_id, undo.before ?? [], reason, "Rechte wiederhergestellt");
    case "server":
      return opUpdateServer(ctx, undo.before, reason, undo.after, force);
    case "roles":
      return opUpdateRoles(
        ctx,
        (undo.items ?? []).map((i) => ({ role_id: i.role_id, ...i.before, expect: i.after })),
        reason,
        force,
      );
    case "role_created":
      return opDeleteRole(ctx, undo.role_id, reason);
    case "role_deleted":
      return opRecreateRole(ctx, undo.snapshot, reason);
    case "role_positions":
      return opRestoreRolePositions(ctx, undo.before ?? [], reason, undo.after, force);
    case "permissions":
      return opUndoPermissions(ctx, undo.items ?? [], reason, force);
    case "member_roles":
      return opMemberRoles(ctx, undo.user_id, undo.removed ?? [], undo.added ?? [], reason);
    case "threads":
      return opRenameThreads(
        ctx,
        (undo.items ?? []).map((i) => ({ thread_id: i.thread_id, name: i.before.name, expect: i.after.name })),
        reason,
        force,
      );
    case "messages_posted":
      return opUndoPosted(ctx, undo, reason);
    case "message_edited":
      return opEditMessage(ctx, undo.channel_id, undo.message_id, undo.before, reason, undo.after_sig, force);
    case "messages_deleted":
      return opRepostMessages(ctx, undo.channel_id, undo.items ?? [], logFiles, reason);
    case "pin":
      return opPin(ctx, undo.channel_id, undo.message_id, !undo.pinned, reason);
    default: {
      const r = result();
      r.errors.push(`Unbekannte Art von Protokolleintrag: ${undo.kind}`);
      return r;
    }
  }
}
