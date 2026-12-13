'use server';

import { requireInhaber } from '@/lib/guards';
import { getConfig, configProblems, MIN_SECRET_LENGTH } from '@/lib/discord-connector/config';
import { headers } from 'next/headers';
import { api, errText } from '@/lib/discord-connector/discord';
import { siteUrl, guildId } from '@/lib/discord-bot';
import { publishRulesMessage } from '@/lib/discord-rules';

const interactionsUrl = () => siteUrl() + '/api/discord/interactions';

// Status des Discord-Connectors für den Inhaber-Tab. Gibt nur Ja/Nein und die
// Verbindungsinfo zurück, niemals die geheimen Werte selbst.
export async function getDiscordStatus() {
  const chk = await requireInhaber();
  if (chk.error) return { ok: false, error: chk.error };

  const cfg = getConfig();
  const status = {
    tokenSet: Boolean(cfg.token),
    guildSet: /^\d{15,22}$/.test(cfg.guildId),
    secretSet: cfg.secret.length >= MIN_SECRET_LENGTH,
    minSecret: MIN_SECRET_LENGTH,
    postName: cfg.postName,
    hasAvatar: Boolean(cfg.postAvatar),
    problems: configProblems(),
  };

  let connection = { ok: false, text: 'Noch nicht prüfbar – Token oder Server-ID fehlt.' };
  if (status.tokenSet && status.guildSet) {
    try {
      const me = await api('/users/@me');
      const guild = await api(`/guilds/${cfg.guildId}`);
      connection = { ok: true, text: `Bot „${me.username}“ ist verbunden mit „${guild.name}“.` };
    } catch (e) {
      connection = { ok: false, text: errText(e) };
    }
  }
  status.connection = connection;

  // Buttons der Regeln-Nachricht: ist die Adresse für Klicks bei Discord eingetragen?
  let buttons = { ok: false, text: 'Noch nicht prüfbar.' };
  if (connection.ok) {
    try {
      const app = await api('/applications/@me');
      buttons = app?.interactions_endpoint_url === interactionsUrl()
        ? { ok: true, text: 'aktiv' }
        : { ok: false, text: 'noch nicht eingerichtet, das passiert beim ersten Posten unten' };
    } catch (e) {
      buttons = { ok: false, text: errText(e) };
    }
  }
  status.buttons = buttons;
  status.ready = status.problems.length === 0 && connection.ok;
  return { ok: true, status };
}

// Postet die Nachricht „Regeln & Rollen“ (oder aktualisiert sie) und trägt
// beim ersten Mal die Adresse für die Button-Klicks bei Discord ein. Nur Inhaber.
export async function postRulesMessage() {
  const chk = await requireInhaber();
  if (chk.error) return { ok: false, error: chk.error };
  if (!getConfig().token) return { ok: false, error: 'DISCORD_BOT_TOKEN fehlt.' };
  try {
    const h = headers();
    const host = h.get('x-forwarded-host') || h.get('host');
    const local = /^(localhost|127\.)/.test(host || '');
    const origin = host ? `${h.get('x-forwarded-proto') || (local ? 'http' : 'https')}://${host}` : siteUrl();
    const res = await fetch(origin + '/discord/regeln-rollen.jpg', { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `Banner nicht gefunden (HTTP ${res.status}).` };
    const banner = new Uint8Array(await res.arrayBuffer());
    const r = await publishRulesMessage({ banner, interactionsUrl: interactionsUrl() });
    return { ok: true, ...r, link: `https://discord.com/channels/${guildId()}/${r.channelId}/${r.messageId}` };
  } catch (e) {
    return { ok: false, error: errText(e) };
  }
}
