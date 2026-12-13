# NOX Customs – Changelog

Neueste Version oben. v14 und neuer sind exakt dokumentiert, v1 bis v13 sind
die feature-genau rekonstruierte Aufbauphase (Okt/Nov 2026).

## v48 – Neue Rollen
- Neue Ränge im Terminal: Stellv. Inhaber, Autohändler, Meister, Azubi und Eventmanager. Manager wird nicht mehr vergeben.
- Leitungsebene sind Inhaber, Stellv. Inhaber und Werkstattleitung. Der Stellv. Inhaber sieht dasselbe wie die Werkstattleitung. Kassenstand, Ausgaben, Preise & Katalog, Abgleich, Discord, Wartung und das Verwalten der Mitarbeiter bleiben bei den Inhabern.
- Der Autohändler sieht nur Autohandel, Auktion, Bieter-Check und Tauschbörse, dazu die Regeln. Nach dem Login landet er direkt im Autohandel.
- Meister und Eventmanager haben die Rechte vom Mechaniker, der Azubi die vom Praktikanten.
- Team-Seite, Mitarbeiter-Tab (Rang-Auswahl und Rechte-Tabelle) und die Rang-Abzeichen kennen die neuen Ränge. Wer was sehen darf, steht jetzt an einer Stelle (`lib/roles.js`) und gilt für Menü und Server-Prüfungen gleich.
- Beim Bild-Austausch im Handel werden Team-Fotos nie mitgelöscht.
- Discord-Connector: neue Werkzeuge zum Umsortieren von Rollen, zum Übernehmen der Channel-Rechte einer anderen Rolle und zum Löschen einer Rolle, alle mit Rückgängig. Rollen, die die Website braucht (Bürger/in und die Ping-Rollen), löscht er nicht.
- Neues SQL: update21.sql. Zuerst das SQL ausführen, dann die Dateien hochladen.

## v47 – Regeln & Rollen mit Buttons
- Neue Discord-Nachricht „Regeln & Rollen": Hausregeln wie früher (jetzt mit NOX Customs), das neue Banner und drei Buttons. „Regeln akzeptieren" gibt die Rolle Bürger/in, „Auktionen" und „Fahrzeughandel" schalten die Benachrichtigungen an und mit einem weiteren Klick wieder ab. Die Bestätigung sieht nur, wer geklickt hat.
- Im Discord-Tab gibt es dafür den Knopf „Regeln & Rollen posten". Er postet die Nachricht oder aktualisiert sie und trägt beim ersten Mal die Adresse für die Button-Klicks selbst bei Discord ein, ohne Schritt im Developer Portal. Der Status zeigt, ob die Buttons aktiv sind.
- Neue Route `/api/discord/interactions`: nimmt die Klicks von Discord an und prüft jede Anfrage mit der Signatur der Discord-App.
- Pings gehen fest an die NOX-Rollen: neues Fahrzeug an Fahrzeughandel, Auktionen (Start, Erinnerungen, Ende) an Live-Auktionen. Die Vercel-Variablen `DISCORD_SHOP_ROLE_ID` und `DISCORD_AUCTION_ROLE_ID` werden nicht mehr gebraucht.
- Der Discord-Connector zeigt in der Server-Übersicht bei privaten Channels, welche Rollen sie sehen dürfen.
- Discord- und Zeitplan-Routen überspringen die Login-Prüfung. Das macht sie schneller, Discord wartet bei Klicks nur 3 Sekunden.
- Kein SQL nötig.

## v46 – Neustart als NOX Customs
- Neuer Name: Aus „Ride Out Customs" wird überall „NOX Customs", aus „ROC" wird „NOX" (Seitentitel, Startseite, Team, Fahrzeugmarkt, Auktion, Tauschbörse, Login und Terminal). Die Texte selbst sind unverändert.
- Neues Logo, freigestellt, damit das Leuchten auf dem dunklen Hintergrund sauber wirkt. Dazu ein Tab-Symbol im Browser und ein Symbol für den Handy-Homescreen.
- Farben ans Logo angepasst: Neon-Grün statt Orange, Gelb statt Blau, dunkle Schrift auf grünen und gelben Flächen. Der Ton „Orange" der Regel-Karten bleibt orange, damit bestehende Regeln ihre Bedeutung behalten. Discord-Meldungen bekommen einen grünen Farbstreifen.
- Neue Adresse: nox-customs.vercel.app. Links in den Discord-Meldungen und die GitHub-Actions (Aufräum-Job, Changelog) nutzen die neue Adresse, die alte funktioniert weiter.
- Daten-Neustart mit update20.sql: sichert alle Tabellen in den Bereich „backup_roc" und löscht danach alle Arbeitsdaten und alle Benutzer außer Enzo Spada und Karl Moser (beide Inhaber). Katalog, Material pro Arbeitsschritt und Mitarbeiter-Regeln bleiben. Das Skript bricht ab, ohne etwas zu ändern, wenn die zwei nicht eindeutig gefunden werden oder es schon einmal gelaufen ist.
- Neuer Tab „Wartung" (nur Inhaber): „Aufräumen" zeigt erst eine Vorschau und löscht dann Fotos, die zu nichts mehr gehören, und Logins ohne Mitarbeiterprofil. Fotos, die jünger als eine Stunde sind, und der eigene Login bleiben immer.
- Interne Reste umbenannt: Standard-Absender des Connectors „NOX", Paketname nox-customs.
- Neues SQL: update20.sql. Reihenfolge: zuerst die neue Adresse in Vercel eintragen, dann das SQL ausführen, dann die Dateien hochladen.

## v45 – Discord-Meldungen über den Bot statt Webhooks
- Fahrzeughandel, Auktionen, Reservierungen und der Changelog posten ihre Discord-Meldungen jetzt über den Bot (`DISCORD_BOT_TOKEN`) statt über Webhooks.
- Neues Fahrzeug → NOX-Inventory, Auktion (Start, Erinnerungen bei 2 h / 1 h / 15 min, Ende) → NOX-Live-Auctions, Reservierung → KFZ-Reservierungen, neue Version → Changelogs-Rechner.
- Auch das automatische Aufräumen löscht jetzt über den Bot: 30-Minuten-Fenster, Verkauf, Auktionsende, abgelaufene 24h-Reservierungen sowie erledigte oder gelöschte Reservierungen. Der Bot kann dabei auch ältere, noch per Webhook gepostete Meldungen entfernen.
- Changelog: Die GitHub-Action „Changelog nach Discord" wartet nach dem Upload, bis die neue Version auf Vercel live ist. Dann postet die Website den neuesten Eintrag über den Bot, jede Version nur einmal (auch wenn die Action doppelt läuft). Neue Route `/api/cron/changelog`, geschützt mit dem vorhandenen `CRON_SECRET`.
- Die Action „Changelog Backfill" baut den Changelog-Channel bei Bedarf neu auf: alte Changelog-Posts raus, alle Einträge der Reihe nach rein.
- Footer der Meldungen von „Ride Out Customs" auf „NOX" umgestellt.
- Channel-IDs fest hinterlegt, optional per `DISCORD_SHOP_CHANNEL_ID`, `DISCORD_AUCTION_CHANNEL_ID`, `DISCORD_RESERVATION_CHANNEL_ID` und `DISCORD_CHANGELOG_CHANNEL_ID` überschreibbar. Rollen-Pings unverändert.
- Nicht mehr gebraucht: die Vercel-Variablen `DISCORD_SHOP_WEBHOOK`, `DISCORD_AUCTION_WEBHOOK`, `DISCORD_WEBHOOK_URL` und das GitHub-Secret `DISCORD_CHANGELOG_WEBHOOK`.
- Kein SQL nötig.

## v44 – Discord-Connector (MCP) integriert
- Der separate Discord-Connector ist jetzt Teil dieses Repos und Vercel-Projekts, also ein Repo und ein Deployment.
- Neue MCP-Route unter `/api/discord/mcp`. Zugang über den Header `Authorization: Bearer <MCP_SECRET>`. Die Variante mit dem Schlüssel im Pfad wurde weggelassen.
- Status und Schlüssel-Generator liegen jetzt im Backend im neuen Tab „Discord" (nur Inhaber), nicht mehr als öffentliche Startseite.
- Connector-Code liegt in einem eigenen Ordner `lib/discord-connector/`, von TypeScript nach JavaScript portiert, damit das Repo einheitlich JS bleibt. Das Verhalten ist unverändert.
- Neue Abhängigkeiten: `@modelcontextprotocol/sdk` und `zod`. In der `next.config` ist `serverExternalPackages` als `experimental.serverComponentsExternalPackages` übernommen (Schreibweise für Next 14).
- Middleware: `/api/discord` ist ohne Login erreichbar, damit Claude den Connector aufrufen kann. Bestehende Seiten und die bestehenden Discord-Webhooks bleiben unverändert.
- Kein SQL nötig.
- Neue Vercel-Variablen: `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `MCP_SECRET`, optional `POST_USERNAME` und `POST_AVATAR_URL` (und optional `LOG_CHANNEL_ID`).

## v43 – Bieter-Check erweitert + Sperrfunktion
- Neue Sperrliste: IC-Namen, Discord-Namen, IPs und Browser-Kennungen lassen sich sperren. Wer gesperrt ist, kann kein Gebot mehr abgeben (Prüfung serverseitig beim Bieten).
- Die Sperrliste ist direkt im Bieter-Check: manuell sperren, Grund hinterlegen, und jederzeit wieder entsperren. Zusätzlich gibt es überall in der Auswertung „sperren"-Knöpfe direkt neben jedem Namen, Discord, jeder IP und jedem Browser.
- Neue Cluster-Ansicht „Wahrscheinlich dieselbe Person": verbindet Gebote über gleiche IP, gleichen Browser oder gleichen Discord und zeigt, welche IC-Namen, Discords, IPs und Browser zusammengehören. Mit „Gruppe sperren" lassen sich alle Namen und Discords einer Gruppe auf einmal sperren.
- Mehr Infos je Hinweis: Zeitpunkte (erste/letzte Aktivität), Anzahl Auktionen, Gebote und Höchstbetrag.
- Neues komplettes Gebots-Protokoll mit Filter (nach IC-Name, Discord, IP, Browser oder Auktion) und Sperr-Knöpfen pro Zeile.
- Statistik-Leiste oben: Gebote, IC-Namen, Discord, IPs, Browser und Anzahl Sperren auf einen Blick.
- Gesperrte Einträge sind in der ganzen Auswertung rot als „gesperrt" markiert.
- Neues SQL: update19.sql. Zuerst ausführen, dann die Zip hochladen.

## v42 – Tauschbörse (Etappe 2)
- Die Tauschbörse ist jetzt live: jeder Besucher kann ohne Login selbst ein Inserat einstellen (Auto gegen Auto).
- Eingabe: Vorname, Nachname, Telefonnummer (Pflicht), angebotenes Fahrzeug mit Foto, gesuchtes Fahrzeug als Text und optional ein Foto davon. Kontakt läuft über Name und Telefon, kein Discord.
- Fotos werden beim Hochladen automatisch verkleinert (wie im Fahrzeughandel), das hält die Egress-Kosten niedrig.
- Inserate laufen 30 Tage und verschwinden danach automatisch. Die Übersicht zeigt pro Inserat die Restlaufzeit.
- Neuer Backend-Tab „Tauschbörse" (Manager, Werkstattleitung, Inhaber): zeigt alle aktiven Inserate und erlaubt das Entfernen (zur Moderation).
- Design wie der Rest der öffentlichen Seiten (Dark-Look, ROC-Branding), eingereiht ins Menü unter Tauschbörse.
- Neues SQL: update18.sql. Zuerst ausführen, dann die Zip hochladen.

## v41 – Bieter-Check mit IP und Browser-Kennung
- Ab jetzt wird bei jedem neuen Gebot die IP (serverseitig) und eine anonyme Browser-Kennung mitgespeichert.
- Der Bieter-Check erkennt damit zusätzlich „gleiche IP, mehrere IC-Namen" und „gleicher Browser, mehrere IC-Namen", nicht mehr nur über den Discord-Namen.
- Für bereits vorhandene Gebote bleiben IP und Browser-Kennung leer, das greift erst ab jetzt.
- Neues SQL: update17.sql. Zuerst ausführen, dann die Zip hochladen.

## v40 – Bieter-Check
- Neuer Leitungs-Tab „Bieter-Check" bei den Auktionen: findet Auffälligkeiten in den Geboten anhand des Discord-Namens.
- Zeigt, welche Discord-Kontakte unter mehreren verschiedenen IC-Namen geboten haben, und wo in einer Auktion derselbe Kontakt mehrfach geboten hat (Hochtreiben).
- Arbeitet mit den vorhandenen Daten, auch rückwirkend. Kein SQL nötig.
- Eine Erkennung zusätzlich per IP ist auf Wunsch nachrüstbar.

## v39 – Öffentliche Seiten wirklich ohne Login
- Startseite, Team und Tauschbörse sind jetzt ohne Login erreichbar. Vorher wurde man dort auf den Login umgeleitet. Nur das Mitarbeiter-Backend unter /intern braucht weiterhin einen Login.
- Eingeloggte Nutzer, die auf der Login-Seite landen, kommen jetzt direkt ins Backend (/intern) statt auf die öffentliche Startseite.
- Kein SQL nötig, rein Code.

## v38 – Fix: öffentliche Team-Seite zeigt die Mitarbeiter
- Die öffentliche Team-Seite zeigt jetzt korrekt die freigeschalteten Mitarbeiter. Vorher wurden die Daten über einen internen Weg gelesen, der auf einer öffentlichen Seite nicht zuverlässig funktioniert.
- Jetzt liest die Seite über eine schlanke öffentliche Ansicht (nur Name, Rang und Foto der freigeschalteten, aktiven Mitarbeiter), genau wie Shop und Auktion ihre öffentlichen Daten lesen.
- Neues SQL: update16.sql. Zuerst ausführen, dann die Zip hochladen.

## v37 – Öffentliche Startseite & Team-Seite (Etappe 1)
- Neue öffentliche Startseite auf der Hauptadresse: cinematischer Dark-Look mit Navigation (Start, Fahrzeugmarkt, Auktion, Tauschbörse, Team) und „Anmelden" rechts oben, das ins Mitarbeiter-Backend führt.
- Das Mitarbeiter-Backend liegt jetzt unter /intern, der Login leitet dorthin. Öffentlich sind Startseite, Fahrzeugmarkt, Auktion, Team und als Platzhalter die Tauschbörse.
- Neue öffentliche Team-Seite: zeigt die freigeschalteten Mitarbeiter nach Rollen gruppiert (Inhaber, Werkstattleitung, Manager, Mechaniker, Praktikanten), mit Foto oder Initialen.
- Gemeinsame Kopf-Navigation auf allen öffentlichen Seiten, die doppelten Logos auf Shop und Auktion sind dafür raus.
- Neuer Backend-Tab „Team-Seite" (Manager, Werkstattleitung, Inhaber): pro Mitarbeiter ein Haken „auf Team-Seite zeigen" und Foto-Upload (wird automatisch verkleinert). Mitarbeiter selbst laden keine Fotos hoch.
- Die Tauschbörse folgt in Etappe 2.
- Neues SQL: update15.sql. Zuerst ausführen, dann die Zip hochladen.

## v36 – Mitarbeiter-Regeln (Leitfaden)
- Neuer Reiter „Regeln" für jeden Mitarbeiter: der komplette Werkstatt-Leitfaden, jederzeit nachlesbar, im ROC-Look.
- Bestätigungs-Sperre beim Login: wer den Leitfaden in der aktuellen Version noch nicht bestätigt hat, muss ihn einmal mit „Gelesen und verstanden" bestätigen, bevor er weiterarbeiten kann. Gilt automatisch auch für alle bestehenden Mitarbeiter, die müssen sich also einmal neu einloggen und bestätigen.
- Inhaber-Bearbeitung: Titel, Frequenzen, Regeln, Reihenfolge, Hinweis-Boxen und Grundregeln lassen sich direkt im Backend ändern. Beim Speichern kannst du festlegen, dass alle erneut bestätigen müssen.
- Bestätigungs-Protokoll für Inhaber: wer hat die aktuelle Version wann bestätigt und wer ist noch offen.
- Inhaltlich wie besprochen: Tuningbühnen raus, Bestellungen als letzter Punkt, Funk und GPS 23.08 prominent, neue Rechnungs-/Übergabe-Regel, Verhaltensregel zu Privatfahrzeugen, neue Grundregel „kein Streit vor laufender Kundschaft".
- Neues SQL: update14.sql. Zuerst ausführen, dann die Zip hochladen.

## v35 – Uhrzeit & Kennzeichen beim Import behalten
- Beim JSON-Import werden jetzt die echte Uhrzeit (aus dem Export) und das Kennzeichen mitgespeichert. Vorher stand bei importierten Aufträgen überall die Importzeit (z. B. 20:07) statt der echten Auftragszeit, und das Kennzeichen fehlte komplett.
- Terminal und Aufträge zeigen jetzt die echte Auftragszeit, und bei importierten Aufträgen zusätzlich das Kennzeichen.
- Re-Import zieht bestehende Aufträge nach: spielst du denselben Export erneut ein, werden schon importierte Aufträge aktualisiert (Datum, Uhrzeit, Kennzeichen) statt übersprungen, ganz ohne Dubletten.
- Neues SQL: update13.sql. Zuerst ausführen, dann Code hochladen, dann den 7-Tage-Export einmal erneut importieren, damit die bereits importierten Aufträge ihre Zeit und ihr Kennzeichen bekommen.

## v34 – Auftragsliste wieder sauber sortiert
- Die Auftragsliste ist jetzt in jeder Ansicht (Heute, Woche, Monat, Jahr) wieder nach echtem Auftragsdatum und -zeit sortiert, neueste zuerst. Vorher sind die per JSON importierten Aufträge alle nach oben geklumpt, weil sie als Erfassungszeit den Importzeitpunkt getragen haben.
- Innerhalb eines Tages werden Import-Aufträge über die Auftragsnummer (die zeitlich aufsteigt) und Hand- bzw. KI-Einträge über die Erfassungszeit sortiert.
- Kein SQL nötig, rein Code. Wirkt sofort auch auf die schon importierten Aufträge, du musst nichts neu importieren.

## v33 – Werkstatt-Abgleich (JSON-Import als Wahrheit)
- Neuer Reiter „Abgleich" im Backend (nur Inhaber): Du lädst den JSON-Export aus dem Werkstattskript hoch und das System vergleicht ihn mit den Hand-Einträgen der Mechaniker.
- Vor dem Speichern eine Soll-Ist-Vorschau pro Mechaniker in euren vier Spalten (Umsatz, Reingewinn, Provision, Reingewinn n. Prov.): links Ist (eingetragen), daneben Soll (JSON) und die Differenz. Aufklappbar die einzelnen JSON-Aufträge.
- „Eigenleistung" (Nullspiel mit Reingewinn ~0, z. B. eigenes Tuning zum Einkaufspreis) wird automatisch erkannt und getrennt markiert, damit echte vergessene Rechnungen nicht untergehen.
- Entdoppelung über die eindeutige Auftragsnummer: egal wie oft oder überlappend du importierst, jeder Auftrag zählt genau einmal.
- Namens-Zuordnung mit Rückfrage: passt ein Name aus dem Export nicht eindeutig auf ein Profil (Tippfehler, doppelte Leerzeichen), fragt das System nach und merkt sich die Zuordnung.
- Material pro Arbeitsschritt wird aus dem Katalog vorbefüllt, der Rest einmalig nachgetragen. Daraus rechnet sich der echte Reingewinn und die Provision.
- Ab dem Import ist das JSON die Wahrheit: die Hand-Einträge des Zeitraums werden als „ersetzt" markiert und zählen nicht mehr zur Auszahlung (keine Doppelzählung). Übersicht, Provisionen, Kasse, Mitarbeiter und Terminal rechnen entsprechend.
- Neues SQL: update12.sql. Bitte zuerst im Supabase SQL-Editor ausführen, dann die Zip hochladen.

## v32 – Längeres Bild-Cache & Speicher-Aufräumen
- Hochgeladene Bilder werden jetzt 30 Tage im Browser gecacht statt nur 1 Stunde (Supabase-Standard). Wer öfter in Shop oder Auktion schaut, lädt dasselbe Bild damit nur noch einmal statt immer wieder. Das drückt den Cached Egress zusätzlich, weil der genau aus Wiederholungsaufrufen entsteht. Gilt für neue Uploads und für die Optimierungs-Funktion aus v31.
- Beim Löschen eines Fahrzeugs oder einer Auktion wird jetzt auch das zugehörige Foto aus dem Speicher entfernt, keine Karteileichen mehr.
- Beim Foto-Tausch im Autohandel wird das alte Bild ebenfalls gelöscht statt liegen zu lassen.
- Kein SQL nötig, rein Code.

## v31 – Bilder verkleinern & Bandbreite sparen
- Fahrzeug- und Auktionsfotos werden ab jetzt schon beim Hochladen im Browser automatisch verkleinert und komprimiert (längste Kante max 1280px, WebP mit Fallback auf JPEG). Aus mehreren MB werden so meist 100 bis 300 KB. Das senkt den Supabase-Verbrauch (Cached Egress) massiv, der zuletzt das 5-GB-Limit des Free-Plans gesprengt hat.
- Neuer Knopf „Alle Bilder jetzt optimieren" im Autohandel-Tab (nur Leitung): verkleinert einmalig auch alle bereits hochgeladenen Fahrzeug- und Auktionsbilder. Das alte Original wird dabei aus dem Speicher gelöscht, die Seite zeigt am Ende wie viel gespart wurde.
- Die öffentlichen Seiten (/shop und /auktion) laden Fotos jetzt erst, wenn sie ins Bild scrollen (lazy loading). Dadurch zieht ein Seitenaufruf nicht mehr automatisch alle Bilder auf einmal.
- Kein SQL nötig, rein Code. Einfach die Zip hochladen. Danach einmal den Optimieren-Knopf drücken, dann ist das Thema erledigt.

## v30 – Ping-Channels & 48-Stunden-Abholfrist
- Der Auktions- und der Fahrzeughandel-Channel sind jetzt reine Ping-Channels. Es gibt kein dauerhaftes Live-Board und keine Archiv-Nachricht mehr. Jeder Ping (Auktionsstart, Erinnerungen, Auktionsende, neues Fahrzeug) verschwindet automatisch nach spätestens 30 Minuten wieder. Die Live-Ansicht und das Mitbieten laufen weiterhin auf /auktion, der Fahrzeughandel auf /shop.
- Dreifache Absicherung beim Aufräumen: zeitlich (nach 30 Minuten), ablösend (eine neue Erinnerung entfernt die vorherige) und beim Abschluss (verkauft, beendet, erledigt oder gelöscht räumt alle Pings des Objekts auf einmal weg). Dafür gibt es die neue Tabelle discord_pings.
- Auktions-Erinnerungen jetzt dreistufig: rund 2 Stunden, 1 Stunde und 15 Minuten vor Ende (vorher nur 1 Stunde und 15 Minuten). Es steht immer nur die aktuellste im Channel.
- Neue 48-Stunden-Abholfrist: Ist eine Auktion mit Gewinner beendet, zeigt die Auktion im Backend einen Countdown „Abholfrist: noch X Std Y Min". Läuft die Frist ab, färbt sich die Karte rot und zeigt „Abgelaufen, nicht abgeholt". Das Fahrzeug kann dann manuell erneut versteigert werden.
- Die Reservierungs-Meldungen im Reservierungs-Channel bleiben unverändert (sie stehen wie gehabt, bis sie erledigt oder abgelaufen sind).
- Neues SQL: update11.sql (Tabelle discord_pings plus reminder_120-Spalten). Bitte vor dem Upload im Supabase SQL-Editor ausführen.

## v29 – Keine Minus-Provision mehr
- Ist der Reingewinn eines Auftrags null oder negativ (z. B. teures Teil wie Motor- und Leistungstuning), bekommt der Mechaniker jetzt 0 Provision statt einer Minus-Provision. Der Reingewinn selbst bleibt unverändert und darf weiterhin negativ sein, die Werkstatt trägt den Verlust.
- Gilt serverseitig beim Speichern und Nachbearbeiten sowie in der Live-Vorschau im Terminal.
- Bereits gespeicherte Aufträge mit Minus-Provision werden per update10.sql einmalig auf 0 gesetzt.

## v28 – Gebotsschritte dynamisch & Mindestgebot gesperrt
- Die Schnell-Buttons richten sich jetzt nach der Mindesterhöhung der jeweiligen Auktion: ein Button mit genau der Mindesterhöhung, einer mit dem Doppelten (z. B. 30.000 ergibt +30.000 und +60.000). Vorher waren sie fix auf +50K und +100K.
- Im freien Feld lässt sich ein Betrag unter dem Mindestgebot nicht mehr absenden, er wird sofort abgewiesen statt erst vom Server. Eine höhere eigene Zahl geht weiterhin.
- Die Mindest-Erhöhung lässt sich im Backend jetzt ab 1.000 einstellen (vorher waren mindestens 50.000 nötig), damit die kleineren Schritte überhaupt möglich sind.

## v27 – Erinnerungen räumen sich selbst auf
- Sobald die 15-Minuten-Erinnerung kommt, verschwindet die vorherige 1-Stunden-Erinnerung aus dem Channel.
- Sobald die Auktion beendet ist, verschwindet auch die 15-Minuten-Erinnerung. Es steht also immer nur die aktuellste Erinnerung da.
- Wird eine Auktion gelöscht oder auf „Erledigt" gesetzt, werden eventuell noch stehende Erinnerungen ebenfalls entfernt.

## v26 – Auktions-Nachrichten zusammengefasst & Archiv
- Der Start-Ping steckt jetzt in derselben Nachricht wie die Auktion, nicht mehr als zweite Nachricht. Beim Löschen oder Erledigen verschwindet damit alles gemeinsam.
- Beendete Auktionen bleiben jetzt als Archiv im Live-Auktionen-Channel stehen (Gewinner weiterhin ersichtlich) und werden nicht mehr automatisch nach einer Stunde gelöscht.
- Neuer „Erledigt"-Knopf im Backend-Auktions-Tab: damit entfernt der Ersteller eine beendete Auktion aus dem Channel, sobald das Fahrzeug an den Bieter übergeben ist.

## v25 – Discord-Benachrichtigungen für Bürger & Fahrzeughandel
- Die Bürgergruppe wird im Discord jetzt bei jedem Auktionsstart markiert, dann rund 1 Stunde und noch einmal rund 15 Minuten vor Ende erinnert und beim Beenden kurz markiert.
- Neue Fahrzeuge erscheinen jetzt wie eine Auktion als Nachricht im Fahrzeughandel-Channel, mit Bild und Ping an die Fahrzeughandel-Rolle. Beim Verkauf oder Löschen des Fahrzeugs verschwindet die Nachricht wieder aus dem Channel (eigener Webhook, eigene Rolle).
- Der Aufräum-/Erinnerungs-Takt läuft jetzt verlässlich alle 5 Minuten direkt aus der Datenbank (Supabase pg_cron) statt über den schwankenden GitHub-Takt. Dadurch beenden sich Auktionen und laufen Reservierungen auch pünktlicher ab.
- Jede Erinnerung geht nur einmal raus, auch wenn der Job doppelt läuft. Rein additive Änderung, laufende Auktionen bleiben unberührt.

## v24 – Anbieter in der Auktion & erweiterte Übersicht
- In der Live-Auktion steht jetzt der Anbieter dabei, auf der Homepage und in der Discord-Meldung: bei einem Teamfahrzeug der Name des Mitarbeiters, bei einem Kundenfahrzeug der Kundenname.
- Übersicht: die Tabelle „Leistung pro Mechaniker" zeigt jetzt Umsatz, Reingewinn, Provision und Reingewinn nach Provision, sichtbar für alle Rollen.
- Rein additive Änderung, laufende Auktionen laufen ohne Unterbrechung weiter, kein neues SQL nötig.

## v23 – Discord-Aufräumen, Kundenauktionen & Reservierungs-Hinweis
- Beim Anlegen einer Auktion lässt sich jetzt der Anbieter wählen: entweder das Fahrzeug eines Teammitglieds oder ein Kundenfahrzeug (freier Name). Der Anbieter steht bei jeder Auktion im Backend.
- Beendete Auktionen bleiben noch eine Stunde im Live-Auktionen-Channel sichtbar und werden dann automatisch daraus gelöscht.
- Eine im Backend gelöschte Auktion verschwindet sofort aus dem Channel.
- Reservierungs-Meldungen im Discord verschwinden jetzt automatisch, sobald das Fahrzeug im Backend wieder auf „verfügbar" oder „verkauft" gesetzt, die Reservierung gelöscht oder als erledigt markiert wird.
- Beim Reservieren sieht der Kunde jetzt, wenn ein Fahrzeug nur 24 Stunden reserviert wird (bei normalen Reservierungen bleibt es wie bisher).

## v22 – Auktion in Discord & Shop-Feinschliff
- Fahrzeughandel: großer oranger Button oben rechts direkt zu den Live-Auktionen.
- Pro Browser nur noch eine offene Reservierung gleichzeitig, mit Hinweis-Banner.
- Auktion: Mindest-Erhöhung ab 50.000, Schnell-Buttons +50K und +100K (statt +10K).
- Öffentliche Live-Auktion in Discord: eine Nachricht je Auktion, die sich bei jedem Gebot selbst aktualisiert (Höchstgebot, letzte Gebote, Restzeit), plus Nachricht bei Start und Ende.

## v21 – Changelog automatisch nach Discord
- Projekt-Changelog (diese Datei) eingeführt, mit der kompletten Historie.
- Neue Versionen werden ab jetzt automatisch in einen Discord-Channel gepostet.

## v20 – 24-Stunden-Reservierung & Live-Auktion
- Fahrzeuge können als „Reservierung läuft nach 24 h ab" markiert werden. Nach Ablauf wird das Auto automatisch wieder frei, die Reservierung verschwindet und die Discord-Meldung wird gelöscht.
- Neue Live-Auktion mit eigener öffentlicher Seite /auktion: Gebote in Echtzeit, Schnell-Buttons +10K und +50K sowie freies Gebot, 30-Sekunden-Nachfrist nach Ablauf.
- Öffentlich sichtbar nur IC-Name und Gebot, der Discord-Name nur im Backend.
- Backend-Tab Auktion (Leitungsebene): anlegen, Gebote mit Discord-Name einsehen, Gebote streichen, Auktion beenden. Discord-Meldung bei Start und Ende.
- Automatischer Aufräum-Job (alle 15 Minuten) für Reservierungen und Auktionen.

## v19 – Leserechte für das Team
- Übersicht, Aufträge, Statistik und Provisionen sind jetzt für Mechaniker, Manager, Werkstattleitung und Inhaber sichtbar. Praktikant sieht weiterhin nur das Terminal.
- Ausgaben, Reingewinn und Netto in der Übersicht sowie fremde Provisionen sehen nur Manager, WL und Inhaber.
- Der Mechaniker sieht bei den Provisionen nur die eigene Zeile.
- Rechte-Tabelle im Mitarbeiter-Tab vollständig aktualisiert.

## v18 – Sortierung der Aufträge
- Aufträge werden nach dem tatsächlichen Eingangszeitpunkt sortiert (neueste oben), die Uhrzeit wird mit angezeigt.

## v17 – Datum & KI-Erkennung
- Das Datum wird beim Speichern immer frisch genommen, auch wenn der Tab lange offen war (Fix für Aufträge, die scheinbar verschwunden sind).
- KI-Erkennung von Kundenname und Kennzeichen verbessert (Zeichen wie I, L, 1 und O, 0 werden sorgfältiger gelesen).
- Aufträge-Tab mit „Alle anzeigen" und Aktualisieren-Button.

## v16 – Kassenstand & Auftrags-Spalten
- Löschen eines Mitarbeiters gibt die E-Mail wieder frei, der Datensatz bleibt als Platzhalter erhalten.
- Neuer Kassenstand-Tab (nur Inhaber).
- Aufträge mit vier Spalten: Umsatz, Reingewinn, Provision und Reingewinn nach Provision, plus Summenzeile.

## v15 – Rechte, Bearbeiten & Provisionen
- Ausgaben nur noch Inhaber, Verträge nur vom Inhaber bearbeitbar, Löschen überall nur Inhaber.
- Neuer Aufträge-Tab mit Bearbeiten und Löschen.
- Mitarbeiter: Provisionssatz pro Mechaniker, Deaktivieren und Löschen als Platzhalter, Filter für Ehemalige.
- Neuer Provisionen-Tab (Abrechnung pro Kalenderwoche, Bonus, „ausbezahlt", CSV-Export).
- KI schließt jetzt alle Mitarbeiternamen als Kunde oder Kennzeichen aus.
- Mechaniker-Name wird am Auftrag mitgespeichert, damit die Zahlen auch nach dem Löschen stehen bleiben.

## v14 – Bugfixes
- Datums-Bug behoben: Aufträge nach Mitternacht landeten durch UTC am Vortag, jetzt überall lokale Zeit.
- KI nahm den eigenen IC-Namen als Kunde, der Mitarbeitername wird jetzt ausgeschlossen.
- Kompletter Durchgang durch den Code auf weitere Fehler.

## v1–v13 – Aufbauphase (Okt/Nov 2026, rekonstruiert)
- **v1** – Fundament: Supabase-Datenbank mit allen Tabellen, Rechten und den 103 Leistungen, erster Inhaber-Account.
- **v2** – App live: Next.js-App auf Vercel, Login, internes Terminal mit katalogbasierter Berechnung, Aufträge in der Datenbank.
- **v3** – KI-Auslesung der Rechnungs-Screenshots über Google Gemini (gleiche Modell-Kette wie im alten Google-Sheet).
- **v4** – Rollensystem von Praktikant bis Inhaber mit rollenabhängiger Navigation.
- **v5** – Reiche rechte Spalte im Terminal (Heute, Meine Übersicht, Meistverkauft).
- **v6** – Mitarbeiterverwaltung (anlegen, Rang ändern, löschen) und Passwort selbst ändern.
- **v7** – Echtes ROC-Logo in hoher Auflösung in Kopfzeile und Login.
- **v8** – Fahrzeughandel-Backend: Autohandel-Verwaltung mit Foto-Upload.
- **v9** – Öffentlicher Shop unter /shop (ohne Login) mit Reservieren-Button.
- **v10** – Discord-Benachrichtigung bei neuer Reservierung.
- **v11** – Reservierungs-Verwaltung im Backend (erledigt-Haken, löschen).
- **v12** – Screenshot zusammenführen: mehrere Aufnahmen ergänzen die Liste, Doppelte werden erkannt (für lange Rechnungen und HD mit mehreren Seiten).
- **v13** – Zeitraum-Auswahl mit konkreter Kalenderwoche, Monat und Jahr in Übersicht und Statistik.
