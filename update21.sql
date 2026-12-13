-- ============================================================
-- NOX Update 21 (v48): neue Rollen
-- ------------------------------------------------------------
-- Neue Ränge: Stellv. Inhaber, Autohändler, Meister, Azubi, Eventmanager.
-- Manager wird nicht mehr vergeben. Der alte Wert bleibt in der Datenbank
-- stehen (Postgres kann Werte aus so einer Liste nicht löschen), hat aber
-- keine Rechte mehr. Aktuell hat ihn niemand.
--
-- Was passiert:
--   1. Die neuen Rollen werden angelegt.
--   2. Leitungsebene = Inhaber, Stellv. Inhaber, Werkstattleitung.
--      Team (Übersicht, Aufträge, Statistik) = Leitungsebene + Meister,
--      Mechaniker, Eventmanager. Azubi und Praktikant wie bisher nur das
--      eigene Terminal.
--   3. Der Autohändler bekommt Zugriff auf Fahrzeuge, Reservierungen,
--      Bieter-Kontakte und Foto-Upload. Sonst nichts.
--
-- Einspielen: Supabase -> SQL Editor -> komplette Datei -> "Run".
-- ZUERST diese Datei, DANACH die ZIP v48 hochladen.
-- Mehrmals laufen ist unkritisch. Es werden keine Daten gelöscht.
-- ============================================================

-- 1) Neue Rollen (sortiert wie die Karriereleiter)
alter type user_role add value if not exists 'azubi' after 'praktikant';
alter type user_role add value if not exists 'meister' after 'mechaniker';
alter type user_role add value if not exists 'autohaendler' before 'manager';
alter type user_role add value if not exists 'stellv_inhaber' before 'inhaber';
alter type user_role add value if not exists 'eventmanager';

-- 2) Wer gehört wohin. Verglichen wird als Text, damit die neuen Rollen
--    schon im selben Lauf funktionieren.

-- Leitungsebene: Inhaber, Stellv. Inhaber, Werkstattleitung
create or replace function is_leitung() returns boolean
  language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p.role::text in ('stellv_inhaber', 'werkstattleitung', 'inhaber')
  );
$$;

-- Team: Leitungsebene + Meister, Mechaniker, Eventmanager
create or replace function is_team() returns boolean
  language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p.role::text in ('mechaniker', 'meister', 'eventmanager', 'stellv_inhaber', 'werkstattleitung', 'inhaber')
  );
$$;

-- Autohändler: nur Autohandel, Auktion, Bieter-Check, Tauschbörse
create or replace function is_autohaendler() returns boolean
  language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p.role::text = 'autohaendler'
  );
$$;

-- 3) Zugriff für den Autohändler, zusätzlich zu den Regeln der Leitungsebene

-- Fahrzeuge anlegen und ändern
drop policy if exists vehicles_write_handel on vehicles;
create policy vehicles_write_handel on vehicles for all to authenticated
  using (is_autohaendler()) with check (is_autohaendler());

-- Reservierungen im Autohandel sehen
drop policy if exists reservations_select_handel on reservations;
create policy reservations_select_handel on reservations for select to authenticated
  using (is_autohaendler());

-- Discord-Namen der Bieter in der Auktion
drop policy if exists bid_contacts_read_handel on bid_contacts;
create policy bid_contacts_read_handel on bid_contacts for select to authenticated
  using (is_autohaendler());

-- Namen fürs Verkäufer-Feld im Autohandel und in der Auktion
drop policy if exists profiles_select_handel on profiles;
create policy profiles_select_handel on profiles for select to authenticated
  using (is_autohaendler());

-- Fotos hochladen, aber nicht in den Ordner der Team-Fotos
drop policy if exists "vehicles_obj_insert_handel" on storage.objects;
create policy "vehicles_obj_insert_handel" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'vehicles'
    and is_autohaendler()
    and coalesce((storage.foldername(name))[1], '') <> 'avatars'
  );

-- ============================================================
-- Ergebnis: Bei "Zu prüfen" sollte "nichts" stehen. Steht dort etwas,
-- schick einen Screenshot, dann passe ich das noch an.
-- ============================================================
select 'Rollen' as bereich, string_agg(e.enumlabel, ', ' order by e.enumsortorder) as stand
  from pg_enum e join pg_type t on t.oid = e.enumtypid
 where t.typname = 'user_role'
union all
select 'Benutzer', coalesce(string_agg(coalesce(name, '?') || ' (' || role::text || ')', ', ' order by name), 'keine')
  from public.profiles
union all
select 'Noch mit Manager', count(*)::text from public.profiles where role::text = 'manager'
union all
select 'Zu prüfen', coalesce(string_agg(x, ', ' order by x), 'nichts')
  from (
    -- Funktionen, die alte Rollennamen fest im Text haben
    select 'Funktion ' || p.proname as x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname not in ('is_leitung', 'is_team', 'is_autohaendler')
       and p.prosrc ~* '(werkstattleitung|''manager''|''mechaniker''|''praktikant'')'
    union all
    -- Datenbank-Regeln, die Rollen direkt abfragen
    select 'Regel ' || tablename || '.' || policyname
      from pg_policies
     where schemaname in ('public', 'storage')
       and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~* '(werkstattleitung|''manager''|''mechaniker''|''praktikant'')'
    union all
    -- Ansichten mit Rollennamen
    select 'Ansicht ' || viewname
      from pg_views
     where schemaname = 'public'
       and definition ~* '(werkstattleitung|''manager''|''mechaniker''|''praktikant'')'
  ) d;
