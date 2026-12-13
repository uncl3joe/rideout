// Reservierungs-Meldungen im Channel KFZ-Reservierungen, über den Bot.
// Die Nachrichten-ID wird bei der Reservierung gespeichert, damit die Meldung
// beim Auflösen (verkauft, frei, erledigt, gelöscht, abgelaufen) wieder verschwindet.

import { botPost, botDelete, CHANNEL, BRAND, BRAND_COLOR } from '@/lib/discord-bot';

// Postet die Reservierungsmeldung. Gibt die Nachrichten-ID zurück (oder null).
export async function postReservationMessage(veh, { name, contact, expiresAt }) {
  const fields = [
    { name: 'Fahrzeug', value: String(veh.model || '—'), inline: true },
    { name: 'Preis', value: Number(veh.price).toLocaleString('de-DE') + ' $', inline: true },
    { name: 'Verkäufer', value: String(veh.seller_name || '—'), inline: true },
    { name: 'Kunde', value: name, inline: true },
    { name: 'Kontakt', value: contact, inline: true },
  ];
  if (expiresAt) fields.push({ name: 'Hinweis', value: 'Reservierung läuft in 24 h automatisch ab', inline: false });
  return botPost(CHANNEL.reservation(), {
    embeds: [
      {
        title: '🏎️ Neue Reservierung',
        color: BRAND_COLOR,
        fields,
        footer: { text: BRAND + ' · Fahrzeughandel' },
        timestamp: new Date().toISOString(),
      },
    ],
    allowed_mentions: { parse: [] },
  });
}

// Entfernt die Reservierungsmeldung (falls vorhanden).
export async function deleteReservationMessage(messageId) {
  await botDelete(CHANNEL.reservation(), messageId);
}
