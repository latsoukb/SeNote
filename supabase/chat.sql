-- SeNote : messagerie (nom affiché, présence, accusés, groupes, photos, vocaux, réponses, suppression, recherche).
-- À exécuter APRÈS friends.sql, push.sql, notify.sql, roles.sql et devoirs.sql. Rejouable sans danger.
--
-- Sécurité :
--  • Aucune écriture directe pour les clients : tout passe par des fonctions qui lisent auth.uid().
--  • On n'écrit qu'à un ami accepté, ou dans un groupe dont on est membre.
--  • Dans un groupe, seul le responsable ajoute (ses amis seulement), retire et renomme. Un nouveau
--    membre ne lit pas ce qui s'est dit avant son arrivée.
--  • Photos et vocaux : seau privé `chat-media`, un dossier par expéditeur ; lisibles seulement par ceux
--    qui lisent le message. Effacés avec le message, sinon après 90 jours (place gratuite limitée).
--  • Seul l'auteur supprime son message ; il reste « Message supprimé » pour tous.
--  • La présence n'est visible que des amis, et seulement si l'on montre la sienne.

/* ───────────────────────── Nom affiché ───────────────────────── */

-- Table à part : choisir un nom (même à l'école) ne crée pas de profil public, donc ne rend
-- personne trouvable par e-mail.
create table if not exists public.display_names (
  user_id    uuid        primary key references auth.users (id) on delete cascade,
  name       text        not null check (char_length(name) between 2 and 40),
  changes    integer     not null default 1,
  changed_at timestamptz not null default now()
);
alter table public.display_names enable row level security;
alter table public.display_names force row level security;
revoke all on public.display_names from anon, authenticated;

-- Retire les caractères invisibles (contrôle, sens d'écriture, largeur nulle) qui servent à imiter un autre nom.
create or replace function public._clean_name(p text) returns text
language sql immutable as $$
  select btrim(regexp_replace(
    regexp_replace(coalesce(p, ''), U&'[\0001-\001F\007F-\009F\00AD\200B-\200F\202A-\202E\2060-\2069\FEFF]', '', 'g'),
    '\s+', ' ', 'g'));
$$;

create or replace function public.my_display_name() returns text
language sql stable security definer set search_path = public as $$
  select name from public.display_names where user_id = auth.uid();
$$;

-- Le nom choisi remplace l'ancien partout où il était recopié : profil, classes, demandes, copies, messages, accusés.
create or replace function public._spread_name(p_user uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.public_profiles set display_name = p_name where id = p_user and display_name <> p_name;
  if to_regclass('public.school_class_members') is not null then
    update public.school_class_members set display_name = p_name where user_id = p_user and display_name <> p_name;
  end if;
  if to_regclass('public.school_join_requests') is not null then
    update public.school_join_requests set display_name = p_name where user_id = p_user and display_name <> p_name;
  end if;
  if to_regclass('public.devoir_copies') is not null then
    update public.devoir_copies set student_name = p_name where student_id = p_user and student_name <> p_name;
  end if;
  if to_regclass('public.jokko_account_reads') is not null then
    update public.jokko_account_reads set display_name = p_name where user_id = p_user and display_name <> p_name;
    update public.jokko_messages m set data = m.data || jsonb_build_object('teacherName', p_name)
      from public.jokko_rooms r
     where r.class_id = m.class_id and r.teacher_id = 'sb-' || p_user and m.data ->> 'teacherId' = r.teacher_id
       and m.deleted_at is null and m.data ->> 'teacherName' is distinct from p_name;
  end if;
end;
$$;

create or replace function public.set_display_name(p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  clean text := public._clean_name(p_name);
  old public.display_names;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if char_length(clean) < 2 or char_length(clean) > 40 or position('@' in clean) > 0 then
    raise exception 'invalid_name';
  end if;
  select * into old from public.display_names where user_id = me;
  if found and old.name = clean then return clean; end if;
  if found and old.changed_at > now() - interval '1 day' and old.changes >= 5 then raise exception 'rate_limited'; end if;
  insert into public.display_names as d (user_id, name) values (me, clean)
  on conflict (user_id) do update set
    name = excluded.name,
    changes = case when d.changed_at > now() - interval '1 day' then d.changes + 1 else 1 end,
    changed_at = case when d.changed_at > now() - interval '1 day' then d.changed_at else now() end;
  perform public._spread_name(me, clean);
  return clean;
end;
$$;

-- Le nom choisi l'emporte toujours sur celui de Google ; une adresse e-mail n'est jamais un nom.
create or replace function public._apply_profile_name() returns trigger
language plpgsql security definer set search_path = public as $$
declare chosen text;
begin
  select name into chosen from public.display_names where user_id = new.id;
  if chosen is not null then new.display_name := chosen;
  elsif position('@' in new.display_name) > 0 then new.display_name := 'Utilisateur';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_name on public.public_profiles;
create trigger profiles_name before insert or update on public.public_profiles
  for each row execute function public._apply_profile_name();

create or replace function public._apply_member_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.display_name := coalesce((select name from public.display_names where user_id = new.user_id), new.display_name);
  return new;
end;
$$;
create or replace function public._apply_copy_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.student_name := coalesce((select name from public.display_names where user_id = new.student_id), new.student_name);
  return new;
end;
$$;
do $$
begin
  if to_regclass('public.school_class_members') is not null then
    drop trigger if exists class_members_name on public.school_class_members;
    create trigger class_members_name before insert on public.school_class_members
      for each row execute function public._apply_member_name();
  end if;
  if to_regclass('public.devoir_copies') is not null then
    drop trigger if exists devoir_copies_name on public.devoir_copies;
    create trigger devoir_copies_name before insert on public.devoir_copies
      for each row execute function public._apply_copy_name();
  end if;
end $$;

-- Rattrapage : les noms choisis avant que tout les suive.
select public._spread_name(user_id, name) from public.display_names;

/* ───────────────────────── Présence ───────────────────────── */

create table if not exists public.presence (
  user_id   uuid        primary key references auth.users (id) on delete cascade,
  last_seen timestamptz not null default now(),
  away      boolean     not null default false,
  visible   boolean     not null default true
);
alter table public.presence enable row level security;
alter table public.presence force row level security;
revoke all on public.presence from anon, authenticated;

create or replace function public.ping_presence(p_away boolean default false) returns void
language sql security definer set search_path = public as $$
  insert into public.presence (user_id, away) select auth.uid(), coalesce(p_away, false) where auth.uid() is not null
  on conflict (user_id) do update set last_seen = now(), away = excluded.away;
$$;

create or replace function public.set_presence_visible(p_visible boolean) returns void
language sql security definer set search_path = public as $$
  insert into public.presence (user_id, visible) select auth.uid(), coalesce(p_visible, true) where auth.uid() is not null
  on conflict (user_id) do update set visible = excluded.visible;
$$;

create or replace function public.my_presence_visible() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select visible from public.presence where user_id = auth.uid()), true);
$$;

create or replace function public.friends_presence()
returns table (user_id uuid, online boolean, last_seen timestamptz)
language sql stable security definer set search_path = public as $$
  select p.user_id, not p.away and p.last_seen > now() - interval '70 seconds', p.last_seen
  from public.presence p
  where p.visible and public.my_presence_visible()
    and public._are_friends(auth.uid(), p.user_id) and not public._is_blocked(auth.uid(), p.user_id);
$$;

/* ───────────────────────── Messages à un ami : envoi sans doublon, distribué ───────────────────────── */

alter table public.messages add column if not exists client_id uuid;
alter table public.messages add column if not exists delivered_at timestamptz;
create unique index if not exists messages_client_idx on public.messages (sender_id, client_id);
create index if not exists messages_undelivered_idx on public.messages (recipient_id) where delivered_at is null;

create or replace function public._read_means_delivered() returns trigger
language plpgsql as $$
begin
  if new.read_at is not null and new.delivered_at is null then new.delivered_at := new.read_at; end if;
  return new;
end;
$$;
drop trigger if exists messages_delivered on public.messages;
create trigger messages_delivered before update on public.messages
  for each row execute function public._read_means_delivered();

/* ───────────────────────── Groupes ───────────────────────── */

create table if not exists public.chat_groups (
  id         uuid        primary key default gen_random_uuid(),
  name       text        not null check (char_length(name) between 1 and 60),
  owner_id   uuid        references auth.users (id) on delete set null,
  created_by uuid        references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- `id` seul en clé primaire : le temps réel diffuse la clé d'une ligne supprimée à tous les abonnés.
create table if not exists public.chat_group_members (
  id                uuid        primary key default gen_random_uuid(),
  group_id          uuid        not null references public.chat_groups (id) on delete cascade,
  user_id           uuid        not null references auth.users (id) on delete cascade,
  joined_at         timestamptz not null default now(),
  last_read_at      timestamptz not null default now(),
  last_delivered_at timestamptz not null default now(),
  unique (group_id, user_id)
);
create index if not exists chat_group_members_user_idx on public.chat_group_members (user_id);

create table if not exists public.chat_group_messages (
  id         uuid        primary key default gen_random_uuid(),
  group_id   uuid        not null references public.chat_groups (id) on delete cascade,
  sender_id  uuid        not null references auth.users (id) on delete cascade,
  body       text        not null check (char_length(body) between 1 and 2000),
  client_id  uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists chat_group_messages_client_idx on public.chat_group_messages (sender_id, client_id);
create index if not exists chat_group_messages_thread_idx on public.chat_group_messages (group_id, created_at desc);

alter table public.chat_groups          enable row level security;
alter table public.chat_group_members   enable row level security;
alter table public.chat_group_messages  enable row level security;
alter table public.chat_groups          force row level security;
alter table public.chat_group_members   force row level security;
alter table public.chat_group_messages  force row level security;
revoke all on public.chat_groups, public.chat_group_members, public.chat_group_messages from anon, authenticated;
grant select on public.chat_groups, public.chat_group_members, public.chat_group_messages to authenticated;

-- Depuis quand JE suis dans ce groupe (null : je n'y suis pas). Sans argument d'utilisateur : personne
-- ne peut s'en servir pour savoir qui est dans quel groupe.
create or replace function public._my_group_since(p_group uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select joined_at from public.chat_group_members where group_id = p_group and user_id = auth.uid();
$$;

drop policy if exists "groups_member" on public.chat_groups;
create policy "groups_member" on public.chat_groups for select to authenticated
  using (public._my_group_since(id) is not null);
drop policy if exists "group_members_member" on public.chat_group_members;
create policy "group_members_member" on public.chat_group_members for select to authenticated
  using (public._my_group_since(group_id) is not null);
drop policy if exists "group_messages_member" on public.chat_group_messages;
create policy "group_messages_member" on public.chat_group_messages for select to authenticated
  using (created_at >= public._my_group_since(group_id));

-- Départ, retrait ou compte supprimé : un groupe vide disparaît, sinon il garde un responsable.
create or replace function public._group_after_leave() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.chat_group_members where group_id = old.group_id) then
    delete from public.chat_groups where id = old.group_id;
  else
    update public.chat_groups g set owner_id = (
        select user_id from public.chat_group_members where group_id = g.id order by joined_at, id limit 1)
      where g.id = old.group_id
        and not exists (select 1 from public.chat_group_members m where m.group_id = g.id and m.user_id = g.owner_id);
  end if;
  return old;
end;
$$;
drop trigger if exists group_after_leave on public.chat_group_members;
create trigger group_after_leave after delete on public.chat_group_members
  for each row execute function public._group_after_leave();

create or replace function public._add_members(p_group uuid, p_members uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  u uuid;
begin
  foreach u in array coalesce(p_members, '{}') loop
    if u = me then continue; end if;
    if not public._are_friends(me, u) or public._is_blocked(me, u) then raise exception 'not_allowed'; end if;
    insert into public.chat_group_members (group_id, user_id) values (p_group, u) on conflict (group_id, user_id) do nothing;
  end loop;
  if (select count(*) from public.chat_group_members where group_id = p_group) > 32 then raise exception 'group_full'; end if;
end;
$$;

create or replace function public.create_group(p_name text, p_members uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  clean text := left(public._clean_name(p_name), 60);
  g uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if clean = '' then raise exception 'invalid_name'; end if;
  if coalesce(array_length(p_members, 1), 0) < 1 or array_length(p_members, 1) > 31 then raise exception 'invalid_group'; end if;
  if (select count(*) from public.chat_groups where created_by = me and created_at > now() - interval '1 day') >= 10 then
    raise exception 'rate_limited';
  end if;
  insert into public.chat_groups (name, owner_id, created_by) values (clean, me, me) returning id into g;
  insert into public.chat_group_members (group_id, user_id) values (g, me);
  perform public._add_members(g, p_members);
  return g;
end;
$$;

create or replace function public._require_owner(p_group uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.chat_groups g where g.id = p_group and g.owner_id = auth.uid()) then
    raise exception 'not_allowed';
  end if;
end;
$$;

create or replace function public.add_group_members(p_group uuid, p_members uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_owner(p_group);
  perform public._add_members(p_group, p_members);
end;
$$;

create or replace function public.remove_group_member(p_group uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_owner(p_group);
  if p_user = auth.uid() then raise exception 'invalid_target'; end if;
  delete from public.chat_group_members where group_id = p_group and user_id = p_user;
end;
$$;

create or replace function public.rename_group(p_group uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare clean text := left(public._clean_name(p_name), 60);
begin
  perform public._require_owner(p_group);
  if clean = '' then raise exception 'invalid_name'; end if;
  update public.chat_groups set name = clean where id = p_group;
end;
$$;

create or replace function public.leave_group(p_group uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.chat_group_members where group_id = p_group and user_id = auth.uid();
$$;

/* ───────────────────────── Photos, vocaux, réponses, suppression ───────────────────────── */

-- `body` reste toujours rempli (« Photo », « Message vocal », « Message supprimé ») : la liste des
-- discussions, les notifications et les applications pas encore à jour affichent quelque chose de juste.
do $$
declare t text;
begin
  foreach t in array array['messages', 'chat_group_messages'] loop
    execute format('alter table public.%I add column if not exists kind text not null default ''text''', t);
    execute format('alter table public.%I add column if not exists media_path text', t);
    execute format('alter table public.%I add column if not exists media_w integer', t);
    execute format('alter table public.%I add column if not exists media_h integer', t);
    execute format('alter table public.%I add column if not exists media_seconds integer', t);
    execute format('alter table public.%I add column if not exists reply_to uuid', t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_kind_check');
    execute format('alter table public.%I add constraint %I check (kind in (''text'', ''image'', ''voice'', ''deleted''))', t, t || '_kind_check');
    execute format('create unique index if not exists %I on public.%I (media_path) where media_path is not null', t || '_media_idx', t);
  end loop;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('chat-media', 'chat-media', false, 4194304, array['image/jpeg', 'audio/webm', 'audio/mp4', 'audio/ogg'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Qui lit le message lit son fichier. Un nouveau membre d'un groupe ne voit pas ceux d'avant lui.
create or replace function public.chat_media_read(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(p_name, '/', 1) = auth.uid()::text
    or exists (select 1 from public.messages m where m.media_path = p_name and m.recipient_id = auth.uid())
    or exists (select 1 from public.chat_group_messages x where x.media_path = p_name and x.created_at >= public._my_group_since(x.group_id));
$$;

-- Dépôt : dans mon dossier, un nom de fichier fixe, 60 par jour.
create or replace function public.chat_media_write(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
    and p_name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(jpg|webm|m4a|ogg)$')
    and (select count(*) from storage.objects o
          where o.bucket_id = 'chat-media' and o.name like auth.uid()::text || '/%' and o.created_at > now() - interval '1 day') < 60;
$$;

drop policy if exists "chat_media_select" on storage.objects;
create policy "chat_media_select" on storage.objects for select to authenticated
  using (bucket_id = 'chat-media' and public.chat_media_read(name));
drop policy if exists "chat_media_insert" on storage.objects;
create policy "chat_media_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-media' and public.chat_media_write(name));
drop policy if exists "chat_media_delete" on storage.objects;
create policy "chat_media_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'chat-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Vérifie ce qui accompagne un message : { kind, path, w, h, seconds }. Renvoie les valeurs sûres.
create or replace function public._chat_media(p_extra jsonb, out kind text, out path text, out w integer, out h integer, out seconds integer)
language plpgsql stable security definer set search_path = public as $$
begin
  kind := coalesce(p_extra ->> 'kind', 'text');
  if kind = 'text' then return; end if;
  if kind not in ('image', 'voice') then raise exception 'invalid_message'; end if;
  path := p_extra ->> 'path';
  if path is null or split_part(path, '/', 1) <> auth.uid()::text
     or (kind = 'image') <> (path like '%.jpg')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'chat-media' and o.name = path) then
    raise exception 'file_missing';
  end if;
  w := least(greatest(coalesce((p_extra ->> 'w')::numeric, 1), 1), 4000)::int;
  h := least(greatest(coalesce((p_extra ->> 'h')::numeric, 1), 1), 4000)::int;
  seconds := least(greatest(coalesce((p_extra ->> 'seconds')::numeric, 0), 0), 600)::int;
end;
$$;

create or replace function public._chat_body(p_body text, p_kind text) returns text
language plpgsql immutable as $$
declare clean text := btrim(coalesce(p_body, ''));
begin
  if clean = '' and p_kind = 'image' then return 'Photo'; end if;
  if p_kind = 'voice' then return 'Message vocal'; end if;
  if clean = '' or char_length(clean) > 2000 then raise exception 'invalid_message'; end if;
  return clean;
end;
$$;

-- L'auteur supprime son message pour tous. Renvoie le fichier à effacer du stockage, s'il y en avait un.
create or replace function public.delete_chat_message(p_id uuid, p_is_group boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  old_path text;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if p_is_group then
    select media_path into old_path from public.chat_group_messages where id = p_id and sender_id = me for update;
    if not found then raise exception 'not_allowed'; end if;
    update public.chat_group_messages set kind = 'deleted', body = 'Message supprimé', media_path = null, reply_to = null where id = p_id;
  else
    select media_path into old_path from public.messages where id = p_id and sender_id = me for update;
    if not found then raise exception 'not_allowed'; end if;
    -- `pushed_at` : une notification pas encore partie ne partira plus.
    update public.messages set kind = 'deleted', body = 'Message supprimé', media_path = null, reply_to = null,
                               pushed_at = coalesce(pushed_at, now()) where id = p_id;
  end if;
  return old_path;
end;
$$;

-- Mes fichiers à effacer du stockage : plus cités par un message (envoi abandonné), ou vieux de 90 jours.
create or replace function public.chat_media_to_clean() returns setof text
language sql stable security definer set search_path = public as $$
  select o.name from storage.objects o
   where o.bucket_id = 'chat-media' and o.name like auth.uid()::text || '/%'
     and (o.created_at < now() - interval '90 days'
          or (o.created_at < now() - interval '1 day'
              and not exists (select 1 from public.messages m where m.media_path = o.name)
              and not exists (select 1 from public.chat_group_messages x where x.media_path = o.name)))
   limit 200;
$$;

-- `p_extra` : { kind, path, w, h, seconds, reply_to }. Absent chez les applications plus anciennes.
drop function if exists public.send_group_message(uuid, text, uuid);
create or replace function public.send_group_message(p_group uuid, p_body text, p_client_id uuid default null, p_extra jsonb default null)
returns public.chat_group_messages
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  media record;
  clean text;
  answered uuid := (p_extra ->> 'reply_to')::uuid;
  msg public.chat_group_messages;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if public._my_group_since(p_group) is null then raise exception 'not_in_group'; end if;
  -- Renvoi d'un message déjà reçu (réseau coupé avant la réponse) : le même, pas un second.
  select * into msg from public.chat_group_messages where sender_id = me and client_id = p_client_id;
  if found then return msg; end if;
  select * into media from public._chat_media(p_extra);
  clean := public._chat_body(p_body, media.kind);
  if answered is not null and not exists (
    select 1 from public.chat_group_messages x where x.id = answered and x.group_id = p_group and x.created_at >= public._my_group_since(p_group)
  ) then answered := null; end if;
  if (select count(*) from public.chat_group_messages where sender_id = me and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limited';
  end if;
  insert into public.chat_group_messages (group_id, sender_id, body, client_id, kind, media_path, media_w, media_h, media_seconds, reply_to)
    values (p_group, me, clean, p_client_id, media.kind, media.path, media.w, media.h, media.seconds, answered) returning * into msg;
  update public.chat_group_members set last_read_at = msg.created_at, last_delivered_at = msg.created_at
    where group_id = p_group and user_id = me;
  return msg;
end;
$$;

drop function if exists public.send_chat(uuid, text, uuid);
create or replace function public.send_chat(p_to uuid, p_body text, p_client_id uuid, p_extra jsonb default null) returns public.messages
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  media record;
  clean text;
  answered uuid := (p_extra ->> 'reply_to')::uuid;
  msg public.messages;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not public._are_friends(me, p_to) or public._is_blocked(me, p_to) then raise exception 'not_allowed'; end if;
  select * into msg from public.messages where sender_id = me and client_id = p_client_id;
  if found then return msg; end if;
  select * into media from public._chat_media(p_extra);
  clean := public._chat_body(p_body, media.kind);
  if answered is not null and not exists (
    select 1 from public.messages x where x.id = answered and (x.sender_id, x.recipient_id) in ((me, p_to), (p_to, me))
  ) then answered := null; end if;
  if (select count(*) from public.messages where sender_id = me and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limited';
  end if;
  insert into public.messages (sender_id, recipient_id, body, client_id, kind, media_path, media_w, media_h, media_seconds, reply_to)
    values (me, p_to, clean, p_client_id, media.kind, media.path, media.w, media.h, media.seconds, answered) returning * into msg;
  return msg;
end;
$$;

-- Mon appareil a reçu tout ce qui m'attendait. N'écrit que s'il y a du nouveau.
create or replace function public.mark_delivered() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return; end if;
  update public.messages set delivered_at = now() where recipient_id = me and delivered_at is null;
  update public.chat_group_members m set last_delivered_at = now()
    where m.user_id = me and exists (select 1 from public.chat_group_messages x
      where x.group_id = m.group_id and x.sender_id <> me and x.created_at > m.last_delivered_at);
end;
$$;

create or replace function public.mark_group_read(p_group uuid) returns void
language sql security definer set search_path = public as $$
  update public.chat_group_members m set last_read_at = now(), last_delivered_at = now()
  where m.group_id = p_group and m.user_id = auth.uid()
    and exists (select 1 from public.chat_group_messages x
                 where x.group_id = p_group and x.sender_id <> auth.uid() and x.created_at > m.last_read_at);
$$;

create or replace function public.list_groups()
returns table (id uuid, name text, is_owner boolean, member_count integer, last_body text, last_at timestamptz,
               last_sender uuid, last_sender_name text, unread integer)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.owner_id = auth.uid(),
         (select count(*)::int from public.chat_group_members x where x.group_id = g.id),
         last.body, coalesce(last.created_at, m.joined_at), last.sender_id, p.display_name,
         (select count(*)::int from public.chat_group_messages x
           where x.group_id = g.id and x.sender_id <> auth.uid() and x.created_at > m.last_read_at and x.created_at >= m.joined_at)
  from public.chat_group_members m
  join public.chat_groups g on g.id = m.group_id
  left join lateral (
    select body, created_at, sender_id from public.chat_group_messages x
     where x.group_id = g.id and x.created_at >= m.joined_at order by x.created_at desc limit 1) last on true
  left join public.public_profiles p on p.id = last.sender_id
  where m.user_id = auth.uid()
  order by coalesce(last.created_at, m.joined_at) desc;
$$;

create or replace function public.group_members(p_group uuid)
returns table (user_id uuid, display_name text, avatar_url text, is_owner boolean, joined_at timestamptz,
               last_read_at timestamptz, last_delivered_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.user_id, coalesce(p.display_name, 'Utilisateur'), case when p.show_avatar then p.avatar_url end,
         g.owner_id = m.user_id, m.joined_at, m.last_read_at, m.last_delivered_at
  from public.chat_group_members m
  join public.chat_groups g on g.id = m.group_id
  left join public.public_profiles p on p.id = m.user_id
  where m.group_id = p_group and public._my_group_since(p_group) is not null
  order by (g.owner_id = m.user_id) desc, lower(coalesce(p.display_name, ''));
$$;

/* ───────────────────────── Recherche dans mes messages ───────────────────────── */

create or replace function public.search_messages(p_query text)
returns table (target_id uuid, is_group boolean, message_id uuid, sender_id uuid, body text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  q text := btrim(coalesce(p_query, ''));
  pattern text;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if char_length(q) < 2 or char_length(q) > 100 then return; end if;
  pattern := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
    select * from (
      select case when m.sender_id = me then m.recipient_id else m.sender_id end, false,
             m.id, m.sender_id, m.body, m.created_at
        from public.messages m
       where me in (m.sender_id, m.recipient_id) and m.kind <> 'deleted' and m.body ilike pattern
         and public._are_friends(me, case when m.sender_id = me then m.recipient_id else m.sender_id end)
      union all
      select x.group_id, true, x.id, x.sender_id, x.body, x.created_at
        from public.chat_group_messages x
        join public.chat_group_members gm on gm.group_id = x.group_id and gm.user_id = me
       where x.created_at >= gm.joined_at and x.kind <> 'deleted' and x.body ilike pattern
    ) found
    order by 6 desc limit 40;
end;
$$;

/* ───────────────────────── Notifications des groupes ───────────────────────── */

-- Passe par la file `push_outbox` (notify.sql) : une notification par groupe, remplacée à chaque message.
create or replace function public._push_group_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  u uuid;
  title text;
  line text;
begin
  select name into title from public.chat_groups where id = new.group_id;
  line := coalesce((select display_name from public.public_profiles where id = new.sender_id), 'Un membre')
          || ' : ' || left(new.body, 200);
  for u in select user_id from public.chat_group_members where group_id = new.group_id and user_id <> new.sender_id loop
    perform public._notify(u, 'group', title, line, 'group:' || new.group_id, 'view=friends&group=' || new.group_id);
  end loop;
  return new;
exception when others then
  return new; -- une notification ratée ne fait jamais échouer un message
end;
$$;
drop trigger if exists chat_group_messages_push on public.chat_group_messages;
create trigger chat_group_messages_push after insert on public.chat_group_messages
  for each row execute function public._push_group_message();

/* ───────────────────────── Droits d'exécution et temps réel ───────────────────────── */

revoke all on function
  public._clean_name(text), public._spread_name(uuid, text), public._apply_profile_name(), public._apply_member_name(), public._apply_copy_name(),
  public._read_means_delivered(), public._group_after_leave(), public._add_members(uuid, uuid[]),
  public._require_owner(uuid), public._push_group_message(), public._chat_media(jsonb), public._chat_body(text, text)
  from public, anon, authenticated;
revoke all on function public._my_group_since(uuid) from public, anon;
grant execute on function public._my_group_since(uuid) to authenticated;

revoke all on function
  public.my_display_name(), public.set_display_name(text), public.ping_presence(boolean), public.set_presence_visible(boolean),
  public.my_presence_visible(), public.friends_presence(), public.create_group(text, uuid[]),
  public.add_group_members(uuid, uuid[]), public.remove_group_member(uuid, uuid), public.rename_group(uuid, text),
  public.leave_group(uuid), public.send_group_message(uuid, text, uuid, jsonb), public.send_chat(uuid, text, uuid, jsonb),
  public.chat_media_read(text), public.chat_media_write(text), public.delete_chat_message(uuid, boolean), public.chat_media_to_clean(),
  public.mark_delivered(), public.mark_group_read(uuid), public.list_groups(), public.group_members(uuid),
  public.search_messages(text)
  from public, anon;
grant execute on function
  public.my_display_name(), public.set_display_name(text), public.ping_presence(boolean), public.set_presence_visible(boolean),
  public.my_presence_visible(), public.friends_presence(), public.create_group(text, uuid[]),
  public.add_group_members(uuid, uuid[]), public.remove_group_member(uuid, uuid), public.rename_group(uuid, text),
  public.leave_group(uuid), public.send_group_message(uuid, text, uuid, jsonb), public.send_chat(uuid, text, uuid, jsonb),
  public.chat_media_read(text), public.chat_media_write(text), public.delete_chat_message(uuid, boolean), public.chat_media_to_clean(),
  public.mark_delivered(), public.mark_group_read(uuid), public.list_groups(), public.group_members(uuid),
  public.search_messages(text)
  to authenticated;

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['chat_group_messages', 'chat_group_members'] loop
      if not exists (
        select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
