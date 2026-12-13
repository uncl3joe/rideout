'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { requireInhaber } from '@/lib/guards';
import { scanMaintenance, runMaintenanceCleanup } from '@/lib/maintenance';

const NO_KEY = 'Service-Schlüssel fehlt (SUPABASE_SERVICE_ROLE_KEY in Vercel eintragen).';

// Vorschau: was würde "Aufräumen" löschen? Ändert nichts. Nur Inhaber.
export async function previewMaintenance() {
  const chk = await requireInhaber();
  if (chk.error) return { ok: false, error: chk.error };
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: NO_KEY };
  try {
    const s = await scanMaintenance(admin, { selfId: chk.user.id });
    return {
      ok: true,
      images: s.images.length,
      imageBytes: s.imageBytes,
      keptImages: s.keptImages,
      logins: s.logins.map((u) => u.email || u.id),
    };
  } catch (e) {
    return { ok: false, error: e?.message || String(e) };
  }
}

// Löscht Fotos ohne Zuordnung und Logins ohne Profil. Nur Inhaber, nie der eigene Login.
export async function runMaintenance() {
  const chk = await requireInhaber();
  if (chk.error) return { ok: false, error: chk.error };
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: NO_KEY };
  try {
    return await runMaintenanceCleanup(admin, { selfId: chk.user.id });
  } catch (e) {
    return { ok: false, error: e?.message || String(e) };
  }
}
