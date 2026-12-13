import { NextResponse } from 'next/server';
import { runCleanup } from '@/lib/cleanup';
import { cronAuthorized } from '@/lib/cron-auth';

export const dynamic = 'force-dynamic';

// Der Zeitplan-Job stößt diese Route regelmäßig an (z. B. alle 15 Min über
// die GitHub-Action). Geschützt mit CRON_SECRET, damit sie niemand sonst auslöst.
export async function GET(req) {
  if (!cronAuthorized(req)) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const r = await runCleanup();
  return NextResponse.json(r);
}

export const POST = GET;
