// Dateien von einer URL laden (z. B. Bilder alter Nachrichten), mit Größen- und Sicherheitsgrenzen.

import { getConfig } from "./config";

export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 9.5 * 1024 * 1024;

function isPrivateHost(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h === "0.0.0.0") return true;
  if (/^(127|10)\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")) return true;
  return false;
}

export function safeFilename(name, fallback = "datei") {
  const cleaned = (name || "").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/^[ .]+|[ .]+$/g, "");
  return cleaned.slice(0, 100) || fallback;
}

export async function download(url, preferredName) {
  let u;
  try {
    u = new URL(url);
  } catch {
    throw new Error(`Ungültige URL: ${url}`);
  }
  const local = getConfig().allowLocalFetch;
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) throw new Error(`Nur https-Links sind erlaubt: ${url}`);
  if (isPrivateHost(u.hostname) && !local) throw new Error(`Diese Adresse ist nicht erlaubt: ${u.hostname}`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(u, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`Download fehlgeschlagen (${res.status}): ${url.slice(0, 120)}`);
    const length = Number(res.headers.get("content-length") || 0);
    if (length > MAX_FILE_BYTES) throw new Error(`Datei ist zu groß (${Math.round(length / 1048576)} MB): ${url.slice(0, 120)}`);
    const buffer = new Uint8Array(await res.arrayBuffer());
    if (buffer.byteLength > MAX_FILE_BYTES) throw new Error(`Datei ist zu groß: ${url.slice(0, 120)}`);
    const fromPath = decodeURIComponent(u.pathname.split("/").pop() || "");
    return {
      name: safeFilename(preferredName || fromPath, "datei"),
      data: buffer,
      type: res.headers.get("content-type") || "application/octet-stream",
      source: url,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Sorgt für eindeutige Dateinamen innerhalb einer Nachricht. */
export function uniqueNames(files) {
  const seen = new Set();
  return files.map((f) => {
    let name = f.name;
    let n = 2;
    while (seen.has(name.toLowerCase())) name = `${n++}_${f.name}`;
    seen.add(name.toLowerCase());
    return { ...f, name };
  });
}
