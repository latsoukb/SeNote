-- SeNote : amis, messagerie et partage de cahiers (édition publique).
-- À exécuter une fois dans Supabase (SQL Editor). Rejouable sans danger.
--
-- Sécurité :
--  • Lecture : chacun ne voit que ses amis, ses messages et ses partages (RLS, « force »).
--  • Écriture : AUCUNE écriture directe pour les clients (anon / authenticated). Tout passe par des
--    fonctions qui lisent l'identité dans auth.uid() — jamais un identifiant envoyé par l'appareil —
--    et vérifient l'amitié, les blocages et les plafonds.
--  • L'adresse e-mail n'est jamais exposée : on la cherche, on ne la renvoie pas.
--  • Fichiers partagés : bucket privé ; seul le destinataire d'un partage prêt peut lire le fichier.

/* ───────────────────────── Profil public ───────────────────────── */

create table if not exists public.public_profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text        not null default 'Utilisateur' check (char_length(display_name) between 1 and 80),
  avatar_url   text        check (avatar_url is null or (char_length(avatar_url) <= 500 and avatar_url ~ '^https://')),
  show_avatar  boolean     not null default true,
  friend_code  text        not null unique check (friend_code ~ '^[A-Z2-9]{8}$'),
  created_at   timestamptz not null default now()
);

create table if not exists public.friendships (
  id           uuid primary key default gen_random_uuid(),
  requester_id uuid        not null references auth.users (id) on delete cascade,
  addressee_id uuid        not null references auth.users (id) on delete cascade,
  status       text        not null default 'pending' check (status in ('pending', 'accepted')),
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  check (requester_id <> addressee_id)
);
create unique index if not exists friendships_pair_idx
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index if not exists friendships_addressee_idx on public.friendships (addressee_id);

create table if not exists public.blocks (
  blocker_id uuid        not null references auth.users (id) on delete cascade,
  blocked_id uuid        not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid        not null references auth.users (id) on delete cascade,
  reported_id uuid        not null references auth.users (id) on delete cascade,
  reason      text        not null check (char_length(reason) between 1 and 500),
  created_at  timestamptz not null default now()
);

create table if not exists public.messages (
  id           uuid primary key default gen_random_uuid(),
  sender_id    uuid        not null references auth.users (id) on delete cascade,
  recipient_id uuid        not null references auth.users (id) on delete cascade,
  body         text        not null check (char_length(body) between 1 and 2000),
  created_at   timestamptz not null default now(),
  read_at      timestamptz,
  check (sender_id <> recipient_id)
);
create index if not exists messages_pair_idx on public.messages (sender_id, recipient_id, created_at desc);
create index if not exists messages_recipient_idx on public.messages (recipient_id, created_at desc);

create table if not exists public.shares (
  id           uuid primary key default gen_random_uuid(),
  sender_id    uuid        not null references auth.users (id) on delete cascade,
  recipient_id uuid        not null references auth.users (id) on delete cascade,
  title        text        not null check (char_length(title) between 1 and 200),
  pages        integer     not null default 0 check (pages between 0 and 5000),
  size_bytes   bigint      not null check (size_bytes between 1 and 26214400),
  file_path    text        not null unique,
  ready        boolean     not null default false,
  status       text        not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  cleaned      boolean     not null default false,
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  expires_at   timestamptz not null default (now() + interval '30 days'),
  check (sender_id <> recipient_id)
);
create index if not exists shares_recipient_idx on public.shares (recipient_id, created_at desc);
create index if not exists shares_sender_idx on public.shares (sender_id, created_at desc);

-- Compteur anti-moissonnage des recherches d'amis.
create table if not exists public.friend_lookups (
  user_id uuid        not null references auth.users (id) on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists friend_lookups_idx on public.friend_lookups (user_id, at desc);

/* ───────────────────────── Droits et RLS ───────────────────────── */

alter table public.public_profiles enable row level security;
alter table public.friendships     enable row level security;
alter table public.blocks          enable row level security;
alter table public.reports         enable row level security;
alter table public.messages        enable row level security;
alter table public.shares          enable row level security;
alter table public.friend_lookups  enable row level security;
alter table public.public_profiles force row level security;
alter table public.friendships     force row level security;
alter table public.blocks          force row level security;
alter table public.reports         force row level security;
alter table public.messages        force row level security;
alter table public.shares          force row level security;
alter table public.friend_lookups  force row level security;

revoke all on public.public_profiles, public.friendships, public.blocks, public.reports,
              public.messages, public.shares, public.friend_lookups from anon, authenticated;
grant select on public.public_profiles, public.friendships, public.blocks, public.messages, public.shares to authenticated;

-- Un profil est visible de son propriétaire et des personnes avec qui il a une demande ou une amitié.
drop policy if exists "profiles_visible" on public.public_profiles;
create policy "profiles_visible" on public.public_profiles for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1 from public.friendships f
      where (f.requester_id = (select auth.uid()) and f.addressee_id = public_profiles.id)
         or (f.addressee_id = (select auth.uid()) and f.requester_id = public_profiles.id)
    )
  );

drop policy if exists "friendships_party" on public.friendships;
create policy "friendships_party" on public.friendships for select to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

drop policy if exists "blocks_own" on public.blocks;
create policy "blocks_own" on public.blocks for select to authenticated
  using (blocker_id = (select auth.uid()));

drop policy if exists "messages_party" on public.messages;
create policy "messages_party" on public.messages for select to authenticated
  using ((select auth.uid()) in (sender_id, recipient_id));

-- Le destinataire ne voit un partage qu'une fois le fichier déposé, et tant qu'il n'a pas expiré.
drop policy if exists "shares_party" on public.shares;
create policy "shares_party" on public.shares for select to authenticated
  using (
    sender_id = (select auth.uid())
    or (recipient_id = (select auth.uid()) and ready and expires_at > now())
  );

/* ───────────────────────── Fonctions internes ───────────────────────── */

create or replace function public._are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.friendships
    where status = 'accepted'
      and ((requester_id = a and addressee_id = b) or (requester_id = b and addressee_id = a))
  );
$$;

create or replace function public._is_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

create or replace function public._make_friend_code() returns text
language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..8 loop
      code := code || substr(alphabet, 1 + floor(random() * 32)::int, 1);
    end loop;
    exit when not exists (select 1 from public.public_profiles where friend_code = code);
  end loop;
  return code;
end;
$$;

/* ───────────────────────── Profil ───────────────────────── */

-- Crée ou met à jour MON profil public (nom et photo du compte Google). Renvoie mon profil.
create or replace function public.ensure_my_profile(p_name text, p_avatar text default null, p_show_avatar boolean default null)
returns public.public_profiles
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  clean_name text := left(btrim(coalesce(p_name, '')), 80);
  clean_avatar text := case when p_avatar ~ '^https://' and char_length(p_avatar) <= 500 then p_avatar else null end;
  result public.public_profiles;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if clean_name = '' then clean_name := 'Utilisateur'; end if;
  insert into public.public_profiles (id, display_name, avatar_url, show_avatar, friend_code)
    values (me, clean_name, clean_avatar, coalesce(p_show_avatar, true), public._make_friend_code())
  on conflict (id) do update set
    display_name = excluded.display_name,
    avatar_url = excluded.avatar_url,
    show_avatar = coalesce(p_show_avatar, public.public_profiles.show_avatar)
  returning * into result;
  return result;
end;
$$;

-- Affiche ou masque ma photo pour mes amis.
create or replace function public.set_avatar_visible(p_visible boolean) returns void
language sql security definer set search_path = public as $$
  update public.public_profiles set show_avatar = p_visible where id = auth.uid();
$$;

-- Nouveau code d'ami (l'ancien cesse de fonctionner).
create or replace function public.regenerate_friend_code() returns text
language plpgsql security definer set search_path = public as $$
declare code text := public._make_friend_code();
begin
  update public.public_profiles set friend_code = code where id = auth.uid();
  return code;
end;
$$;

/* ───────────────────────── Recherche ───────────────────────── */

-- Cherche UNE personne par e-mail ou par code d'ami. Ne renvoie jamais l'e-mail.
create or replace function public.find_user(p_query text)
returns table (id uuid, display_name text, avatar_url text)
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  q text := btrim(coalesce(p_query, ''));
  found uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if char_length(q) < 4 or char_length(q) > 254 then return; end if;
  delete from public.friend_lookups where at < now() - interval '1 day';
  if (select count(*) from public.friend_lookups where user_id = me and at > now() - interval '1 minute') >= 10 then
    raise exception 'rate_limited';
  end if;
  insert into public.friend_lookups (user_id) values (me);

  if position('@' in q) > 0 then
    select u.id into found from auth.users u where lower(u.email) = lower(q) limit 1;
  else
    select p.id into found from public.public_profiles p
      where p.friend_code = upper(regexp_replace(q, '[^A-Za-z0-9]', '', 'g')) limit 1;
  end if;

  if found is null or found = me or public._is_blocked(me, found) then return; end if;
  return query
    select p.id, p.display_name, case when p.show_avatar then p.avatar_url else null end
    from public.public_profiles p where p.id = found;
end;
$$;

/* ───────────────────────── Amis ───────────────────────── */

-- Envoie une demande. Renvoie 'pending' | 'accepted' | 'already_friends'.
create or replace function public.send_request(p_target uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  existing public.friendships;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if p_target is null or p_target = me then raise exception 'invalid_target'; end if;
  if not exists (select 1 from public.public_profiles where id = p_target) then raise exception 'invalid_target'; end if;
  -- Bloqué (dans un sens ou l'autre) : on répond comme si la demande était partie, sans rien créer.
  if public._is_blocked(me, p_target) then return 'pending'; end if;

  select * into existing from public.friendships
    where least(requester_id, addressee_id) = least(me, p_target)
      and greatest(requester_id, addressee_id) = greatest(me, p_target);
  if found then
    if existing.status = 'accepted' then return 'already_friends'; end if;
    if existing.addressee_id = me then
      update public.friendships set status = 'accepted', responded_at = now() where id = existing.id;
      return 'accepted';
    end if;
    return 'pending';
  end if;

  if (select count(*) from public.friendships where status = 'accepted' and me in (requester_id, addressee_id)) >= 200 then
    raise exception 'too_many_friends';
  end if;
  if (select count(*) from public.friendships where status = 'pending' and requester_id = me) >= 50 then
    raise exception 'too_many_requests';
  end if;
  insert into public.friendships (requester_id, addressee_id) values (me, p_target);
  return 'pending';
end;
$$;

-- Accepte ou refuse une demande reçue (un refus l'efface, sans prévenir l'expéditeur).
create or replace function public.respond_request(p_id uuid, p_accept boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  row_ public.friendships;
begin
  select * into row_ from public.friendships where id = p_id and addressee_id = me and status = 'pending';
  if not found then raise exception 'not_found'; end if;
  if p_accept then
    if (select count(*) from public.friendships where status = 'accepted' and me in (requester_id, addressee_id)) >= 200 then
      raise exception 'too_many_friends';
    end if;
    update public.friendships set status = 'accepted', responded_at = now() where id = p_id;
    return 'accepted';
  end if;
  delete from public.friendships where id = p_id;
  return 'declined';
end;
$$;

-- Retire un ami, ou annule une demande envoyée.
create or replace function public.remove_friend(p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.friendships
  where least(requester_id, addressee_id) = least(auth.uid(), p_user)
    and greatest(requester_id, addressee_id) = greatest(auth.uid(), p_user);
$$;

-- Bloque : plus d'amitié, plus de demande, plus de message, dans les deux sens.
create or replace function public.block_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or p_user is null or p_user = me then raise exception 'invalid_target'; end if;
  insert into public.blocks (blocker_id, blocked_id) values (me, p_user) on conflict do nothing;
  delete from public.friendships
  where least(requester_id, addressee_id) = least(me, p_user)
    and greatest(requester_id, addressee_id) = greatest(me, p_user);
end;
$$;

create or replace function public.unblock_user(p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.blocks where blocker_id = auth.uid() and blocked_id = p_user;
$$;

-- Signalement : enregistré pour examen, rien d'automatique.
create or replace function public.report_user(p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or p_user is null or p_user = me then raise exception 'invalid_target'; end if;
  if (select count(*) from public.reports where reporter_id = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'rate_limited';
  end if;
  insert into public.reports (reporter_id, reported_id, reason) values (me, p_user, left(btrim(coalesce(p_reason, '')), 500));
end;
$$;

-- Mes amis et mes demandes, avec nom et photo.
create or replace function public.list_friends()
returns table (friendship_id uuid, user_id uuid, display_name text, avatar_url text, status text, direction text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select f.id,
         p.id,
         p.display_name,
         case when p.show_avatar then p.avatar_url else null end,
         f.status,
         case when f.requester_id = auth.uid() then 'out' else 'in' end,
         f.created_at
  from public.friendships f
  join public.public_profiles p
    on p.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
  where auth.uid() in (f.requester_id, f.addressee_id)
    and not public._is_blocked(auth.uid(), p.id)
  order by lower(p.display_name);
$$;

create or replace function public.list_blocked()
returns table (user_id uuid, display_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name from public.blocks b
  join public.public_profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid();
$$;

/* ───────────────────────── Messages ───────────────────────── */

-- Envoie un message : amis acceptés seulement (un bloqué n'est plus ami).
create or replace function public.send_message(p_to uuid, p_body text) returns public.messages
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  clean text := btrim(coalesce(p_body, ''));
  msg public.messages;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if clean = '' or char_length(clean) > 2000 then raise exception 'invalid_message'; end if;
  if not public._are_friends(me, p_to) or public._is_blocked(me, p_to) then raise exception 'not_allowed'; end if;
  if (select count(*) from public.messages where sender_id = me and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limited';
  end if;
  insert into public.messages (sender_id, recipient_id, body) values (me, p_to, clean) returning * into msg;
  return msg;
end;
$$;

create or replace function public.mark_read(p_from uuid) returns void
language sql security definer set search_path = public as $$
  update public.messages set read_at = now()
  where recipient_id = auth.uid() and sender_id = p_from and read_at is null;
$$;

-- Une ligne par ami avec qui il y a des messages : dernier message et nombre de non lus.
create or replace function public.list_conversations()
returns table (user_id uuid, last_body text, last_at timestamptz, last_from_me boolean, unread integer)
language sql stable security definer set search_path = public as $$
  with mine as (
    select case when sender_id = auth.uid() then recipient_id else sender_id end as other,
           body, created_at, sender_id = auth.uid() as from_me, (recipient_id = auth.uid() and read_at is null) as is_unread
    from public.messages where auth.uid() in (sender_id, recipient_id)
  )
  select m.other,
         (array_agg(m.body order by m.created_at desc))[1],
         max(m.created_at),
         (array_agg(m.from_me order by m.created_at desc))[1],
         count(*) filter (where m.is_unread)::int
  from mine m
  where public._are_friends(auth.uid(), m.other)
  group by m.other
  order by max(m.created_at) desc;
$$;

/* ───────────────────────── Partage de cahiers ───────────────────────── */

-- Réserve un partage et le chemin du fichier. L'expéditeur dépose ensuite le fichier à ce chemin
-- puis appelle mark_share_ready.
create or replace function public.send_share(p_to uuid, p_title text, p_pages integer, p_size bigint)
returns public.shares
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  new_id uuid := gen_random_uuid();
  row_ public.shares;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not public._are_friends(me, p_to) or public._is_blocked(me, p_to) then raise exception 'not_allowed'; end if;
  if p_size is null or p_size < 1 or p_size > 26214400 then raise exception 'too_big'; end if;
  if btrim(coalesce(p_title, '')) = '' then raise exception 'invalid_share'; end if;
  if (select count(*) from public.shares where sender_id = me and status = 'pending' and not cleaned and expires_at > now()) >= 20
     or (select count(*) from public.shares where sender_id = me and recipient_id = p_to and status = 'pending' and not cleaned and expires_at > now()) >= 15 then
    raise exception 'too_many_shares';
  end if;
  insert into public.shares (id, sender_id, recipient_id, title, pages, size_bytes, file_path)
    values (new_id, me, p_to, left(btrim(p_title), 200), greatest(coalesce(p_pages, 0), 0), p_size, me::text || '/' || new_id::text || '.senote')
    returning * into row_;
  return row_;
end;
$$;

-- L'expéditeur confirme que le fichier est déposé : le destinataire peut alors le voir.
create or replace function public.mark_share_ready(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.shares;
begin
  select * into s from public.shares where id = p_id and sender_id = auth.uid() and not ready;
  if not found then raise exception 'not_found'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'shared-notebooks' and name = s.file_path) then
    raise exception 'file_missing';
  end if;
  update public.shares set ready = true where id = p_id;
end;
$$;

-- Le destinataire accepte (après avoir importé le cahier) ou refuse.
create or replace function public.respond_share(p_id uuid, p_accept boolean) returns text
language plpgsql security definer set search_path = public as $$
declare s public.shares;
begin
  select * into s from public.shares
    where id = p_id and recipient_id = auth.uid() and ready and status = 'pending' and expires_at > now();
  if not found then raise exception 'not_found'; end if;
  update public.shares set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now() where id = p_id;
  return case when p_accept then 'accepted' else 'declined' end;
end;
$$;

-- Chemins des fichiers de l'expéditeur à supprimer du stockage (répondus ou périmés).
create or replace function public.shares_to_clean() returns table (id uuid, file_path text)
language sql stable security definer set search_path = public as $$
  select s.id, s.file_path from public.shares s
  where s.sender_id = auth.uid() and not s.cleaned and (s.status <> 'pending' or s.expires_at <= now())
  limit 50;
$$;

create or replace function public.mark_shares_cleaned(p_ids uuid[]) returns void
language sql security definer set search_path = public as $$
  update public.shares set cleaned = true where sender_id = auth.uid() and id = any(p_ids);
$$;

/* ───────────────────────── Stockage des fichiers partagés ───────────────────────── */

insert into storage.buckets (id, name, public, file_size_limit)
  values ('shared-notebooks', 'shared-notebooks', false, 26214400)
  on conflict (id) do update set public = false, file_size_limit = 26214400;

-- Dépôt : seulement au chemin réservé par send_share, dans son propre dossier, avant « prêt ».
drop policy if exists "shared_insert_reserved" on storage.objects;
create policy "shared_insert_reserved" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'shared-notebooks'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.shares s
      where s.file_path = name and s.sender_id = (select auth.uid()) and not s.ready
    )
  );

-- Lecture : l'expéditeur (son dossier) ou le destinataire d'un partage prêt, non expiré, non refusé.
drop policy if exists "shared_select_party" on storage.objects;
create policy "shared_select_party" on storage.objects for select to authenticated
  using (
    bucket_id = 'shared-notebooks'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.shares s
        where s.file_path = name and s.recipient_id = (select auth.uid())
          and s.ready and s.status in ('pending', 'accepted') and s.expires_at > now()
      )
    )
  );

-- Suppression : l'expéditeur (son dossier) ou le destinataire une fois le partage traité.
drop policy if exists "shared_delete_party" on storage.objects;
create policy "shared_delete_party" on storage.objects for delete to authenticated
  using (
    bucket_id = 'shared-notebooks'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.shares s
        where s.file_path = name and s.recipient_id = (select auth.uid()) and s.status in ('accepted', 'declined')
      )
    )
  );

/* ───────────────────────── Droits d'exécution ───────────────────────── */

revoke all on function public._are_friends(uuid, uuid), public._is_blocked(uuid, uuid), public._make_friend_code()
  from public, anon, authenticated;

revoke all on function
  public.ensure_my_profile(text, text, boolean), public.set_avatar_visible(boolean), public.regenerate_friend_code(),
  public.find_user(text), public.send_request(uuid), public.respond_request(uuid, boolean), public.remove_friend(uuid),
  public.block_user(uuid), public.unblock_user(uuid), public.report_user(uuid, text), public.list_friends(),
  public.list_blocked(), public.send_message(uuid, text), public.mark_read(uuid), public.list_conversations(),
  public.send_share(uuid, text, integer, bigint), public.mark_share_ready(uuid), public.respond_share(uuid, boolean),
  public.shares_to_clean(), public.mark_shares_cleaned(uuid[])
  from public, anon;

grant execute on function
  public.ensure_my_profile(text, text, boolean), public.set_avatar_visible(boolean), public.regenerate_friend_code(),
  public.find_user(text), public.send_request(uuid), public.respond_request(uuid, boolean), public.remove_friend(uuid),
  public.block_user(uuid), public.unblock_user(uuid), public.report_user(uuid, text), public.list_friends(),
  public.list_blocked(), public.send_message(uuid, text), public.mark_read(uuid), public.list_conversations(),
  public.send_share(uuid, text, integer, bigint), public.mark_share_ready(uuid), public.respond_share(uuid, boolean),
  public.shares_to_clean(), public.mark_shares_cleaned(uuid[])
  to authenticated;

/* ───────────────────────── Temps réel ───────────────────────── */

-- Les changements de ces tables sont diffusés aux clients, filtrés par la RLS ci-dessus.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['messages', 'friendships', 'shares'] loop
      if not exists (
        select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
