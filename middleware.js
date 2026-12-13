import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';

// Erneuert bei jeder Anfrage die Supabase-Session (Cookies) und schützt
// die App: wer nicht eingeloggt ist, landet auf /login.
export async function middleware(request) {
  // Discord- und Zeitplan-Routen prüfen ihre Schlüssel selbst und brauchen
  // keine Session. Das spart Zeit (Discord wartet bei Button-Klicks nur 3 s).
  const p = request.nextUrl.pathname;
  if (p.startsWith('/api/discord') || p.startsWith('/api/cron')) return NextResponse.next();

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isAuthRoute = path === '/login';
  // Öffentlich erreichbar (ohne Login): Startseite, Fahrzeugmarkt, Auktion,
  // Team und Tauschbörse. Nur /intern (das Mitarbeiter-Backend) braucht Login.
  const isPublic =
    isAuthRoute ||
    path === '/' ||
    path === '/shop' ||
    path.startsWith('/shop/') ||
    path === '/auktion' ||
    path.startsWith('/auktion/') ||
    path === '/team' ||
    path.startsWith('/team/') ||
    path === '/tausch' ||
    path.startsWith('/tausch/') ||
    path.startsWith('/api/cron') ||
    path.startsWith('/api/discord');

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }
  if (user && isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = '/intern';
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  // Alles außer statischen Dateien und Bildern.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
