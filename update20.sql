-- ============================================================
-- NOX Update 20 (v46): Neustart als NOX Customs, Backup + Daten löschen
-- ------------------------------------------------------------
-- Was passiert (alles in einem Schritt: bei einem Fehler wird NICHTS geändert):
--   1. Prüft, dass es genau ein Profil "Enzo Spada" und genau ein Profil
--      "Karl Moser" gibt. Sonst Abbruch, es wird nichts gelöscht.
--   2. Sichert ALLE Tabellen in den eigenen Bereich "backup_roc".
--      Die Website zeigt diesen Bereich nicht an. Von den Logins wird nur
--      eine Liste gesichert (E-Mail und Datum), keine Passwörter.
--   3. Leert die Arbeitsdaten: Aufträge, Ausgaben, Verträge,
--      Provisions-Auszahlungen, Fahrzeughandel, Reservierungen, Auktionen,
--      Gebote, Bieter-Check samt Sperrliste, Tauschbörse, Werkstatt-Abgleich
--      (Importe, Namenszuordnungen), Regel-Bestätigungen, Discord-Pings.
--   4. Behält: Katalog (Leistungen, Teile, Preise), Material pro
--      Arbeitsschritt und die Mitarbeiter-Regeln.
--   5. Löscht alle anderen Benutzer (Profile und Logins). Enzo Spada und
--      Karl Moser bleiben und sind danach beide Inhaber.
--
-- Läuft nur einmal: Gibt es "backup_roc" schon, bricht das Skript ab.
-- Fotos lassen sich in Supabase nicht per SQL löschen. Die räumt danach
-- der Knopf im Backend weg (Tab "Wartung" → Aufräumen).
--
-- Einspielen: Supabase -> SQL Editor -> komplette Datei -> "Run".
-- Die Warnung "destructive operation" ist hier erwartet -> bestätigen.
-- ============================================================

do $$
declare
  keep_ids uuid[];
  karl_id  uuid;
  gefunden text;
  t        text;
  todo     text;
  fk       record;
  wipe     text[] := array[
    'order_items', 'orders', 'expenses', 'contracts', 'provision_payouts',
    'rules_acceptances', 'bid_contacts', 'bids', 'bid_bans', 'discord_pings',
    'reservations', 'auctions', 'trade_listings', 'vehicles',
    'script_imports', 'mechanic_aliases'
  ];
begin
  -- 0) Nur einmal ausführen
  if to_regnamespace('backup_roc') is not null then
    raise exception 'Abbruch: Das Backup "backup_roc" gibt es schon, das Skript lief also bereits. Es wurde nichts geändert.';
  end if;

  -- 1) Die zwei Inhaber finden (Groß-/Kleinschreibung und Leerzeichen egal)
  select array_agg(id), string_agg(coalesce(name, '?') || ' (' || coalesce(role::text, '?') || ')', ', ')
    into keep_ids, gefunden
    from public.profiles
   where lower(btrim(name)) in ('enzo spada', 'karl moser');

  if coalesce(array_length(keep_ids, 1), 0) <> 2
     or (select count(distinct lower(btrim(name))) from public.profiles where id = any(keep_ids)) <> 2 then
    raise exception 'Abbruch: Es muss genau ein Profil "Enzo Spada" und genau ein Profil "Karl Moser" geben. Gefunden: %. Es wurde nichts geändert.',
      coalesce(gefunden, 'keines');
  end if;
  select id into karl_id from public.profiles where id = any(keep_ids) and lower(btrim(name)) = 'karl moser';

  -- 2) Backup aller Tabellen
  create schema backup_roc;
  revoke all on schema backup_roc from public;
  for t in select tablename from pg_tables where schemaname = 'public' order by tablename loop
    execute format('create table backup_roc.%I as table public.%I', t, t);
  end loop;
  begin
    create table backup_roc.auth_users as
      select id, email, created_at, last_sign_in_at from auth.users;
  exception when others then
    raise notice 'Login-Liste nicht gesichert: %', sqlerrm;
  end;

  -- 3) Arbeitsdaten leeren (nur Tabellen, die es gibt). Verweist eine hier nicht
  --    genannte Tabelle darauf, bricht TRUNCATE ab und es bleibt alles, wie es war.
  select string_agg(format('public.%I', x), ', ') into todo
    from unnest(wipe) as x
   where to_regclass('public.' || quote_ident(x)) is not null;
  if todo is not null then
    execute 'truncate table ' || todo || ' restart identity';
  end if;

  -- 4) Verweise auf Mitarbeiter, die gleich gelöscht werden, in den Tabellen
  --    lösen, die bleiben (z. B. "angelegt von" im Katalog): leeren, oder
  --    auf Karl umhängen, wenn das Feld nicht leer sein darf.
  for fk in
    select c.conrelid::regclass as tbl, a.attname as col, a.attnotnull as notnull
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f'
       and cardinality(c.conkey) = 1
       and c.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
       and c.conrelid <> 'public.profiles'::regclass
       and c.connamespace = 'public'::regnamespace
  loop
    if fk.notnull then
      execute format('update %s set %I = $1 where %I <> all($2)', fk.tbl, fk.col, fk.col) using karl_id, keep_ids;
    else
      execute format('update %s set %I = null where %I <> all($1)', fk.tbl, fk.col, fk.col) using keep_ids;
    end if;
  end loop;

  -- 5) Alle anderen Profile löschen, Enzo und Karl als Inhaber festhalten
  delete from public.profiles where id <> all(keep_ids);
  update public.profiles set role = 'inhaber', active = true, archived = false
   where id = any(keep_ids)
     and (role::text is distinct from 'inhaber' or active is distinct from true or archived is distinct from false);

  -- 6) Logins der Gelöschten: erst sperren, dann löschen. Klappt das Löschen
  --    hier nicht, erledigt es der Aufräumen-Knopf im Tab "Wartung".
  begin
    update auth.users set banned_until = now() + interval '100 years' where id <> all(keep_ids);
  exception when others then
    raise notice 'Logins nicht gesperrt: %', sqlerrm;
  end;
  begin
    delete from auth.users where id <> all(keep_ids);
  exception when others then
    raise notice 'Logins nicht gelöscht (%), das erledigt der Aufräumen-Knopf.', sqlerrm;
  end;
end
$$;

-- Ergebnis: Bei "Benutzer" sollten nur Enzo Spada und Karl Moser stehen,
-- bei "Logins" eine 2. Steht dort mehr, räumt der Aufräumen-Knopf den Rest weg.
select 'Benutzer' as bereich, string_agg(name || ' (' || role::text || ')', ', ' order by name) as stand from public.profiles
union all select 'Logins', count(*)::text from auth.users
union all select 'Aufträge', count(*)::text from public.orders
union all select 'Fahrzeuge', count(*)::text from public.vehicles
union all select 'Auktionen', count(*)::text from public.auctions
union all select 'Katalog (bleibt)', count(*)::text from public.services
union all select 'Backup-Tabellen in backup_roc', count(*)::text from pg_tables where schemaname = 'backup_roc'
union all select 'Nicht angefasst', coalesce(string_agg(tablename, ', ' order by tablename), 'keine')
  from pg_tables
 where schemaname = 'public'
   and tablename <> all (array[
     'profiles', 'services', 'step_materials', 'rules_doc',
     'order_items', 'orders', 'expenses', 'contracts', 'provision_payouts',
     'rules_acceptances', 'bid_contacts', 'bids', 'bid_bans', 'discord_pings',
     'reservations', 'auctions', 'trade_listings', 'vehicles',
     'script_imports', 'mechanic_aliases'
   ]);
