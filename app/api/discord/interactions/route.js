import { NextResponse } from 'next/server';
import { verifyDiscordRequest, handleInteraction } from '@/lib/discord-interactions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Discord schickt hierher jeden Klick auf die Buttons der Regeln-Nachricht.
// Ohne gültige Signatur von Discord gibt es nur 401 (das prüft Discord auch selbst).
export async function POST(req) {
  const raw = await req.text();
  const ok = await verifyDiscordRequest(raw, req.headers.get('x-signature-ed25519'), req.headers.get('x-signature-timestamp'));
  if (!ok) return new NextResponse('invalid request signature', { status: 401 });
  let interaction;
  try {
    interaction = JSON.parse(raw);
  } catch {
    return new NextResponse('bad request', { status: 400 });
  }
  return NextResponse.json(await handleInteraction(interaction));
}
