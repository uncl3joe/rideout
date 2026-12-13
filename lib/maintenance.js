// Wartung: Fotos ohne Zuordnung und Logins ohne Mitarbeiterprofil finden und löschen.
// Supabase lässt Dateien nur über die Storage-API löschen, nicht per SQL. Deshalb
// läuft das hier über den Service-Schlüssel (nur aus Server-Actions aufrufen).

const BUCKET = 'vehicles';
const PUBLIC_MARK = '/storage/v1/object/public/' + BUCKET + '/';
const PAGE = 1000;
// Frisch hochgeladene Fotos nie anfassen: Das Formular speichert die Zeile
// erst nach dem Upload, das Foto ist also kurz "ohne Zuordnung".
export const MIN_AGE_MS = 60 * 60 * 1000;

// Objekt-Pfad aus einer öffentlichen Supabase-URL, sonst null (fremde Links).
export function pathFromUrl(url) {
  if (typeof url !== 'string') return null;
  const i = url.indexOf(PUBLIC_MARK);
  if (i < 0) return null;
  let p = url.slice(i + PUBLIC_MARK.length);
  const q = p.indexOf('?');
  if (q >= 0) p = p.slice(0, q);
  try {
    p = decodeURIComponent(p);
  } catch {
    /* Pfad bleibt wie er ist */
  }
  return p || null;
}

// Alle Dateien im Bucket, auch in Unterordnern (Ordner haben keine id).
async function listFiles(admin, prefix = '', depth = 0, out = []) {
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.storage.from(BUCKET).list(prefix, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error('Speicher nicht lesbar: ' + error.message);
    const items = data || [];
    for (const it of items) {
      const full = prefix ? prefix + '/' + it.name : it.name;
      if (!it.id) {
        if (depth < 4) await listFiles(admin, full, depth + 1, out);
      } else {
        out.push({ path: full, size: Number(it.metadata?.size) || 0, created: it.created_at || null });
      }
    }
    if (items.length < PAGE) break;
  }
  return out;
}

// Alle Zeilen einer Tabelle seitenweise lesen. Fehler brechen ab: Wenn nicht
// klar ist, welche Fotos benutzt werden, wird auch nichts gelöscht.
async function selectAll(admin, table, cols) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from(table).select(cols).range(from, from + PAGE - 1);
    if (error) throw new Error(`${table} nicht lesbar: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

async function usedPaths(admin) {
  const used = new Set();
  const sources = [
    ['vehicles', 'image_url'],
    ['auctions', 'image_url'],
    ['trade_listings', 'offer_image, seek_image'],
    ['profiles', 'photo_url'],
  ];
  for (const [table, cols] of sources) {
    for (const row of await selectAll(admin, table, cols)) {
      for (const v of Object.values(row)) {
        const p = pathFromUrl(v);
        if (p) used.add(p);
      }
    }
  }
  return used;
}

async function orphanLogins(admin, selfId) {
  const users = [];
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PAGE });
    if (error) throw new Error('Logins nicht lesbar: ' + error.message);
    const list = data?.users || [];
    users.push(...list);
    if (list.length < PAGE) break;
  }
  const have = new Set((await selectAll(admin, 'profiles', 'id')).map((p) => p.id));
  return users
    .filter((u) => u.id !== selfId && !have.has(u.id))
    .map((u) => ({ id: u.id, email: u.email || '' }));
}

// Findet, was gelöscht würde. Ändert nichts.
export async function scanMaintenance(admin, { selfId = null, now = Date.now() } = {}) {
  const [files, used] = await Promise.all([listFiles(admin), usedPaths(admin)]);
  const images = files.filter((f) => {
    const name = f.path.split('/').pop() || '';
    if (name.startsWith('.')) return false; // Platzhalter von Supabase
    if (used.has(f.path)) return false;
    const t = f.created ? Date.parse(f.created) : NaN;
    return Number.isFinite(t) && now - t >= MIN_AGE_MS;
  });
  const logins = await orphanLogins(admin, selfId);
  return {
    images,
    imageBytes: images.reduce((s, f) => s + f.size, 0),
    keptImages: files.length - images.length,
    logins,
  };
}

// Löscht zuerst die Fotos, dann die Logins (an Logins können Fotos hängen).
// Prüft vorher selbst neu, verlässt sich also nie auf eine alte Vorschau.
export async function runMaintenanceCleanup(admin, opts = {}) {
  const scan = await scanMaintenance(admin, opts);
  const errors = [];
  let imagesDeleted = 0;
  let loginsDeleted = 0;
  const paths = scan.images.map((f) => f.path);
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100);
    const { data, error } = await admin.storage.from(BUCKET).remove(chunk);
    if (error) errors.push('Fotos: ' + error.message);
    else imagesDeleted += Array.isArray(data) ? data.length : chunk.length;
  }
  for (const u of scan.logins) {
    const { error } = await admin.auth.admin.deleteUser(u.id);
    if (error) errors.push(`Login ${u.email || u.id}: ${error.message}`);
    else loginsDeleted++;
  }
  return { ok: errors.length === 0, imagesDeleted, imageBytes: scan.imageBytes, loginsDeleted, errors };
}
