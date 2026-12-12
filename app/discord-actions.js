'use server';

import { requireInhaber } from '@/lib/guards';
import { getConfig, configProblems, MIN_SECRET_LENGTH } from '@/lib/discord-connector/config';
import { api, errText } from '@/lib/discord-connector/discord';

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
  status.ready = status.problems.length === 0 && connection.ok;
  return { ok: true, status };
}
