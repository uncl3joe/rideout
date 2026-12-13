import { timingSafeEqual } from 'crypto';

// Prüft den Schlüssel der Automatik-Routen unter /api/cron (CRON_SECRET).
// Erlaubt: ?key=..., Header x-cron-key oder Authorization: Bearer ...
export function cronAuthorized(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const url = new URL(req.url);
  const key =
    url.searchParams.get('key') ||
    req.headers.get('x-cron-key') ||
    (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(String(key || ''));
  const b = Buffer.from(String(secret));
  return a.length === b.length && timingSafeEqual(a, b);
}
