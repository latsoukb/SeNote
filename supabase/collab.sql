-- SeNote : cahiers partagés en temps réel (édition publique).
-- À exécuter dans Supabase (SQL Editor) APRÈS friends.sql (il utilise ses fonctions d'amitié). Rejouable.
--
-- Principe : un cahier partagé est stocké ÉLÉMENT PAR ÉLÉMENT (une ligne par trait, texte, instrument,
-- page, section) avec un numéro de séquence serveur. Chaque client garde la dernière séquence vue et
-- rattrape les lignes plus récentes ; Realtime prévient dès qu'une ligne change.
--
-- Sécurité :
--  • Lecture : seulement les membres du cahier (RLS « force »). Les noms et photos passent par des fonctions.
--  • Écriture : AUCUNE écriture directe. Tout passe par des fonctions qui lisent l'identité dans auth.uid()
--    et vérifient le rôle À CHAQUE écriture : une révocation est donc immédiate.
--  • Rôles : owner (le créateur), editor (écrit), viewer (lit). Invitations réservées aux amis, à accepter.
--  • Aucune perte : on ne supprime jamais une ligne d'élément (marque « deleted »). Une suppression ne prend
--    pas le pas sur une modification faite entre-temps par quelqu'un d'autre.

create sequence if not exists public.collab_seq;

create table if not exists public.collab_notebooks (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid        not null references auth.users (id) on delete cascade,
  title         text        not null default 'Cahier' check (char_length(title) between 1 and 200),
  cover         text        check (cover is null or char_length(cover) <= 80),
  element_count integer     not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

create table if not exists public.collab_members (
  notebook_id uuid        not null references public.collab_notebooks (id) on delete cascade,
  user_id     uuid        not null references auth.users (id) on delete cascade,
  role        text        not null check (role in ('owner', 'editor', 'viewer')),
  invited_by  uuid        references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (notebook_id, user_id)
);
create index if not exists collab_members_user_idx on public.collab_members (user_id);

create table if not exists public.collab_invites (
  id          uuid primary key default gen_random_uuid(),
  notebook_id uuid        not null references public.collab_notebooks (id) on delete cascade,
  inviter_id  uuid        not null references auth.users (id) on delete cascade,
  invitee_id  uuid        not null references auth.users (id) on delete cascade,
  role        text        not null check (role in ('editor', 'viewer')),
  created_at  timestamptz not null default now(),
  unique (notebook_id, invitee_id)
);
create index if not exists collab_invites_invitee_idx on public.collab_invites (invitee_id);

create table if not exists public.collab_elements (
  notebook_id uuid        not null references public.collab_notebooks (id) on delete cascade,
  kind        text        not null check (kind in ('meta', 'section', 'page', 'stroke', 'text', 'instrument', 'image', 'mask')),
  elem_id     text        not null check (char_length(elem_id) between 1 and 80),
  page_id     text        check (page_id is null or char_length(page_id) <= 80),
  data        jsonb       not null default '{}'::jsonb,
  deleted     boolean     not null default false,
  author      uuid        references auth.users (id) on delete set null,
  ts          bigint      not null default 0,
  seq         bigint      not null default nextval('public.collab_seq'),
  primary key (notebook_id, kind, elem_id)
);
create index if not exists collab_elements_seq_idx on public.collab_elements (notebook_id, seq);

-- Rejouable : met à jour la liste des sortes d'éléments (images et caches ajoutés après la première version).
alter table public.collab_elements drop constraint if exists collab_elements_kind_check;
alter table public.collab_elements add constraint collab_elements_kind_check
  check (kind in ('meta', 'section', 'page', 'stroke', 'text', 'instrument', 'image', 'mask'));

/* ───────────────────────── Fonctions internes ───────────────────────── */

-- Rôle d'un utilisateur dans un cahier (null : pas membre).
create or replace function public._collab_role(nb uuid, u uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.collab_members where notebook_id = nb and user_id = u;
$$;

create or replace function public._collab_can_write(nb uuid, u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.collab_members m
    join public.collab_notebooks n on n.id = m.notebook_id
    where m.notebook_id = nb and m.user_id = u and m.role in ('owner', 'editor') and n.deleted_at is null
  );
$$;

-- Même chose à partir d'un texte (chemins de stockage, canaux) : jamais d'erreur de conversion.
create or replace function public._collab_role_text(nb text, u uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if nb is null or nb !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return null; end if;
  return public._collab_role(nb::uuid, u);
end;
$$;

-- Mon rôle dans un cahier : pour les politiques (jamais le rôle d'un autre : on ne sonde pas les membres).
create or replace function public._collab_my_role(nb uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.collab_members where notebook_id = nb and user_id = auth.uid();
$$;
create or replace function public._collab_my_role_text(nb text) returns text
language sql stable security definer set search_path = public as $$
  select public._collab_role_text(nb, auth.uid());
$$;

/* ───────────────────────── Droits et RLS ───────────────────────── */

alter table public.collab_notebooks enable row level security;
alter table public.collab_members   enable row level security;
alter table public.collab_invites   enable row level security;
alter table public.collab_elements  enable row level security;
alter table public.collab_notebooks force row level security;
alter table public.collab_members   force row level security;
alter table public.collab_invites   force row level security;
alter table public.collab_elements  force row level security;

revoke all on public.collab_notebooks, public.collab_members, public.collab_invites, public.collab_elements
  from anon, authenticated;
grant select on public.collab_notebooks, public.collab_members, public.collab_invites, public.collab_elements to authenticated;

drop policy if exists "collab_notebooks_member" on public.collab_notebooks;
create policy "collab_notebooks_member" on public.collab_notebooks for select to authenticated
  using (public._collab_my_role(id) is not null);

drop policy if exists "collab_members_same_notebook" on public.collab_members;
create policy "collab_members_same_notebook" on public.collab_members for select to authenticated
  using (public._collab_my_role(notebook_id) is not null);

drop policy if exists "collab_invites_party" on public.collab_invites;
create policy "collab_invites_party" on public.collab_invites for select to authenticated
  using ((select auth.uid()) in (inviter_id, invitee_id));

drop policy if exists "collab_elements_member" on public.collab_elements;
create policy "collab_elements_member" on public.collab_elements for select to authenticated
  using (public._collab_my_role(notebook_id) is not null);

/* ───────────────────────── Cahiers ───────────────────────── */

-- Crée un cahier partagé dont je suis le propriétaire. `p_meta` : titre, couverture, réglages du cahier.
create or replace function public.collab_create(p_title text, p_cover text, p_meta jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  new_id uuid := gen_random_uuid();
  clean_title text := left(btrim(coalesce(p_title, '')), 200);
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if clean_title = '' then clean_title := 'Cahier'; end if;
  if (select count(*) from public.collab_notebooks where owner_id = me and deleted_at is null) >= 50 then
    raise exception 'too_many_notebooks';
  end if;
  if jsonb_typeof(coalesce(p_meta, '{}'::jsonb)) <> 'object' or octet_length(coalesce(p_meta, '{}'::jsonb)::text) > 100000 then
    raise exception 'invalid_data';
  end if;
  insert into public.collab_notebooks (id, owner_id, title, cover, element_count)
    values (new_id, me, clean_title, left(p_cover, 80), 1);
  insert into public.collab_members (notebook_id, user_id, role, invited_by) values (new_id, me, 'owner', me);
  insert into public.collab_elements (notebook_id, kind, elem_id, data, author, ts)
    values (new_id, 'meta', 'meta', coalesce(p_meta, '{}'::jsonb), me, (extract(epoch from clock_timestamp()) * 1000)::bigint);
  return new_id;
end;
$$;

-- Écrit un lot d'éléments. Chaque élément : { kind, id, page_id, data, deleted, ts, base }
-- `base` : numéro de séquence de la version que le client avait vue (null pour un nouvel élément).
-- Réponse : une ligne par élément avec `status` = ok | kept | stale | conflict et la ligne du serveur.
create or replace function public.collab_push(p_notebook uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  it jsonb;
  results jsonb := '[]'::jsonb;
  ex public.collab_elements;
  k text; id_ text; pg text; d jsonb; del boolean; t bigint; base_ bigint;
  unseen boolean; st text; row_ public.collab_elements; added integer := 0; meta_title text;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not public._collab_can_write(p_notebook, me) then raise exception 'not_allowed'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 or octet_length(p_items::text) > 4000000 then
    raise exception 'invalid_data';
  end if;

  -- Un envoi à la fois par cahier : les numéros de séquence deviennent visibles dans l'ordre. Sinon un lecteur
  -- pouvait avancer son curseur au-delà d'une ligne pas encore validée, et ne jamais la voir.
  perform pg_advisory_xact_lock(hashtextextended(p_notebook::text, 0));

  for it in select * from jsonb_array_elements(p_items) loop
    k := it ->> 'kind'; id_ := it ->> 'id'; pg := it ->> 'page_id'; d := coalesce(it -> 'data', '{}'::jsonb);
    del := coalesce((it ->> 'deleted')::boolean, false);
    t := coalesce((it ->> 'ts')::bigint, 0);
    base_ := nullif(it ->> 'base', '')::bigint;
    if k is null or id_ is null or char_length(id_) > 80 or jsonb_typeof(d) <> 'object' or octet_length(d::text) > 250000 then
      raise exception 'invalid_data';
    end if;

    select * into ex from public.collab_elements where notebook_id = p_notebook and kind = k and elem_id = id_ for update;
    if not found then
      if (select element_count from public.collab_notebooks where id = p_notebook) + added >= 60000 then
        raise exception 'notebook_full';
      end if;
      insert into public.collab_elements (notebook_id, kind, elem_id, page_id, data, deleted, author, ts)
        values (p_notebook, k, id_, left(pg, 80), d, del, me, t) returning * into row_;
      added := added + 1;
      st := 'ok';
    else
      unseen := base_ is null or ex.seq > base_;
      if ex.author = me or not unseen then
        -- Dernière version vue (ou la mienne) : l'écriture s'applique.
        update public.collab_elements set page_id = left(pg, 80), data = d, deleted = del, author = me, ts = t,
          seq = nextval('public.collab_seq') where notebook_id = p_notebook and kind = k and elem_id = id_ returning * into row_;
        st := 'ok';
      elsif del then
        -- Quelqu'un a modifié depuis : la modification l'emporte sur la suppression.
        row_ := ex;
        st := case when ex.deleted then 'ok' else 'kept' end;
      elsif ex.deleted then
        -- Supprimé entre-temps, mais je l'ai modifié : la modification l'emporte (on ressuscite).
        update public.collab_elements set page_id = left(pg, 80), data = d, deleted = false, author = me, ts = t,
          seq = nextval('public.collab_seq') where notebook_id = p_notebook and kind = k and elem_id = id_ returning * into row_;
        st := 'ok';
      elsif k = 'text' then
        -- Deux modifications d'un même texte : le client garde la sienne comme copie.
        row_ := ex;
        st := 'conflict';
      elsif t >= ex.ts then
        update public.collab_elements set page_id = left(pg, 80), data = d, deleted = false, author = me, ts = t,
          seq = nextval('public.collab_seq') where notebook_id = p_notebook and kind = k and elem_id = id_ returning * into row_;
        st := 'ok';
      else
        row_ := ex;
        st := 'stale';
      end if;
    end if;

    if k = 'meta' and st = 'ok' and not del then
      meta_title := left(btrim(coalesce(d ->> 'title', '')), 200);
      if meta_title <> '' then
        update public.collab_notebooks set title = meta_title, cover = left(d ->> 'cover', 80) where id = p_notebook;
      end if;
    end if;

    results := results || jsonb_build_object(
      'status', st, 'kind', row_.kind, 'id', row_.elem_id, 'page_id', row_.page_id, 'data', row_.data,
      'deleted', row_.deleted, 'author', row_.author, 'ts', row_.ts, 'seq', row_.seq
    );
  end loop;

  update public.collab_notebooks set updated_at = now(), element_count = element_count + added where id = p_notebook;
  return results;
end;
$$;

-- Mes cahiers partagés (y compris supprimés par leur propriétaire, pour que l'app le sache).
create or replace function public.collab_my_notebooks()
returns table (id uuid, title text, cover text, owner_id uuid, owner_name text, role text, updated_at timestamptz,
               deleted boolean, member_count integer)
language sql stable security definer set search_path = public as $$
  select n.id, n.title, n.cover, n.owner_id, p.display_name, m.role, n.updated_at, n.deleted_at is not null,
         (select count(*)::int from public.collab_members x where x.notebook_id = n.id)
  from public.collab_members m
  join public.collab_notebooks n on n.id = m.notebook_id
  left join public.public_profiles p on p.id = n.owner_id
  where m.user_id = auth.uid()
  order by n.updated_at desc;
$$;

-- Les membres d'un cahier, avec nom et photo.
create or replace function public.collab_members_list(p_notebook uuid)
returns table (user_id uuid, display_name text, avatar_url text, role text, is_me boolean)
language sql stable security definer set search_path = public as $$
  select m.user_id, coalesce(p.display_name, 'Utilisateur'), case when p.show_avatar then p.avatar_url end, m.role,
         m.user_id = auth.uid()
  from public.collab_members m
  left join public.public_profiles p on p.id = m.user_id
  where m.notebook_id = p_notebook and public._collab_role(p_notebook, auth.uid()) is not null
  order by (m.role = 'owner') desc, lower(p.display_name);
$$;

-- Invitations en attente que j'ai envoyées pour ce cahier (propriétaire seulement).
create or replace function public.collab_sent_invites(p_notebook uuid)
returns table (id uuid, user_id uuid, display_name text, avatar_url text, role text)
language sql stable security definer set search_path = public as $$
  select i.id, i.invitee_id, coalesce(p.display_name, 'Utilisateur'), case when p.show_avatar then p.avatar_url end, i.role
  from public.collab_invites i
  left join public.public_profiles p on p.id = i.invitee_id
  where i.notebook_id = p_notebook and public._collab_role(p_notebook, auth.uid()) = 'owner';
$$;

/* ───────────────────────── Invitations et droits ───────────────────────── */

-- Invite un ami (ou change le droit d'un membre existant). Propriétaire seulement.
create or replace function public.collab_invite(p_notebook uuid, p_user uuid, p_role text) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if public._collab_role(p_notebook, me) is distinct from 'owner' then raise exception 'not_allowed'; end if;
  if p_role not in ('editor', 'viewer') then raise exception 'invalid_role'; end if;
  if p_user is null or p_user = me then raise exception 'invalid_target'; end if;
  if not public._are_friends(me, p_user) or public._is_blocked(me, p_user) then raise exception 'not_friends'; end if;
  if exists (select 1 from public.collab_notebooks where id = p_notebook and deleted_at is not null) then raise exception 'not_found'; end if;

  if exists (select 1 from public.collab_members where notebook_id = p_notebook and user_id = p_user) then
    update public.collab_members set role = p_role where notebook_id = p_notebook and user_id = p_user;
    return 'updated';
  end if;
  if (select count(*) from public.collab_members where notebook_id = p_notebook)
     + (select count(*) from public.collab_invites where notebook_id = p_notebook and invitee_id <> p_user) >= 8 then
    raise exception 'too_many_members';
  end if;
  insert into public.collab_invites (notebook_id, inviter_id, invitee_id, role) values (p_notebook, me, p_user, p_role)
    on conflict (notebook_id, invitee_id) do update set role = excluded.role, inviter_id = excluded.inviter_id;
  return 'invited';
end;
$$;

create or replace function public.collab_my_invites()
returns table (id uuid, notebook_id uuid, title text, inviter_id uuid, inviter_name text, inviter_avatar text, role text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, i.notebook_id, n.title, i.inviter_id, coalesce(p.display_name, 'Un ami'),
         case when p.show_avatar then p.avatar_url end, i.role, i.created_at
  from public.collab_invites i
  join public.collab_notebooks n on n.id = i.notebook_id and n.deleted_at is null
  left join public.public_profiles p on p.id = i.inviter_id
  where i.invitee_id = auth.uid()
  order by i.created_at desc;
$$;

create or replace function public.collab_respond_invite(p_id uuid, p_accept boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  inv public.collab_invites;
begin
  select * into inv from public.collab_invites where id = p_id and invitee_id = me;
  if not found then raise exception 'not_found'; end if;
  delete from public.collab_invites where id = p_id;
  if not p_accept then return null; end if;
  if exists (select 1 from public.collab_notebooks where id = inv.notebook_id and deleted_at is not null) then
    raise exception 'not_found';
  end if;
  if (select count(*) from public.collab_members where notebook_id = inv.notebook_id) >= 8 then raise exception 'too_many_members'; end if;
  insert into public.collab_members (notebook_id, user_id, role, invited_by) values (inv.notebook_id, me, inv.role, inv.inviter_id)
    on conflict (notebook_id, user_id) do update set role = excluded.role;
  return inv.notebook_id;
end;
$$;

create or replace function public.collab_cancel_invite(p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.collab_invites i
  where i.id = p_id and public._collab_role(i.notebook_id, auth.uid()) = 'owner';
$$;

-- Retire un membre (propriétaire seulement) : effet immédiat sur ses écritures et ses lectures.
create or replace function public.collab_revoke(p_notebook uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public._collab_role(p_notebook, auth.uid()) is distinct from 'owner' then raise exception 'not_allowed'; end if;
  if p_user = auth.uid() then raise exception 'invalid_target'; end if;
  delete from public.collab_members where notebook_id = p_notebook and user_id = p_user and role <> 'owner';
end;
$$;

-- Quitter un cahier partagé (tout membre sauf le propriétaire).
create or replace function public.collab_leave(p_notebook uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.collab_members where notebook_id = p_notebook and user_id = auth.uid() and role <> 'owner';
$$;

-- Le propriétaire met fin au partage : le cahier est marqué supprimé ; les membres en gardent une copie locale.
create or replace function public.collab_delete(p_notebook uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public._collab_role(p_notebook, auth.uid()) is distinct from 'owner' then raise exception 'not_allowed'; end if;
  update public.collab_notebooks set deleted_at = now(), updated_at = now() where id = p_notebook;
  delete from public.collab_invites where notebook_id = p_notebook;
end;
$$;

/* ───────────────────────── Stockage des images ───────────────────────── */

insert into storage.buckets (id, name, public, file_size_limit)
  values ('collab-files', 'collab-files', false, 52428800)
  on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "collab_files_select" on storage.objects;
create policy "collab_files_select" on storage.objects for select to authenticated
  using (bucket_id = 'collab-files' and public._collab_my_role_text((storage.foldername(name))[1]) is not null);

drop policy if exists "collab_files_insert" on storage.objects;
create policy "collab_files_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'collab-files' and public._collab_my_role_text((storage.foldername(name))[1]) in ('owner', 'editor'));

drop policy if exists "collab_files_delete" on storage.objects;
create policy "collab_files_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'collab-files' and public._collab_my_role_text((storage.foldername(name))[1]) = 'owner');

/* ───────────────────────── Droits d'exécution ───────────────────────── */

revoke all on function public._collab_role(uuid, uuid), public._collab_can_write(uuid, uuid), public._collab_role_text(text, uuid)
  from public, anon, authenticated;
revoke all on function public._collab_my_role(uuid), public._collab_my_role_text(text) from public, anon;
-- Les politiques de lecture et de stockage les appellent avec les droits de l'appelant.
grant execute on function public._collab_my_role(uuid), public._collab_my_role_text(text) to authenticated;

revoke all on function
  public.collab_create(text, text, jsonb), public.collab_push(uuid, jsonb), public.collab_my_notebooks(),
  public.collab_members_list(uuid), public.collab_sent_invites(uuid), public.collab_invite(uuid, uuid, text),
  public.collab_my_invites(), public.collab_respond_invite(uuid, boolean), public.collab_cancel_invite(uuid),
  public.collab_revoke(uuid, uuid), public.collab_leave(uuid), public.collab_delete(uuid)
  from public, anon;
grant execute on function
  public.collab_create(text, text, jsonb), public.collab_push(uuid, jsonb), public.collab_my_notebooks(),
  public.collab_members_list(uuid), public.collab_sent_invites(uuid), public.collab_invite(uuid, uuid, text),
  public.collab_my_invites(), public.collab_respond_invite(uuid, boolean), public.collab_cancel_invite(uuid),
  public.collab_revoke(uuid, uuid), public.collab_leave(uuid), public.collab_delete(uuid)
  to authenticated;

/* ───────────────────────── Temps réel et présence ───────────────────────── */

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['collab_elements', 'collab_members', 'collab_notebooks', 'collab_invites'] loop
      if not exists (
        select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- Canal de présence (« qui est dans le cahier ») : privé, réservé aux membres. Nom du canal : collab:<id du cahier>.
create or replace function public._collab_topic_ok(topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select topic like 'collab:%' and public._collab_role_text(substr(topic, 8), auth.uid()) is not null;
$$;
revoke all on function public._collab_topic_ok(text) from public, anon;
grant execute on function public._collab_topic_ok(text) to authenticated;

-- Diffusion « en direct » (le trait pendant qu'on l'écrit) : réservée à qui peut modifier le cahier.
create or replace function public._collab_topic_write(topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select topic like 'collab:%' and coalesce(public._collab_role_text(substr(topic, 8), auth.uid()) in ('owner', 'editor'), false);
$$;
revoke all on function public._collab_topic_write(text) from public, anon;
grant execute on function public._collab_topic_write(text) to authenticated;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "collab_presence_read" on realtime.messages';
    execute 'create policy "collab_presence_read" on realtime.messages for select to authenticated
      using (public._collab_topic_ok((select realtime.topic())))';
    execute 'drop policy if exists "collab_presence_write" on realtime.messages';
    execute 'create policy "collab_presence_write" on realtime.messages for insert to authenticated
      with check (case when extension = ''presence'' then public._collab_topic_ok((select realtime.topic()))
                       else public._collab_topic_write((select realtime.topic())) end)';
    -- Le projet n'accepte que des canaux privés : mes mises à jour et mes amis, à moi seul.
    execute 'drop policy if exists "senote_perso_read" on realtime.messages';
    execute 'create policy "senote_perso_read" on realtime.messages for select to authenticated
      using ((select realtime.topic()) in (''collab-feed:'' || (select auth.uid())::text, ''friends:'' || (select auth.uid())::text))';
  end if;
  -- Une ancienne règle d'accès (collab_channel_*) est restée en production : sans ce droit, son évaluation
  -- échoue et refuse TOUS les canaux (ni présence, ni écriture en direct). Pour un canal actuel elle dit « non ».
  if to_regprocedure('public._collab_channel_ok(text,boolean)') is not null then
    execute 'grant execute on function public._collab_channel_ok(text, boolean) to authenticated';
  end if;
end $$;
