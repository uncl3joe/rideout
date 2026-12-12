// Embeds: Eingabe-Schema, Aufbereitung und Discord-Limits.

import { z } from "zod";

export const EmbedSchema = z
  .object({
    title: z.string().max(256).optional(),
    description: z.string().max(4096).optional().describe("Discord-Markdown erlaubt (# Überschrift, **fett**, - Liste)"),
    url: z.string().optional(),
    color: z
      .union([z.number().int().min(0).max(0xffffff), z.string().regex(/^#?[0-9a-fA-F]{6}$/)])
      .optional()
      .describe('Farbe als "#f0b232" oder Zahl'),
    fields: z
      .array(z.object({ name: z.string().max(256), value: z.string().max(1024), inline: z.boolean().optional() }))
      .max(25)
      .optional(),
    footer: z.object({ text: z.string().max(2048), icon_url: z.string().optional() }).optional(),
    author: z.object({ name: z.string().max(256), url: z.string().optional(), icon_url: z.string().optional() }).optional(),
    image: z.object({ url: z.string() }).optional().describe("Großes Bild; für hochgeladene Dateien attachment://dateiname"),
    thumbnail: z.object({ url: z.string() }).optional(),
    timestamp: z.string().optional().describe("ISO-Zeitpunkt, z. B. 2026-11-28T18:00:00Z"),
  })
  .describe("Discord-Embed");

export function toDiscordEmbed(e) {
  const out = {};
  for (const key of ["title", "description", "url", "timestamp"]) {
    if (e?.[key]) out[key] = e[key];
  }
  if (e?.color !== undefined && e?.color !== null && e.color !== "") {
    out.color = typeof e.color === "number" ? e.color : parseInt(String(e.color).replace("#", ""), 16);
  }
  if (e?.footer?.text) out.footer = pick(e.footer, ["text", "icon_url"]);
  if (e?.author?.name) out.author = pick(e.author, ["name", "url", "icon_url"]);
  for (const key of ["image", "thumbnail"]) {
    if (e?.[key]?.url) out[key] = { url: e[key].url };
  }
  if (Array.isArray(e?.fields) && e.fields.length) {
    out.fields = e.fields.map((f) => ({
      name: f.name || "​",
      value: f.value || "​",
      inline: Boolean(f.inline),
    }));
  }
  return out;
}

function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj?.[k]) out[k] = obj[k];
  return out;
}

/** Nur selbst gebaute Embeds – Link-Vorschauen erzeugt Discord automatisch. */
export function richOnly(embeds) {
  return (embeds ?? []).filter((e) => !e?.type || e.type === "rich");
}

/** Discord-Embed (wie gelesen) → sendbare, aufgeräumte Form. */
export function cleanEmbed(e) {
  const out = toDiscordEmbed(e);
  if (typeof e?.color === "number") out.color = e.color;
  return out;
}

export function embedTextLength(e) {
  let n = (e?.title?.length ?? 0) + (e?.description?.length ?? 0) + (e?.footer?.text?.length ?? 0) + (e?.author?.name?.length ?? 0);
  for (const f of e?.fields ?? []) n += (f?.name?.length ?? 0) + (f?.value?.length ?? 0);
  return n;
}

export function messageProblems(content, embeds, allowEmpty = false) {
  const problems = [];
  if (content && content.length > 2000) problems.push(`Text hat ${content.length} Zeichen (max. 2000)`);
  if (embeds.length > 10) problems.push(`${embeds.length} Embeds (max. 10)`);
  const total = embeds.reduce((sum, e) => sum + embedTextLength(e), 0);
  if (total > 6000) problems.push(`Embeds haben zusammen ${total} Zeichen (max. 6000)`);
  if (!allowEmpty && !(content ?? "").trim() && embeds.length === 0) problems.push("Die Nachricht wäre leer");
  return problems;
}

/** Text-Signatur einer Nachricht – erkennt, ob sie zwischenzeitlich geändert wurde. */
export function messageSignature(content, embeds) {
  const parts = [content ?? ""];
  for (const e of richOnly(embeds)) {
    parts.push(e?.title ?? "", e?.description ?? "", e?.footer?.text ?? "", e?.author?.name ?? "");
    for (const f of e?.fields ?? []) parts.push(f?.name ?? "", f?.value ?? "");
  }
  return JSON.stringify(parts);
}

export function mediaUrls(e) {
  return [e?.image?.url, e?.thumbnail?.url, e?.author?.icon_url, e?.footer?.icon_url].filter(Boolean);
}

export function mapMedia(e, fix) {
  const out = { ...e };
  for (const key of ["image", "thumbnail"]) {
    if (out[key]?.url) out[key] = { ...out[key], url: fix(out[key].url) };
  }
  for (const key of ["author", "footer"]) {
    if (out[key]?.icon_url) out[key] = { ...out[key], icon_url: fix(out[key].icon_url) };
  }
  return out;
}

const CDN_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);

/** Discord-Anhang-URL → { attachmentId, filename } oder null. */
export function parseCdnAttachment(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    const parts = u.pathname.replace(/^\/+/, "").split("/");
    const isCdn = CDN_HOSTS.has(u.hostname) || parts.includes("attachments");
    const i = parts.indexOf("attachments");
    if (isCdn && i >= 0 && parts.length >= i + 4) {
      return { attachmentId: parts[i + 2], filename: decodeURIComponent(parts[i + 3]) };
    }
  } catch {
    /* keine URL */
  }
  return null;
}

export function urlPath(url) {
  if (!url) return "";
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname}`;
  } catch {
    return url;
  }
}
