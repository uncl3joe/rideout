// Schlanker Client für die Discord-REST-API (kein Gateway nötig – läuft daher auf Vercel).

import { getConfig } from "./config";

export class DiscordError extends Error {
  constructor(status, message, code, retryAfter) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const KNOWN_CODES = {
  10003: "Channel nicht gefunden",
  10004: "Server nicht gefunden – ist der Bot auf dem Server und stimmt DISCORD_GUILD_ID?",
  10007: "Mitglied nicht gefunden",
  10008: "Nachricht nicht gefunden",
  10011: "Rolle nicht gefunden",
  10013: "Benutzer nicht gefunden",
  10015: "Webhook nicht gefunden",
  20028: "Discord-Limit für diese Aktion erreicht – bitte später erneut versuchen",
  30005: "Maximale Anzahl an Rollen erreicht",
  30007: "Maximale Anzahl an Webhooks in diesem Channel erreicht",
  30013: "Maximale Anzahl an Channels erreicht",
  40060: "Interaktion wurde bereits beantwortet",
  50001: "Der Bot hat keinen Zugriff darauf (Channel-Rechte prüfen)",
  50005: "Nachrichten anderer Nutzer kann der Bot nicht bearbeiten",
  50013: "Dem Bot fehlen die Rechte dafür (Bot-Rolle weiter nach oben ziehen bzw. Rechte prüfen)",
  50021: "Systemnachrichten können nicht bearbeitet werden",
  50024: "Das geht bei diesem Channel-Typ nicht",
  50028: "Ungültige Rolle",
  50083: "Der Thread ist archiviert",
  160005: "Der Thread ist gesperrt",
};

function flattenErrors(node, path = []) {
  if (!node || typeof node !== "object") return [];
  const out = [];
  if (Array.isArray(node._errors)) {
    for (const e of node._errors) out.push(`${path.join(".") || "Eingabe"}: ${e?.message ?? e?.code ?? "ungültig"}`);
  }
  for (const [key, value] of Object.entries(node)) {
    if (key !== "_errors") out.push(...flattenErrors(value, [...path, key]));
  }
  return out;
}

export function describeError(status, data) {
  const code = typeof data?.code === "number" ? data.code : undefined;
  if (status === 401) return "Der Bot-Token ist ungültig (DISCORD_BOT_TOKEN bei Vercel prüfen)";
  if (code === 50035) {
    const details = flattenErrors(data?.errors);
    return `Ungültige Angaben: ${details.join("; ") || data?.message || "unbekannt"}`;
  }
  if (code !== undefined && KNOWN_CODES[code]) return `${KNOWN_CODES[code]} (Discord ${code})`;
  const message = typeof data === "string" ? data.slice(0, 200) : data?.message;
  return `Discord-Fehler ${status}${code ? ` / ${code}` : ""}: ${message || "unbekannt"}`;
}

export function errText(e) {
  if (e instanceof DiscordError) return e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}

export async function api(path, opts = {}) {
  const cfg = getConfig();
  const url = new URL(cfg.apiBase + path);
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }
  const headers = {
    "User-Agent": "DiscordBot (https://github.com/bennys-discord-connector, 1.0)",
  };
  if (opts.auth !== false) headers.Authorization = `Bot ${cfg.token}`;
  if (opts.reason) headers["X-Audit-Log-Reason"] = encodeURIComponent(opts.reason.slice(0, 400));
  let body;
  if (opts.form) {
    body = opts.form;
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const maxWait = opts.maxWaitMs ?? 8000;

  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, { method: opts.method ?? "GET", headers, body, cache: "no-store" });
    if (res.status === 429) {
      const data = await res.json().catch(() => ({}));
      const seconds = Number(data?.retry_after ?? res.headers.get("retry-after") ?? 1);
      const waitMs = Math.ceil(seconds * 1000);
      if (waitMs > maxWait) {
        throw new DiscordError(
          429,
          `Discord-Rate-Limit: erst in ca. ${Math.ceil(seconds)} Sekunden wieder möglich`,
          data?.code,
          seconds,
        );
      }
      await sleep(waitMs + 150);
      continue;
    }
    if (res.status === 204) return undefined;
    const text = await res.text();
    let data = text;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      /* Antwort ist kein JSON */
    }
    if (!res.ok) throw new DiscordError(res.status, describeError(res.status, data), data?.code);
    return data;
  }
  throw new DiscordError(429, "Discord-Rate-Limit – bitte gleich noch einmal versuchen");
}

/** Schickt eine Nachricht mit Dateien als multipart/form-data. */
export function buildForm(payload, files) {
  const form = new FormData();
  form.append(
    "payload_json",
    JSON.stringify({ ...payload, attachments: files.map((f, i) => ({ id: i, filename: f.name })) }),
  );
  files.forEach((f, i) => {
    form.append(`files[${i}]`, new Blob([f.data], { type: f.type || "application/octet-stream" }), f.name);
  });
  return form;
}

/** Snowflakes sicher vergleichen (sie passen nicht in normale Zahlen). */
export function cmpId(a, b) {
  const x = BigInt(a);
  const y = BigInt(b);
  return x < y ? -1 : x > y ? 1 : 0;
}
