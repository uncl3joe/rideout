// Nachricht „Regeln & Rollen“ im Discord: Hausregeln, Banner und Buttons.
// Klicks auf die Buttons kommen über /api/discord/interactions zurück.

import { api, buildForm } from '@/lib/discord-connector/discord';
import { CHANNEL, BRAND_COLOR } from '@/lib/discord-bot';

export const BTN = {
  accept: 'nox:accept',
  auction: 'nox:notify:auction',
  shop: 'nox:notify:shop',
};

export const BANNER_FILE = 'regeln-rollen.jpg';

// Fette Kursivschrift wie im alten Post. Nur A–Z und a–z werden umgewandelt,
// Umlaute und Zeichen bleiben normal (so war es auch im Original).
export function fancy(text) {
  return Array.from(String(text), (ch) => {
    const c = ch.codePointAt(0);
    if (c >= 65 && c <= 90) return String.fromCodePoint(0x1d468 + c - 65);
    if (c >= 97 && c <= 122) return String.fromCodePoint(0x1d482 + c - 97);
    return ch;
  }).join('');
}

const SEP = '─'.repeat(34);

export function rulesText() {
  return [
    SEP,
    `🔧 ${fancy('NOX CUSTOMS')} | ${fancy('Besucher- & Kundenregeln')} 🏁`,
    SEP,
    '',
    '👋 Herzlich willkommen bei NOX Customs! Wir freuen uns, dich bei uns begrüßen zu dürfen. Um deine Sicherheit sowie einen reibungslosen Werkstattablauf zu gewährleisten, bitten wir dich, folgende Hausregeln zu beachten:',
    '',
    `§ 1 🤝 ${fancy('Allgemeines Verhalten')}`,
    '➤ Auf dem gesamten Gelände bitten wir um einen respektvollen und höflichen Umgang.',
    '➤ Den Anweisungen unseres Teams ist aus Sicherheitsgründen jederzeit Folge zu leisten.',
    '',
    `§ 2 🦺 ${fancy('Sicherheit in der Werkstatt')}`,
    '➤ Das Betreten des aktiven Werkstattbereichs (Hebebühnen & Arbeitsplätze) ist Kunden und Besuchern aus Sicherheitsgründen untersagt.',
    '➤ Bitte halte dich im ausgewiesenen Kunden- & Wartebereich auf, außer du wirst von einem Mitarbeiter hineinbegleitet.',
    '',
    `§ 3 🚗 ${fancy('Fahrzeuge & Gelände')}`,
    '➤ Auf dem gesamten Betriebsgelände gilt Schrittgeschwindigkeit.',
    '➤ Das Blockieren von Ein- und Ausfahrten sowie von Aktionsflächen ist nicht gestattet.',
    '',
    `§ 4 🔧 ${fancy('Aufträge & Beratung')}`,
    '➤ Fahrzeugannahmen, Umbauanfragen und Beratungen erfolgen ausschließlich über unsere Mitarbeiter vor Ort.',
    '➤ Eigenmächtiges Hantieren an Werkzeugen, Ersatzteilen oder fremden Kundenfahrzeugen ist strengstens untersagt.',
    '',
    SEP,
    `✅ ${fancy('Regeln akzeptieren')}`,
    'Mit dem Button „Regeln akzeptieren“ bestätigst du die Hausregeln und bekommst die Rolle Bürger/in. Damit schaltest du den restlichen Server frei.',
    '',
    `📣 ${fancy('Benachrichtigungen')}`,
    'Bleib auf dem Laufenden! Klicke unten auf den passenden Button, um die Rolle zu erhalten. Ein weiterer Klick entfernt sie wieder.',
    '',
    `🔔 ${fancy('Auktionen')}: Benachrichtigung bei jeder neuen Live-Auktion sowie 2 Stunden, 1 Stunde und 15 Minuten vor Schluss und beim Ende.`,
    `🚗 ${fancy('Fahrzeughandel')}: Benachrichtigung über neue Fahrzeuge und Angebote im Fahrzeughandel.`,
    '',
    SEP,
    '🏁 Wir danken dir für dein Verständnis und wünschen dir einen angenehmen Aufenthalt bei NOX Customs! 🔧',
  ].join('\n');
}

export function buildRulesPayload() {
  return {
    embeds: [{ description: rulesText(), color: BRAND_COLOR, image: { url: 'attachment://' + BANNER_FILE } }],
    components: [
      {
        type: 1,
        components: [{ type: 2, style: 3, custom_id: BTN.accept, label: 'Regeln akzeptieren', emoji: { name: '✅' } }],
      },
      {
        type: 1,
        components: [
          { type: 2, style: 2, custom_id: BTN.auction, label: 'Auktionen', emoji: { name: '🔔' } },
          { type: 2, style: 2, custom_id: BTN.shop, label: 'Fahrzeughandel', emoji: { name: '🚗' } },
        ],
      },
    ],
    allowed_mentions: { parse: [] },
  };
}

const isRulesMessage = (m) =>
  Boolean(m?.author?.bot) &&
  (m.components || []).some((row) => (row.components || []).some((c) => String(c.custom_id || '').startsWith('nox:')));

// Die vorhandene Regeln-Nachricht des Bots (an den Buttons erkennbar) oder null.
export async function findRulesMessage(channelId) {
  const msgs = await api(`/channels/${channelId}/messages`, { query: { limit: 50 } });
  return (Array.isArray(msgs) ? msgs : []).find(isRulesMessage) || null;
}

// Trägt die Adresse für Button-Klicks bei Discord ein, falls sie noch nicht
// stimmt. Discord prüft sie dabei sofort mit einer Test-Anfrage.
export async function ensureInteractionsUrl(url) {
  const app = await api('/applications/@me');
  if (app?.interactions_endpoint_url === url) return { changed: false };
  await api('/applications/@me', { method: 'PATCH', body: { interactions_endpoint_url: url } });
  return { changed: true };
}

// Postet die Nachricht oder aktualisiert die vorhandene (Banner wird neu angehängt).
export async function publishRulesMessage({ banner, interactionsUrl }) {
  const channelId = CHANNEL.rules();
  const endpoint = await ensureInteractionsUrl(interactionsUrl);
  const files = [{ name: BANNER_FILE, data: banner, type: 'image/jpeg' }];
  const existing = await findRulesMessage(channelId);
  const msg = existing
    ? await api(`/channels/${channelId}/messages/${existing.id}`, { method: 'PATCH', form: buildForm(buildRulesPayload(), files) })
    : await api(`/channels/${channelId}/messages`, { method: 'POST', form: buildForm(buildRulesPayload(), files) });
  return { action: existing ? 'updated' : 'posted', channelId, messageId: msg?.id || existing?.id, endpointChanged: endpoint.changed };
}
