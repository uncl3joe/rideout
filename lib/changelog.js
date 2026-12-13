// Projekt-Changelog (CHANGELOG.md im Hauptordner).
// Die Datei wird beim Build in den Code eingebaut (siehe next.config.mjs).
// Die Website kennt damit genau den Stand, der gerade live ist.

import changelogMd from '@/CHANGELOG.md';

// Versionsnummer aus einer Überschrift: "v45 – Titel" → 45,
// "v1–v13 – Aufbauphase" → 13 (bei Bereichen zählt die höchste Nummer).
export function versionNumber(text) {
  const m = String(text || '').match(/^\s*(v\d+(?:\s*[–-]\s*v\d+)?)/i);
  if (!m) return null;
  const nums = (m[1].match(/\d+/g) || []).map(Number);
  return nums.length ? Math.max(...nums) : null;
}

// Zerlegt die Markdown-Datei in Einträge, neueste Version zuerst.
// Jeder Eintrag beginnt mit "## v..." und geht bis zur nächsten "## "-Überschrift.
export function parseChangelog(md) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let cur = null;
  for (const line of lines) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) {
      if (cur) blocks.push(cur);
      cur = { header: h[1], lines: [] };
    } else if (cur) {
      cur.lines.push(line);
    }
  }
  if (cur) blocks.push(cur);
  return blocks
    .map((b) => ({ header: b.header, body: b.lines.join('\n').trim(), num: versionNumber(b.header) }))
    .filter((e) => e.num !== null);
}

export function getChangelog() {
  return parseChangelog(changelogMd);
}
