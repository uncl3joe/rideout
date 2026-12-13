import { NextResponse } from 'next/server';
import { cronAuthorized } from '@/lib/cron-auth';
import { syncLatestChangelog, rebuildChangelog } from '@/lib/changelog-discord';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Der Neuaufbau postet alle Einträge nacheinander, das dauert etwa eine Minute.
export const maxDuration = 300;

// Wird von der GitHub-Action „Changelog nach Discord" nach jedem Upload
// aufgerufen und postet den neuesten Eintrag über den Bot (einmal pro Version).
// Mit ?mode=all (Action „Changelog Backfill") wird der Channel neu aufgebaut.
// Geschützt mit CRON_SECRET. Gepostet wird nur, was in der live
// geschalteten CHANGELOG.md steht, nie Text von außen.
export async function POST(req) {
  if (!cronAuthorized(req)) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const mode = new URL(req.url).searchParams.get('mode');
  const r = mode === 'all' ? await rebuildChangelog() : await syncLatestChangelog();
  return NextResponse.json(r, { status: r.ok ? 200 : 500 });
}
