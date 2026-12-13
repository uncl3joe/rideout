import { createClient } from '@/lib/supabase/server';
import { isHandel, isLeitung } from '@/lib/roles';

// Prüft über die (echte) Session, dass der aufrufende Nutzer Inhaber ist.
// Wird von den geschützten Server-Actions benutzt.
export async function requireInhaber() {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return { error: 'Nicht eingeloggt.' };
  const { data: prof } = await sb.from('profiles').select('role').eq('id', user.id).single();
  if (prof?.role !== 'inhaber') return { error: 'Nur der Inhaber darf das.' };
  return { user };
}

// Prüft nur, dass überhaupt jemand eingeloggt ist, und liefert Rolle + Name mit.
export async function requireUser() {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return { error: 'Nicht eingeloggt.' };
  const { data: prof } = await sb.from('profiles').select('role, name').eq('id', user.id).single();
  return { user, role: prof?.role, name: prof?.name };
}

// Prüft, dass der aufrufende Nutzer auf Leitungsebene ist (Inhaber, Stellv. Inhaber, Werkstattleitung).
export async function requireLeitung() {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return { error: 'Nicht eingeloggt.' };
  const { data: prof } = await sb.from('profiles').select('role').eq('id', user.id).single();
  if (!isLeitung(prof?.role)) {
    return { error: 'Nur die Leitungsebene darf das.' };
  }
  return { user };
}

// Prüft, dass der aufrufende Nutzer im Handel arbeiten darf (Leitungsebene oder Autohändler):
// Autohandel, Auktion, Bieter-Check und Tauschbörse.
export async function requireHandel() {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return { error: 'Nicht eingeloggt.' };
  const { data: prof } = await sb.from('profiles').select('role').eq('id', user.id).single();
  if (!isHandel(prof?.role)) {
    return { error: 'Nur Autohändler und die Leitungsebene dürfen das.' };
  }
  return { user };
}
