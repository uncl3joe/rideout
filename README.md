# NOX Customs – Werkstatt-App

Next.js + Supabase. Phase 1: Login, rollenbasierte Oberfläche und das Terminal
(Rechner), das den Katalog aus deiner Supabase-Datenbank lädt und Aufträge speichert.

---

## Umgebungsvariablen (in Vercel → Settings → Environment Variables)

Öffentlich (fürs Frontend):
- **Project URL**  →  `NEXT_PUBLIC_SUPABASE_URL`
- **Publishable / anon** key  →  `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Geheim (nur Server – niemals öffentlich; in Vercel einfach normal eintragen):
- **Secret key** aus Supabase (Settings → API Keys → „Secret keys")  →  `SUPABASE_SERVICE_ROLE_KEY`
  (nötig, um Mitarbeiter-Logins anzulegen/zu löschen)
- **Gemini API-Key** (kostenlos auf https://aistudio.google.com/apikey)  →  `GEMINI_API_KEY`
  (nötig für die KI-Auslesung der Screenshots). Die Modell-Kette ist fest
  eingebaut (wie im Sheet-Rechner, Primär `gemini-3.5-flash-lite`, mit Fallback);
  `GEMINI_MODEL` ist optional, um ein Modell zu erzwingen.

Der anon/publishable-Key darf öffentlich sein – die Row Level Security schützt die Daten.
Die zwei geheimen Keys dürfen das NICHT (keine `NEXT_PUBLIC_`-Präfix).

---

## Variante A: Live ins Web mit Vercel (empfohlen, kein lokales Setup nötig)

1. Projekt auf **github.com** hochladen (neues Repo → „upload files" → den Inhalt
   dieses Ordners reinziehen; `node_modules` nicht nötig).
2. Auf **vercel.com** mit GitHub anmelden → **Add New… → Project** → dein Repo
   importieren.
3. Vor dem Deploy unter **Environment Variables** die zwei Werte von oben eintragen
   (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
4. **Deploy**. Nach ~1 Minute bekommst du eine URL – das ist deine Live-App.

Danach gilt: eine Änderung im Repo = automatisch neues Deploy.

---

## Variante B: Lokal auf dem eigenen PC (zum Testen/Entwickeln)

Voraussetzung: **Node.js 18+** installiert.

```bash
npm install
cp .env.local.example .env.local      # dann die zwei Werte eintragen
npm run dev
```

Läuft dann auf http://localhost:3000

Deployen geht von hier auch direkt: `npx vercel` (führt dich durch den Login).

---

## Login

Einloggen mit der E-Mail + Passwort, die du in Supabase unter
**Authentication → Users** angelegt hast. Rolle/Rechte kommen automatisch aus der
`profiles`-Tabelle (du bist als `inhaber` gesetzt → du siehst alles).

---

## Struktur

```
app/
  layout.js            Grundgerüst + Schriften
  globals.css          Design (Schwarz/Orange/Blau)
  page.js              Startseite: lädt Nutzer, Rolle, Katalog
  login/page.js        Login-Formular
  actions.js           Server-Action: Auftrag sicher speichern
components/
  Shell.js             Topbar + rollenbasierte Navigation
  Terminal.js          Der Rechner (Katalog, Auto-Anpassung, 30% Provision)
lib/supabase/          Datenbank-Anbindung (Browser + Server)
middleware.js          Session + Schutz (ohne Login -> /login)
```

Live und an die echte Datenbank angebunden: Mein Terminal mit KI-Auslesung,
Übersicht (Zeitraum-Umschalter), Statistik, Mitarbeiter (anlegen, Name/Rang
bearbeiten, löschen), Ausgaben, Verträge, Preise & Katalog.

Ebenfalls live: öffentliche Homepage mit Fahrzeughandel (/shop), Aufträge-Tab
mit Bearbeiten/Löschen, Provisions-Abrechnung, Kassenstand, rollenbasierte
Leserechte (Mechaniker/Manager/WL/Inhaber).

---

## Discord-Connector (MCP)

Verwaltet den Discord-Server über Claude. Die MCP-Adresse ist
`/api/discord/mcp`, der Zugang läuft über den Header
`Authorization: Bearer <MCP_SECRET>`. Status und Schlüssel-Generator liegen im
Backend unter dem Tab **Discord** (nur Inhaber).

Neue Umgebungsvariablen (Vercel → Settings → Environment Variables, alle geheim,
ohne `NEXT_PUBLIC_`-Präfix):
- `DISCORD_BOT_TOKEN` – Bot-Token aus dem Discord Developer Portal
- `DISCORD_GUILD_ID` – ID des Discord-Servers
- `MCP_SECRET` – geheimer Schlüssel (min. 24 Zeichen; im Discord-Tab erzeugbar)
- `POST_USERNAME` – optional, Absendername für neu gepostete Nachrichten (Standard „NOX")
- `POST_AVATAR_URL` – optional, Absenderbild für neu gepostete Nachrichten
- `LOG_CHANNEL_ID` – optional, fester Protokoll-Channel (sonst wird `#claude-log` automatisch angelegt)

Nach dem Eintragen der Werte einmal neu deployen (Redeploy), damit sie greifen.

Für Rollen gibt es neben Anlegen und Umbenennen auch `move_roles` (Reihenfolge),
`copy_role_permissions` (Channel-Rechte einer Rolle auf eine andere übernehmen) und
`delete_role` (nur nach ausdrücklicher Bestätigung). Alles landet im Protokoll und
lässt sich rückgängig machen.

---

## Discord-Benachrichtigungen (über den Bot)

Fahrzeughandel, Auktionen, Reservierungen und der Changelog posten ihre Meldungen
über den Bot (`DISCORD_BOT_TOKEN`), nicht mehr über Webhooks:
- Neues Fahrzeug → Channel NOX-Inventory
- Auktion (Start, Erinnerungen, Ende) → Channel NOX-Live-Auctions
- Reservierung → Channel KFZ-Reservierungen
- Neue Version (Eintrag aus der CHANGELOG.md) → Channel Changelogs-Rechner

Die Channel-IDs sind fest hinterlegt und lassen sich bei Bedarf überschreiben
(optional): `DISCORD_SHOP_CHANNEL_ID`, `DISCORD_AUCTION_CHANNEL_ID`,
`DISCORD_RESERVATION_CHANNEL_ID`, `DISCORD_CHANGELOG_CHANNEL_ID`. Die Rollen-Pings
laufen weiter über `DISCORD_SHOP_ROLE_ID` und `DISCORD_AUCTION_ROLE_ID`. Als
Absender erscheint der Bot mit seinem Namen und Bild aus dem Discord Developer Portal.
Links in den Meldungen zeigen auf https://nox-customs.vercel.app (optional per
`SITE_URL` überschreibbar). Die GitHub-Actions rufen dieselbe Adresse auf.

### Changelog

Die GitHub-Action **Changelog nach Discord** (`.github/workflows/changelog.yml`)
startet bei jedem Upload, der die CHANGELOG.md ändert. Sie wartet, bis die neue
Version auf Vercel live ist (höchstens 15 Minuten), und ruft dann
`/api/cron/changelog` auf. Die Website postet den neuesten Eintrag über den Bot,
jede Version nur einmal. Abgesichert ist das mit dem GitHub-Secret `CRON_SECRET`,
das auch der Aufräum-Job nutzt. Falls es einmal nicht geklappt hat: in GitHub unter
Actions → Changelog nach Discord → Run workflow neu starten.

Die Action **Changelog Backfill** (nur von Hand) baut den Channel neu auf: Der Bot
entfernt die bisherigen Changelog-Posts und postet alle Einträge der Reihe nach.

Nicht mehr benötigt: in Vercel `DISCORD_SHOP_WEBHOOK`, `DISCORD_AUCTION_WEBHOOK` und
`DISCORD_WEBHOOK_URL`, in GitHub das Secret `DISCORD_CHANGELOG_WEBHOOK`.

---

## Wartung (nur Inhaber)

Im Backend gibt es den Tab **Wartung**. „Aufräumen" zeigt zuerst eine Vorschau und
löscht dann:
- Fotos im Speicher, die zu keinem Fahrzeug, keiner Auktion, keinem Tausch-Inserat
  und keinem Teamfoto mehr gehören (Fotos, die jünger als eine Stunde sind, bleiben),
- Logins, zu denen es kein Mitarbeiterprofil mehr gibt (der eigene Login bleibt immer).

Fotos lassen sich in Supabase nicht per SQL löschen, deshalb läuft das über die App.

## Neustart als NOX (update20.sql, v46)

`update20.sql` sichert alle Tabellen in den Bereich `backup_roc` (nicht über die
Website erreichbar) und löscht danach alle Arbeitsdaten und alle Benutzer außer
Enzo Spada und Karl Moser. Katalog, Material pro Arbeitsschritt und
Mitarbeiter-Regeln bleiben. Das Skript läuft nur einmal und bricht ohne Änderung ab,
wenn die zwei Inhaber nicht eindeutig gefunden werden. Das Backup kann später mit
`drop schema backup_roc cascade;` gelöscht werden.

## Regeln & Rollen (Discord-Buttons)

Im Discord-Tab postet „Regeln & Rollen posten" die Hausregeln mit Banner
(`public/discord/regeln-rollen.jpg`) und drei Buttons in den Channel Regeln/Rollen:
- **Regeln akzeptieren** gibt die Rolle Bürger/in (wird nie wieder weggenommen),
- **Auktionen** schaltet die Rolle Live-Auktionen an und ab,
- **Fahrzeughandel** schaltet die Rolle Fahrzeughandel an und ab.

Discord schickt jeden Klick an `/api/discord/interactions`. Die Route prüft die
Signatur mit dem öffentlichen Schlüssel der Discord-App (holt ihn selbst von Discord,
optional per `DISCORD_PUBLIC_KEY`). Die Adresse trägt der Knopf beim ersten Posten
selbst bei Discord ein. Text und Buttons stehen in `lib/discord-rules.js`, die
Rollen-IDs in `lib/discord-bot.js`. Gepingt wird nur, wer die jeweilige Rolle hat.

---

## Rollen im Terminal (update21.sql, v48)

Ränge von oben nach unten: Inhaber, Stellv. Inhaber, Werkstattleitung, Autohändler,
Meister, Mechaniker, Azubi, Praktikant. Dazu der Eventmanager als eigener Posten.
Wer was sieht, steht in `lib/roles.js` (Menü und Server-Prüfungen nutzen dieselben Regeln):
- **Inhaber:** alles.
- **Stellv. Inhaber, Werkstattleitung** (Leitungsebene): Terminal, Übersicht, Aufträge,
  Statistik, Mitarbeiter (ansehen), Provisionen, Verträge, Autohandel, Auktion,
  Bieter-Check, Tauschbörse, Team-Seite.
- **Autohändler:** nur Autohandel, Auktion, Bieter-Check, Tauschbörse (und die Regeln).
- **Meister, Mechaniker, Eventmanager:** Terminal, Übersicht, Aufträge, Statistik,
  eigene Provisionen.
- **Azubi, Praktikant:** nur das eigene Terminal (und die Regeln).

`update21.sql` legt die neuen Ränge in der Datenbank an und passt die Datenbank-Regeln an
(Leitungsebene, Team, Zugriff des Autohändlers auf Fahrzeuge, Reservierungen,
Bieter-Kontakte und Foto-Upload). Der alte Wert „manager" bleibt in der Datenbank
stehen, hat aber keine Rechte mehr.
