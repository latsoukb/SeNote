-- SeNote : synchronisation des cahiers entre appareils (édition publique).
-- À exécuter dans le SQL Editor de Supabase. Rejouable sans danger.
--
-- Sécurité : chaque utilisateur ne voit que ses lignes (RLS activée ET forcée). L'application ne peut
-- pas écrire directement dans les tables : toute écriture passe par les fonctions ci-dessous, qui
-- utilisent auth.uid() (jamais un identifiant fourni par l'appareil) et vérifient la version vue
-- par l'appareil, pour qu'une modification venue d'un autre appareil ne soit jamais écrasée sans
-- que l'application le sache (elle reçoit « conflict » et garde les deux versions).

-- ── Garde-fou : une table du même nom d'un autre schéma ferait échouer les fonctions plus bas.
do $$
declare
  t text;
  missing text;
begin
  foreach t in array array['notebooks', 'folders'] loop
    if to_regclass('public.' || t) is not null then
      select string_agg(c, ', ') into missing
        from unnest(array['user_id', 'id', 'data', 'client_updated', 'version', 'deleted_at', 'server_updated_at']) as c
       where not exists (
         select 1 from information_schema.columns
          where table_schema = 'public' and table_name = t and column_name = c);
      if missing is not null then
        raise exception 'public.% existe avec un autre schéma (colonnes manquantes : %). Renomme-la (alter table public.% rename to %_old;) puis relance ce script.', t, missing, t, t;
      end if;
    end if;
  end loop;
end;
$$;

-- ── Tables
create table if not exists public.notebooks (
  user_id           uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id                text        not null,
  data              jsonb,                       -- le cahier ; null une fois supprimé définitivement
  trashed           boolean     not null default false,
  trashed_at        bigint,                      -- date de mise à la Corbeille (ms)
  client_updated    bigint      not null default 0, -- date de modification côté appareil (ms)
  version           integer     not null default 1, -- +1 à chaque écriture
  deleted_at        timestamptz,                 -- suppression définitive (trace pour les autres appareils)
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  constraint notebooks_id_len check (char_length(id) between 1 and 100)
);

create table if not exists public.folders (
  user_id           uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id                text        not null,
  data              jsonb,
  trashed           boolean     not null default false,
  trashed_at        bigint,
  client_updated    bigint      not null default 0,
  version           integer     not null default 1,
  deleted_at        timestamptz,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  constraint folders_id_len check (char_length(id) between 1 and 100)
);

create index if not exists notebooks_user_sync on public.notebooks (user_id, server_updated_at);
create index if not exists folders_user_sync on public.folders (user_id, server_updated_at);

-- ── RLS : lecture de ses propres lignes seulement ; aucune écriture directe.
alter table public.notebooks enable row level security;
alter table public.notebooks force row level security;
alter table public.folders enable row level security;
alter table public.folders force row level security;

drop policy if exists "notebooks_select_own" on public.notebooks;
create policy "notebooks_select_own" on public.notebooks
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "folders_select_own" on public.folders;
create policy "folders_select_own" on public.folders
  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.notebooks from anon, authenticated;
revoke all on public.folders from anon, authenticated;
grant select on public.notebooks to authenticated;
grant select on public.folders to authenticated;

-- ── Écriture d'un cahier. p_base = la version vue par l'appareil (0 si le cahier est nouveau).
-- Renvoie (status, version, data, trashed, trashed_at, client_updated, deleted) :
--   'ok'       écrit ; `version` est la nouvelle version
--   'conflict' le serveur a une autre version ; on renvoie la sienne, rien n'est écrit
create or replace function public.push_notebook(
  p_id text, p_data jsonb, p_trashed boolean, p_trashed_at bigint, p_client_updated bigint, p_base integer)
returns table (status text, version integer, data jsonb, trashed boolean, trashed_at bigint, client_updated bigint, deleted boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  r public.notebooks%rowtype;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_id is null or char_length(p_id) not between 1 and 100 then raise exception 'invalid_id'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'invalid_data'; end if;
  if octet_length(p_data::text) > 2500000 then raise exception 'too_large'; end if;

  select * into r from public.notebooks n where n.user_id = v_user and n.id = p_id for update;
  if not found then
    if (select count(*) from public.notebooks n where n.user_id = v_user and n.deleted_at is null) >= 300 then
      raise exception 'limit_reached';
    end if;
    insert into public.notebooks (user_id, id, data, trashed, trashed_at, client_updated, version, server_updated_at)
      values (v_user, p_id, p_data, coalesce(p_trashed, false), p_trashed_at, coalesce(p_client_updated, 0), 1, clock_timestamp());
    return query select 'ok', 1, p_data, coalesce(p_trashed, false), p_trashed_at, coalesce(p_client_updated, 0), false;
    return;
  end if;

  if r.version <> p_base then
    return query select 'conflict', r.version, r.data, r.trashed, r.trashed_at, r.client_updated, (r.deleted_at is not null);
    return;
  end if;

  update public.notebooks n
     set data = p_data, trashed = coalesce(p_trashed, false), trashed_at = p_trashed_at,
         client_updated = coalesce(p_client_updated, 0), version = r.version + 1,
         deleted_at = null, server_updated_at = clock_timestamp()
   where n.user_id = v_user and n.id = p_id;
  return query select 'ok', r.version + 1, p_data, coalesce(p_trashed, false), p_trashed_at, coalesce(p_client_updated, 0), false;
end;
$$;

-- ── Suppression définitive : on vide le contenu et on garde une trace pour que les autres appareils l'apprennent.
create or replace function public.delete_notebook(p_id text, p_base integer)
returns table (status text, version integer, data jsonb, trashed boolean, trashed_at bigint, client_updated bigint, deleted boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  r public.notebooks%rowtype;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into r from public.notebooks n where n.user_id = v_user and n.id = p_id for update;
  if not found then
    return query select 'ok', 0, null::jsonb, false, null::bigint, 0::bigint, true;
    return;
  end if;
  if r.version <> p_base then
    return query select 'conflict', r.version, r.data, r.trashed, r.trashed_at, r.client_updated, (r.deleted_at is not null);
    return;
  end if;
  update public.notebooks n
     set data = null, trashed = false, trashed_at = null, version = r.version + 1,
         deleted_at = clock_timestamp(), server_updated_at = clock_timestamp()
   where n.user_id = v_user and n.id = p_id;
  return query select 'ok', r.version + 1, null::jsonb, false, null::bigint, r.client_updated, true;
end;
$$;

-- ── Dossiers : même principe.
create or replace function public.push_folder(p_id text, p_data jsonb, p_client_updated bigint, p_base integer)
returns table (status text, version integer, data jsonb, trashed boolean, trashed_at bigint, client_updated bigint, deleted boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  r public.folders%rowtype;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_id is null or char_length(p_id) not between 1 and 100 then raise exception 'invalid_id'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or octet_length(p_data::text) > 20000 then raise exception 'invalid_data'; end if;

  select * into r from public.folders f where f.user_id = v_user and f.id = p_id for update;
  if not found then
    if (select count(*) from public.folders f where f.user_id = v_user and f.deleted_at is null) >= 100 then
      raise exception 'limit_reached';
    end if;
    insert into public.folders (user_id, id, data, client_updated, version, server_updated_at)
      values (v_user, p_id, p_data, coalesce(p_client_updated, 0), 1, clock_timestamp());
    return query select 'ok', 1, p_data, false, null::bigint, coalesce(p_client_updated, 0), false;
    return;
  end if;
  if r.version <> p_base then
    return query select 'conflict', r.version, r.data, false, null::bigint, r.client_updated, (r.deleted_at is not null);
    return;
  end if;
  update public.folders f
     set data = p_data, client_updated = coalesce(p_client_updated, 0), version = r.version + 1,
         deleted_at = null, server_updated_at = clock_timestamp()
   where f.user_id = v_user and f.id = p_id;
  return query select 'ok', r.version + 1, p_data, false, null::bigint, coalesce(p_client_updated, 0), false;
end;
$$;

create or replace function public.delete_folder(p_id text, p_base integer)
returns table (status text, version integer, data jsonb, trashed boolean, trashed_at bigint, client_updated bigint, deleted boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  r public.folders%rowtype;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into r from public.folders f where f.user_id = v_user and f.id = p_id for update;
  if not found then
    return query select 'ok', 0, null::jsonb, false, null::bigint, 0::bigint, true;
    return;
  end if;
  if r.version <> p_base then
    return query select 'conflict', r.version, r.data, false, null::bigint, r.client_updated, (r.deleted_at is not null);
    return;
  end if;
  update public.folders f
     set data = null, version = r.version + 1, deleted_at = clock_timestamp(), server_updated_at = clock_timestamp()
   where f.user_id = v_user and f.id = p_id;
  return query select 'ok', r.version + 1, null::jsonb, false, null::bigint, r.client_updated, true;
end;
$$;

revoke all on function public.push_notebook(text, jsonb, boolean, bigint, bigint, integer) from public, anon;
revoke all on function public.delete_notebook(text, integer) from public, anon;
revoke all on function public.push_folder(text, jsonb, bigint, integer) from public, anon;
revoke all on function public.delete_folder(text, integer) from public, anon;
grant execute on function public.push_notebook(text, jsonb, boolean, bigint, bigint, integer) to authenticated;
grant execute on function public.delete_notebook(text, integer) to authenticated;
grant execute on function public.push_folder(text, jsonb, bigint, integer) to authenticated;
grant execute on function public.delete_folder(text, integer) to authenticated;

-- ── Images de pages (PDF importés) : stockage privé, un dossier par utilisateur.
-- Le premier segment du chemin est l'identifiant de l'utilisateur : lui seul lit et écrit dedans.
insert into storage.buckets (id, name, public, file_size_limit)
  values ('senote-images', 'senote-images', false, 52428800)
  on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "senote_images_select_own" on storage.objects;
create policy "senote_images_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'senote-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "senote_images_insert_own" on storage.objects;
create policy "senote_images_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'senote-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "senote_images_update_own" on storage.objects;
create policy "senote_images_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'senote-images' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'senote-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "senote_images_delete_own" on storage.objects;
create policy "senote_images_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'senote-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ── Vérification de la RLS (à lancer avec DEUX comptes de test, A puis B, depuis l'application ou
-- avec « set local role authenticated; set local request.jwt.claims = '{"sub":"<uuid de B>"}' ») :
--   select count(*) from public.notebooks;   -- B ne doit voir que ses propres cahiers (0 si B n'en a pas)
--   select * from public.push_notebook('x', '{}'::jsonb, false, null, 1, 0);   -- écrit chez B seulement
--   insert into public.notebooks (id, data) values ('y', '{}');  -- doit échouer : pas de droit d'écriture directe
