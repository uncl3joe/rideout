'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { postReservationMessage } from '@/lib/reservation-discord';

// Öffentliche Reservierung (ohne Login). Läuft serverseitig mit vollen
// Rechten, prüft aber streng: nur verfügbare Fahrzeuge, nur Reservierung anlegen
// + Status auf "reserviert" setzen + den Verkäufer benachrichtigen.
export async function reserveVehicle({ vehicleId, name, contact }) {
  name = String(name || '').trim();
  contact = String(contact || '').trim();
  if (!vehicleId || !name || !contact) return { ok: false, error: 'Bitte Name und Kontakt angeben.' };
  if (name.length > 80 || contact.length > 80) return { ok: false, error: 'Eingabe zu lang.' };

  const admin = createAdminClient();
  if (!admin) return { ok: false, error: 'Server ist nicht konfiguriert (Service-Schlüssel fehlt).' };

  const { data: veh } = await admin
    .from('vehicles')
    .select('id, model, price, status, seller_name, reserve_24h')
    .eq('id', vehicleId)
    .single();
  if (!veh) return { ok: false, error: 'Fahrzeug nicht gefunden.' };
  if (veh.status !== 'verfuegbar') return { ok: false, error: 'Dieses Fahrzeug ist leider nicht mehr verfügbar.' };

  // Bei 24h-Fahrzeugen läuft die Reservierung automatisch ab.
  const expiresAt = veh.reserve_24h ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() : null;

  const { data: res, error: e1 } = await admin
    .from('reservations')
    .insert({ vehicle_id: vehicleId, customer_name: name, customer_contact: contact, expires_at: expiresAt })
    .select('id')
    .single();
  if (e1 || !res) return { ok: false, error: 'Reservierung fehlgeschlagen.' };

  await admin.from('vehicles').update({ status: 'reserviert' }).eq('id', vehicleId);

  // Discord-Meldung im Channel KFZ-Reservierungen (über den Bot, optional).
  // Die Nachrichten-ID wird gespeichert, damit die Meldung beim Auflösen oder
  // Ablauf wieder gelöscht werden kann. Schlägt sie fehl, bleibt die Reservierung gültig.
  const mid = await postReservationMessage(veh, { name, contact, expiresAt });
  if (mid) await admin.from('reservations').update({ discord_message_id: mid }).eq('id', res.id);

  return { ok: true, seller: veh.seller_name };
}
