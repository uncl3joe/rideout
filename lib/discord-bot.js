// Discord-Benachrichtigungen über den Bot (statt Webhooks).
// Postet und löscht Nachrichten in festen Channels mit dem Bot-Token
// (DISCORD_BOT_TOKEN). Der REST-Client kommt aus dem Discord-Connector.

import { api } from '@/lib/discord-connector/discord';

// Feste Channels (Standardwerte), bei Bedarf per Env-Variable überschreibbar.
export const CHANNEL = {
  shop: () => process.env.DISCORD_SHOP_CHANNEL_ID || '1575888801581113411', // NOX-Inventory
  auction: () => process.env.DISCORD_AUCTION_CHANNEL_ID || '1575888801581113412', // NOX-Live-Auctions
  reservation: () => process.env.DISCORD_RESERVATION_CHANNEL_ID || '1575888801581113413', // KFZ-Reservierungen
  changelog: () => process.env.DISCORD_CHANGELOG_CHANNEL_ID || '1575888801782308991', // Changelogs-Rechner
  rules: () => process.env.DISCORD_RULES_CHANNEL_ID || '1575888801581113407', // Regeln & Rollen
};

// Rollen auf dem NOX-Server, fest eingebaut. Die früheren Vercel-Variablen
// DISCORD_SHOP_ROLE_ID und DISCORD_AUCTION_ROLE_ID zeigten noch auf den alten Server.
export const ROLE = {
  buerger: '1575888799656059066', // Bürger/in: bekommt man über „Regeln akzeptieren“
  auction: '1575888799656059063', // Live-Auktionen: Pings zu Auktionen
  shop: '1575888799656059062', // Fahrzeughandel: Pings zu neuen Fahrzeugen
};

export const guildId = () => (process.env.DISCORD_GUILD_ID || '1575888799656059061').trim();

// Markenname für die Footer-Texte der Discord-Nachrichten.
export const BRAND = 'NOX';

// Markenfarbe (NOX-Grün aus dem Logo) für den Farbstreifen der Embeds.
export const BRAND_COLOR = 0x8ee853;

// Öffentliche Adresse der Website für Links in den Meldungen.
// Optional per SITE_URL überschreibbar (ohne Schrägstrich am Ende).
export const siteUrl = () => (process.env.SITE_URL || 'https://nox-customs.vercel.app').trim().replace(/\/+$/, '');

export const hasToken = () => Boolean((process.env.DISCORD_BOT_TOKEN || '').trim());

// Postet eine Nachricht als Bot und gibt die Nachrichten-ID zurück (oder null).
// Benachrichtigungen sind optional: ein Fehler bricht die eigentliche Aktion nie ab.
export async function botPost(channelId, payload) {
  if (!hasToken() || !channelId) return null;
  try {
    const msg = await api(`/channels/${channelId}/messages`, { method: 'POST', body: payload });
    return msg && msg.id ? String(msg.id) : null;
  } catch (e) {
    console.error('Discord-Post fehlgeschlagen:', e?.message || e);
    return null;
  }
}

// Löscht eine Nachricht als Bot. Schon gelöschte Nachrichten (404) sind egal.
// Der Bot darf auch ältere Nachrichten löschen, die früher per Webhook gepostet wurden.
// Gibt true zurück, wenn Discord das Löschen bestätigt hat.
export async function botDelete(channelId, messageId) {
  if (!hasToken() || !channelId || !messageId) return false;
  try {
    await api(`/channels/${channelId}/messages/${messageId}`, { method: 'DELETE' });
    return true;
  } catch {
    /* schon weg oder nicht erreichbar */
    return false;
  }
}
