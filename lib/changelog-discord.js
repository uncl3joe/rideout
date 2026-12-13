// Changelog über den Bot in den Discord-Channel „Changelogs-Rechner".
// Gepostet werden nur Einträge aus der CHANGELOG.md, die mit dieser Version
// live gegangen ist. Welche Versionen schon im Channel stehen, liest der Bot
// direkt aus dem Channel, dafür braucht es keine Datenbank-Tabelle.

import { api } from '@/lib/discord-connector/discord';
import { botPost, botDelete, hasToken, CHANNEL, BRAND, BRAND_COLOR } from '@/lib/discord-bot';
import { getChangelog, versionNumber } from '@/lib/changelog';

const TITLE_PREFIX = '📋 Update ';
const TITLE_RX = /^📋\s*Update\s+(.+)$/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errMsg = (e) => e?.message || String(e);

// Kurzname der Version für Meldungen, z. B. "v45" oder "v1–v13".
function label(entry) {
  const m = String(entry.header).match(/^v\d+(?:\s*[–-]\s*v\d+)?/i);
  return m ? m[0] : 'v' + entry.num;
}

export function buildChangelogEmbed(entry, { timestamp = true } = {}) {
  let body = entry.body || '';
  if (body.length > 3900) body = body.slice(0, 3900) + '\n…';
  const embed = {
    title: (TITLE_PREFIX + entry.header).slice(0, 256),
    description: body || '(keine Details)',
    color: BRAND_COLOR,
    footer: { text: BRAND + ' · Changelog' },
  };
  if (timestamp) embed.timestamp = new Date().toISOString();
  return embed;
}

// Versionsnummer eines Changelog-Posts oder null. Zählt nur Posts vom Bot oder
// von einem Webhook (frühere Changelog-Posts), nie Nachrichten von Personen.
function postedVersion(msg) {
  if (!msg?.author?.bot) return null;
  for (const e of msg.embeds || []) {
    const m = String(e?.title || '').match(TITLE_RX);
    if (m) return versionNumber(m[1]);
  }
  return null;
}

// Liest die Changelog-Posts im Channel (je Seite 100 Nachrichten, neueste zuerst).
async function readPosts(channelId, pages = 1) {
  const out = [];
  let before;
  for (let p = 0; p < pages; p++) {
    const batch = await api(`/channels/${channelId}/messages`, { query: { limit: 100, before } });
    if (!Array.isArray(batch) || !batch.length) break;
    for (const m of batch) {
      const v = postedVersion(m);
      if (v !== null) out.push({ id: String(m.id), version: v });
    }
    if (batch.length < 100) break;
    before = batch[batch.length - 1].id;
  }
  return out;
}

// Steht eine Version mehrfach im Channel, bleibt nur der älteste Post.
async function removeDuplicates(channelId, posts, num) {
  const same = posts
    .filter((p) => p.version === num)
    .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  let removed = 0;
  for (const p of same.slice(1)) if (await botDelete(channelId, p.id)) removed++;
  return removed;
}

// Postet den neuesten Eintrag, falls er noch nicht im Channel steht.
// Wird nach jedem Upload von der GitHub-Action aufgerufen. Mehrfaches
// Aufrufen ist ungefährlich: jede Version wird nur einmal gepostet.
export async function syncLatestChangelog() {
  const latest = getChangelog()[0];
  if (!latest) return { ok: false, error: 'Kein Versionseintrag in der CHANGELOG.md gefunden.' };
  const base = { live: label(latest), liveNum: latest.num };
  if (!hasToken()) return { ...base, ok: false, error: 'DISCORD_BOT_TOKEN fehlt.' };

  const ch = CHANNEL.changelog();
  let posts;
  try {
    posts = await readPosts(ch);
  } catch (e) {
    // Ohne Blick in den Channel lieber nicht posten, sonst drohen Doppelte.
    return { ...base, ok: false, error: 'Changelog-Channel nicht lesbar: ' + errMsg(e) };
  }

  if (posts.some((p) => p.version === latest.num)) {
    const removed = await removeDuplicates(ch, posts, latest.num);
    return { ...base, ok: true, posted: false, already: true, removed };
  }
  const newest = posts.reduce((m, p) => Math.max(m, p.version), 0);
  if (newest > latest.num) {
    // Live ist eine ältere Version (z. B. nach einem Rollback): nichts posten.
    return { ...base, ok: true, posted: false, skipped: `Im Channel steht schon v${newest}.` };
  }

  const id = await botPost(ch, { embeds: [buildChangelogEmbed(latest)], allowed_mentions: { parse: [] } });
  if (!id) return { ...base, ok: false, posted: false, error: 'Discord hat den Post nicht angenommen (Details im Vercel-Log).' };

  // Liefen zwei Aufrufe gleichzeitig, steht die Version jetzt doppelt drin.
  let removed = 0;
  try {
    removed = await removeDuplicates(ch, await readPosts(ch), latest.num);
  } catch {
    /* Prüfung ist nur eine Absicherung */
  }
  return { ...base, ok: true, posted: true, message_id: id, removed };
}

// Baut den Channel neu auf: entfernt alle bisherigen Changelog-Posts (Bot und
// alte Webhook-Posts) und postet alle Einträge der Reihe nach, ältester zuerst.
// Nachrichten von Personen bleiben stehen. Nur von Hand (Backfill-Action).
export async function rebuildChangelog({ delayMs = 1100 } = {}) {
  const entries = getChangelog();
  if (!entries.length) return { ok: false, error: 'Kein Versionseintrag in der CHANGELOG.md gefunden.' };
  const base = { live: label(entries[0]), liveNum: entries[0].num };
  if (!hasToken()) return { ...base, ok: false, error: 'DISCORD_BOT_TOKEN fehlt.' };

  const ch = CHANNEL.changelog();
  let posts;
  try {
    posts = await readPosts(ch, 10);
  } catch (e) {
    return { ...base, ok: false, error: 'Changelog-Channel nicht lesbar: ' + errMsg(e) };
  }

  let deleted = 0;
  for (const p of posts) if (await botDelete(ch, p.id)) deleted++;
  if (deleted < posts.length) {
    return { ...base, ok: false, deleted, error: `${posts.length - deleted} alte Changelog-Posts ließen sich nicht löschen. Abgebrochen, damit nichts doppelt steht.` };
  }

  const ordered = [...entries].reverse();
  let posted = 0;
  const failed = [];
  for (let i = 0; i < ordered.length; i++) {
    const e = ordered[i];
    const id = await botPost(ch, { embeds: [buildChangelogEmbed(e, { timestamp: false })], allowed_mentions: { parse: [] } });
    if (id) posted++;
    else failed.push(label(e));
    if (delayMs && i < ordered.length - 1) await sleep(delayMs);
  }
  return { ...base, ok: failed.length === 0, deleted, posted, failed };
}
