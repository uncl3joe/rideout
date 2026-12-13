// Button-Klicks aus Discord (Interactions). Discord schickt jeden Klick an
// /api/discord/interactions und erwartet innerhalb von 3 Sekunden eine Antwort.
// Jede Anfrage ist mit dem öffentlichen Schlüssel der App signiert und wird geprüft.

import { createPublicKey, verify } from 'crypto';
import { api } from '@/lib/discord-connector/discord';
import { ROLE, guildId } from '@/lib/discord-bot';
import { BTN } from '@/lib/discord-rules';

const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex'); // Ed25519
let cachedKey = null;

// Öffentlicher Schlüssel der Discord-App: aus DISCORD_PUBLIC_KEY (optional)
// oder direkt von Discord (verify_key), danach im Speicher.
async function publicKey() {
  if (cachedKey) return cachedKey;
  let hex = (process.env.DISCORD_PUBLIC_KEY || '').trim();
  if (!hex) {
    const app = await api('/applications/@me', { maxWaitMs: 1000 });
    hex = String(app?.verify_key || '');
  }
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('Öffentlicher Schlüssel der Discord-App fehlt');
  cachedKey = createPublicKey({ key: Buffer.concat([SPKI_PREFIX, Buffer.from(hex, 'hex')]), format: 'der', type: 'spki' });
  return cachedKey;
}

export function resetKeyCache() {
  cachedKey = null;
}

export async function verifyDiscordRequest(rawBody, signature, timestamp) {
  if (!signature || !timestamp || !/^[0-9a-f]{128}$/i.test(signature)) return false;
  try {
    return verify(null, Buffer.from(String(timestamp) + rawBody), await publicKey(), Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}

// Antwort, die nur die Person sieht, die geklickt hat.
const reply = (content) => ({ type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } });

const NOTIFY = {
  [BTN.auction]: {
    role: () => ROLE.auction,
    on: '🔔 Du bekommst jetzt Benachrichtigungen zu Live-Auktionen. Ein weiterer Klick meldet dich wieder ab.',
    off: '🔕 Du bekommst keine Benachrichtigungen mehr zu Live-Auktionen.',
  },
  [BTN.shop]: {
    role: () => ROLE.shop,
    on: '🚗 Du bekommst jetzt Benachrichtigungen zum Fahrzeughandel. Ein weiterer Klick meldet dich wieder ab.',
    off: '🔕 Du bekommst keine Benachrichtigungen mehr zum Fahrzeughandel.',
  },
};

export async function handleInteraction(it) {
  if (it?.type === 1) return { type: 1 }; // PING von Discord (Prüfung der Adresse)
  if (it?.type !== 3) return reply('Diese Aktion kenne ich nicht.');

  const cid = String(it.data?.custom_id || '');
  const userId = it.member?.user?.id;
  const roles = Array.isArray(it.member?.roles) ? it.member.roles : [];
  if (!userId || String(it.guild_id || '') !== guildId()) return reply('Diese Buttons funktionieren nur auf dem NOX-Server.');
  const rolePath = (role) => `/guilds/${it.guild_id}/members/${userId}/roles/${role}`;

  try {
    if (cid === BTN.accept) {
      if (roles.includes(ROLE.buerger)) return reply('✅ Du hast die Regeln schon akzeptiert.');
      await api(rolePath(ROLE.buerger), { method: 'PUT', reason: 'Regeln akzeptiert (Button)', maxWaitMs: 1000 });
      return reply('✅ Danke! Du hast die Regeln akzeptiert und bist jetzt Bürger/in. Unten kannst du dir noch Benachrichtigungen aussuchen.');
    }
    const n = NOTIFY[cid];
    if (!n) return reply('Diese Aktion kenne ich nicht.');
    const role = n.role();
    const had = roles.includes(role);
    await api(rolePath(role), {
      method: had ? 'DELETE' : 'PUT',
      reason: had ? 'Benachrichtigung abbestellt (Button)' : 'Benachrichtigung bestellt (Button)',
      maxWaitMs: 1000,
    });
    let text = had ? n.off : n.on;
    if (!had && !roles.includes(ROLE.buerger)) text += '\nTipp: Akzeptiere auch die Regeln, sonst siehst du die Channels nicht.';
    return reply(text);
  } catch (e) {
    console.error('Discord-Button fehlgeschlagen:', e?.message || e);
    return reply('⚠️ Das hat gerade nicht geklappt. Bitte versuch es gleich nochmal.');
  }
}
