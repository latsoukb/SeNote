-- Messages JokkoNote → tablettes SeNote (remplace l'ancien serveur).
-- À exécuter APRÈS roles.sql. Rejouable sans danger.
--
-- Sécurité : toutes les tables sont fermées ; on n'y accède que par les fonctions ci-dessous.
--   · tablette (sans compte) : le professeur l'inscrit avec son code à 8 caractères, qui n'ouvre rien à lui seul.
--     La première tablette qui relève avec ce code est liée à l'inscription par son identifiant complet (secret,
--     jamais montré ni gardé en clair) ; réinscrire le code défait ce lien ;
--   · enseignant : compte Google validé, ou jeton d'un ancien compte (fonction `jokko-login`) ;
--     il n'agit que sur ses propres classes.

create table if not exists public.jokko_rooms (
  class_id    text primary key check (class_id ~ '^[A-Z0-9-]{1,60}$'),
  name        text not null,
  teacher_id  text,                       -- 'sb-<uuid>' (Google) ou 't-…' (ancien compte)
  created_at  timestamptz not null default now(),
  archived_at timestamptz
);
create table if not exists public.jokko_devices (
  class_id     text not null references public.jokko_rooms (class_id),
  device_id    text not null check (char_length(device_id) <= 100),
  display_name text not null,
  enrolled_at  bigint not null,
  updated_at   bigint,
  secret_hash  text,                       -- empreinte de l'identifiant complet de la tablette liée
  primary key (class_id, device_id)
);
-- Les fichiers sans leur contenu : calculé une fois, pour que la relève d'une tablette ne relise jamais des Mo.
create or replace function public._jokko_files(p_attachments jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('type', x -> 'type', 'fileName', x -> 'fileName',
           'mimeType', x -> 'mimeType', 'hasData', coalesce(x ->> 'dataUrl', '') <> '') order by n), '[]'::jsonb)
    from jsonb_array_elements(p_attachments) with ordinality as e(x, n);
$$;

create table if not exists public.jokko_messages (
  id          text primary key,
  class_id    text not null references public.jokko_rooms (class_id),
  created_at  bigint not null,
  data        jsonb not null,              -- le message sans ses fichiers
  attachments jsonb not null default '[]',
  files       jsonb not null generated always as (public._jokko_files(attachments)) stored,
  deleted_at  timestamptz                  -- « supprimer » retire de l'affichage, n'efface pas
);
create index if not exists jokko_messages_class on public.jokko_messages (class_id, created_at desc);
create table if not exists public.jokko_reads (
  message_id   text not null references public.jokko_messages (id),
  device_id    text not null,
  display_name text not null,
  seen_at      bigint not null,
  primary key (message_id, device_id)
);
-- Lecture par un élève connecté à son compte (membre accepté de la classe), sans tablette inscrite.
create table if not exists public.jokko_account_reads (
  message_id   text not null references public.jokko_messages (id),
  user_id      uuid not null references auth.users (id) on delete cascade,
  display_name text not null,
  seen_at      bigint not null,
  primary key (message_id, user_id)
);
create table if not exists public.jokko_accounts (
  id            text primary key,
  login         text not null unique,
  display_name  text not null,
  password_hash text not null,             -- scrypt, comme l'ancien serveur
  salt          text not null,
  created_at    timestamptz not null default now()
);
create table if not exists public.jokko_sessions (
  token_hash text primary key,
  account_id text not null references public.jokko_accounts (id) on delete cascade,
  expires_at timestamptz not null
);
create table if not exists public.jokko_login_failures (
  login text not null,
  at    timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['jokko_rooms', 'jokko_devices', 'jokko_messages', 'jokko_reads', 'jokko_account_reads', 'jokko_accounts',
                           'jokko_sessions', 'jokko_login_failures'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

/* ── Outils internes ── */

create or replace function public._jokko_now() returns bigint language sql volatile set search_path = '' as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint;
$$;
-- Le code d'une tablette : les 8 premiers caractères de son identifiant ; en dessous, aucun accès.
create or replace function public._jokko_code(p_device text) returns text language sql immutable set search_path = '' as $$
  select case when char_length(upper(regexp_replace(coalesce(p_device, ''), '^dev-', '', 'i'))) >= 8
    then left(upper(regexp_replace(p_device, '^dev-', '', 'i')), 8) end;
$$;
create or replace function public._jokko_device(p_input text) returns text language sql immutable set search_path = '' as $$
  select case
    when coalesce(trim(p_input), '') = '' then null
    when trim(p_input) like 'dev-%' then trim(p_input)
    else 'dev-' || upper(trim(p_input)) end;
$$;

-- La forme montrée et gardée : « dev-XXXXXXXX », jamais l'identifiant complet.
create or replace function public._jokko_short(p_device text) returns text language sql immutable set search_path = '' as $$
  select 'dev-' || public._jokko_code(public._jokko_device(p_device));
$$;
-- L'empreinte d'un identifiant complet ; rien pour un code seul ou un identifiant incomplet.
create or replace function public._jokko_secret(p_device text) returns text language sql immutable set search_path = '' as $$
  select case when p_device ~* '^dev-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then encode(sha256(convert_to(lower(p_device), 'utf8')), 'hex') end;
$$;

create or replace function public._jokko_teacher(p_session text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_id text; v_user uuid := auth.uid();
begin
  if v_user is not null and public._is_teacher(v_user) then return 'sb-' || v_user; end if;
  if coalesce(p_session, '') <> '' then
    select s.account_id into v_id from public.jokko_sessions s
     where s.token_hash = encode(sha256(convert_to(p_session, 'utf8')), 'hex') and s.expires_at > now();
    if v_id is not null then return v_id; end if;
  end if;
  if v_user is not null then raise exception 'not_teacher'; end if;
  raise exception 'no_session';
end;
$$;

-- La classe doit être à cet enseignant (et active, sauf pour archiver ou restaurer).
create or replace function public._jokko_own(p_class text, p_session text, p_archived boolean default false) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_teacher text := public._jokko_teacher(p_session); v_room public.jokko_rooms;
begin
  select * into v_room from public.jokko_rooms where class_id = upper(p_class);
  if v_room.class_id is null or v_room.teacher_id is distinct from v_teacher then raise exception 'not_owner'; end if;
  if v_room.archived_at is not null and not p_archived then raise exception 'archived'; end if;
  return v_room.class_id;
end;
$$;

-- Un message pour des élèves choisis par leur compte ne va à aucune tablette.
create or replace function public._jokko_visible(p_data jsonb, p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_data -> 'targetUserIds') = 'array' then false
    when jsonb_typeof(p_data -> 'targetDeviceIds') is distinct from 'array'
                or jsonb_array_length(p_data -> 'targetDeviceIds') = 0 then true
    else exists (select 1 from jsonb_array_elements_text(p_data -> 'targetDeviceIds') t where public._jokko_code(t) = p_code) end;
$$;

-- Message sans le contenu des fichiers. Des colonnes, pas la ligne : la passer entière relirait les fichiers.
create or replace function public._jokko_lite(p_id text, p_class text, p_at bigint, p_data jsonb, p_files jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select p_data || jsonb_build_object('id', p_id, 'classId', p_class, 'createdAt', p_at,
    'attachments', p_files, 'attachment', p_files -> 0);
$$;

/* ── Tablettes ── */

create or replace function public.jokko_inbox(p_device text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_code text := public._jokko_code(p_device); v_secret text := public._jokko_secret(p_device); v_classes text[];
begin
  -- Première relève : l'inscription se lie à cette tablette (sauf si ce code est déjà lié à une autre ailleurs).
  if v_secret is not null then
    update public.jokko_devices d set secret_hash = v_secret
     where d.secret_hash is null and public._jokko_code(d.device_id) = v_code
       and not exists (select 1 from public.jokko_devices o
                        where public._jokko_code(o.device_id) = v_code and o.secret_hash <> v_secret);
  end if;
  select coalesce(array_agg(distinct r.class_id), '{}') into v_classes
    from public.jokko_devices d join public.jokko_rooms r using (class_id)
   where r.archived_at is null and public._jokko_code(d.device_id) = v_code and d.secret_hash = v_secret;
  return jsonb_build_object(
    'enrolled', cardinality(v_classes) > 0,
    'classIds', to_jsonb(v_classes),
    'communications', (select coalesce(jsonb_agg(public._jokko_lite(m.id, m.class_id, m.created_at, m.data - 'targetDeviceIds' - 'targetUserIds', m.files) order by m.created_at desc), '[]'::jsonb)
                         from public.jokko_messages m
                        where m.class_id = any (v_classes) and m.deleted_at is null and public._jokko_visible(m.data, v_code)));
end;
$$;

-- L'identifiant du message qu'une tablette a le droit de lire, ou rien.
create or replace function public._jokko_for_device(p_device text, p_class text, p_id text) returns text
language sql stable security definer set search_path = '' as $$
  select m.id from public.jokko_messages m join public.jokko_rooms r using (class_id)
   where m.id = p_id and m.class_id = upper(p_class) and m.deleted_at is null and r.archived_at is null
     and public._jokko_visible(m.data, public._jokko_code(p_device))
     and exists (select 1 from public.jokko_devices d
                  where d.class_id = m.class_id and public._jokko_code(d.device_id) = public._jokko_code(p_device)
                    and d.secret_hash = public._jokko_secret(p_device));
$$;

create or replace function public.jokko_message(p_device text, p_class text, p_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id text := public._jokko_for_device(p_device, p_class, p_id);
begin
  if v_id is null then raise exception 'not_found'; end if;
  return (select (m.data - 'targetDeviceIds' - 'targetUserIds') || jsonb_build_object('id', m.id, 'classId', m.class_id, 'createdAt', m.created_at,
            'attachments', m.attachments, 'attachment', m.attachments -> 0)
            from public.jokko_messages m where m.id = v_id);
end;
$$;

create or replace function public.jokko_seen(p_device text, p_class text, p_id text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id text := public._jokko_for_device(p_device, p_class, p_id);
begin
  if v_id is null then return; end if;
  insert into public.jokko_reads (message_id, device_id, display_name, seen_at)
  values (v_id, public._jokko_short(p_device), left(coalesce(nullif(trim(p_name), ''), 'Élève'), 80), public._jokko_now())
  on conflict (message_id, device_id) do update set display_name = excluded.display_name, seen_at = excluded.seen_at;
end;
$$;

/* ── Élèves connectés à leur compte ── */

-- La classe des élèves (roles.sql) et celle des messages portent le même code et le même enseignant.
create or replace function public._jokko_members(p_class text) returns table (user_id uuid, display_name text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, m.display_name
    from public.jokko_rooms r
    join public.school_classes c on c.sync_id = r.class_id and r.teacher_id = 'sb-' || c.teacher_id
    join public.school_class_members m on m.class_id = c.id
   where r.class_id = p_class and r.archived_at is null and c.archived_at is null and m.user_id <> c.teacher_id;
$$;

-- À toute la classe, ou à ce compte choisi. Un message réservé à des tablettes ne concerne aucun compte.
create or replace function public._jokko_for_user(p_data jsonb, p_user uuid) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_data -> 'targetUserIds') = 'array' then (p_data -> 'targetUserIds') ? p_user::text
    else jsonb_typeof(p_data -> 'targetDeviceIds') is distinct from 'array'
      or jsonb_array_length(p_data -> 'targetDeviceIds') = 0 end;
$$;

-- Les messages des classes où ce compte est accepté, sans le contenu des fichiers ni les autres destinataires.
create or replace function public.my_class_messages() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  return (
    select coalesce(jsonb_agg(public._jokko_lite(t.id, t.class_id, t.created_at, t.data - 'targetDeviceIds' - 'targetUserIds', t.files)
             || jsonb_build_object('className', t.name, 'account', true, 'seen', t.seen, 'personal', t.personal)
             order by t.created_at desc), '[]'::jsonb)
      from (select m.id, m.class_id, m.created_at, m.data, m.files, r.name,
                   jsonb_typeof(m.data -> 'targetUserIds') = 'array' as personal,
                   exists (select 1 from public.jokko_account_reads x where x.message_id = m.id and x.user_id = me) as seen
              from public.jokko_messages m join public.jokko_rooms r using (class_id)
             where m.deleted_at is null and public._jokko_for_user(m.data, me)
               and exists (select 1 from public._jokko_members(m.class_id) k where k.user_id = me)
             order by m.created_at desc limit 200) t);
end;
$$;

create or replace function public._jokko_mine(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.jokko_messages m
                  where m.id = p_id and m.deleted_at is null and public._jokko_for_user(m.data, auth.uid())
                    and exists (select 1 from public._jokko_members(m.class_id) k where k.user_id = auth.uid()));
$$;

create or replace function public.my_class_message(p_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public._jokko_mine(p_id) then raise exception 'not_found'; end if;
  return (select (m.data - 'targetDeviceIds' - 'targetUserIds') || jsonb_build_object('id', m.id, 'classId', m.class_id,
            'createdAt', m.created_at, 'account', true, 'attachments', m.attachments, 'attachment', m.attachments -> 0)
            from public.jokko_messages m where m.id = p_id);
end;
$$;

create or replace function public.my_class_message_seen(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public._jokko_mine(p_id) then return; end if;
  insert into public.jokko_account_reads (message_id, user_id, display_name, seen_at)
  select m.id, k.user_id, k.display_name, public._jokko_now()
    from public.jokko_messages m cross join lateral public._jokko_members(m.class_id) k
   where m.id = p_id and k.user_id = auth.uid()
  on conflict do nothing;
end;
$$;

/* ── Enseignant ── */

create or replace function public.jokko_classes_list(p_session text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_teacher text := public._jokko_teacher(p_session);
begin
  return (
    select jsonb_build_object(
      'classes', coalesce(jsonb_agg(c.item order by c.name) filter (where c.archived_at is null), '[]'::jsonb),
      'archived', coalesce(jsonb_agg(c.item order by c.name) filter (where c.archived_at is not null), '[]'::jsonb))
    from (select r.name, r.archived_at, jsonb_strip_nulls(jsonb_build_object('id', r.class_id, 'name', r.name,
            'studentCount', (select count(*) from public.jokko_devices d where d.class_id = r.class_id),
            'archivedAt', (extract(epoch from r.archived_at) * 1000)::bigint)) as item
          from public.jokko_rooms r where r.teacher_id = v_teacher) c);
end;
$$;

create or replace function public.jokko_class_create(p_class text, p_name text, p_session text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_teacher text := public._jokko_teacher(p_session);
  v_id text := left(regexp_replace(upper(trim(coalesce(p_class, ''))), '[^A-Z0-9-]', '', 'g'), 60);
  v_name text;
begin
  if v_id = '' then raise exception 'invalid'; end if;
  v_name := left(coalesce(nullif(trim(p_name), ''), v_id), 80);
  insert into public.jokko_rooms (class_id, name, teacher_id) values (v_id, v_name, v_teacher)
  on conflict (class_id) do nothing;
  if not found then raise exception 'exists'; end if;
  return jsonb_build_object('class', jsonb_build_object('id', v_id, 'name', v_name));
end;
$$;

create or replace function public.jokko_class(p_class text, p_session text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id text := public._jokko_own(p_class, p_session);
begin
  return (
    select jsonb_build_object('classId', r.class_id, 'name', r.name, 'teacherId', r.teacher_id,
      'students', (select coalesce(jsonb_agg(jsonb_build_object('deviceId', d.device_id, 'displayName', d.display_name,
                     'enrolledAt', d.enrolled_at) order by d.enrolled_at), '[]'::jsonb)
                     from public.jokko_devices d where d.class_id = r.class_id),
      'communications', (select coalesce(jsonb_agg(public._jokko_lite(m.id, m.class_id, m.created_at, m.data, m.files) || jsonb_build_object('readBy',
                           (select coalesce(jsonb_agg(jsonb_build_object('deviceId', x.reader, 'displayName', x.display_name,
                              'seenAt', x.seen_at) order by x.seen_at), '[]'::jsonb)
                              from (select d.device_id as reader, d.display_name, d.seen_at from public.jokko_reads d where d.message_id = m.id
                                    union all
                                    select a.user_id::text, a.display_name, a.seen_at from public.jokko_account_reads a where a.message_id = m.id) x)) order by m.created_at desc), '[]'::jsonb)
                           from public.jokko_messages m where m.class_id = r.class_id and m.deleted_at is null))
    from public.jokko_rooms r where r.class_id = v_id);
end;
$$;

create or replace function public.jokko_class_rename(p_class text, p_name text, p_session text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id text := public._jokko_own(p_class, p_session); v_name text;
begin
  update public.jokko_rooms set name = coalesce(nullif(left(trim(p_name), 80), ''), name)
   where class_id = v_id returning name into v_name;
  return jsonb_build_object('class', jsonb_build_object('id', v_id, 'name', v_name));
end;
$$;

create or replace function public.jokko_class_archive(p_class text, p_archive boolean, p_session text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id text := public._jokko_own(p_class, p_session, true);
begin
  update public.jokko_rooms set archived_at = case when p_archive then coalesce(archived_at, now()) end where class_id = v_id;
end;
$$;

create or replace function public.jokko_enroll(p_class text, p_device text, p_name text, p_session text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id text := public._jokko_own(p_class, p_session);
  v_device text := public._jokko_short(p_device);
  v_name text := left(nullif(trim(p_name), ''), 80);
begin
  if public._jokko_code(v_device) is null then raise exception 'bad_device'; end if;
  update public.jokko_devices set display_name = coalesce(v_name, display_name), updated_at = public._jokko_now(), secret_hash = null
   where class_id = v_id and public._jokko_code(device_id) = public._jokko_code(v_device);
  if not found then
    insert into public.jokko_devices (class_id, device_id, display_name, enrolled_at)
    values (v_id, v_device, coalesce(v_name, 'Élève'), public._jokko_now());
  end if;
end;
$$;

create or replace function public.jokko_unenroll(p_class text, p_device text, p_session text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id text := public._jokko_own(p_class, p_session);
begin
  delete from public.jokko_devices where class_id = v_id and public._jokko_code(device_id) = public._jokko_code(p_device);
end;
$$;

-- L'expéditeur est celui que la base reconnaît, pas celui que l'application annonce.
-- p_users : null, ou les élèves choisis par leur compte (membres de la classe).
create or replace function public._jokko_post(p_class text, p_payload jsonb, p_users uuid[], p_session text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id text := public._jokko_own(p_class, p_session);
  v_teacher text := public._jokko_teacher(p_session);
  v_files jsonb; v_targets jsonb; v_name text; v public.jokko_messages; k record;
begin
  -- Un élève hors de la classe, ou une liste vide : refusé, jamais remplacé par « toute la classe ».
  if p_users is not null and (cardinality(p_users) = 0 or exists (select 1 from unnest(p_users) u(id)
       where u.id is null or not exists (select 1 from public._jokko_members(v_id) m where m.user_id = u.id))) then
    raise exception 'bad_students';
  end if;
  if jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'invalid'; end if;
  if octet_length(p_payload::text) > 30 * 1024 * 1024 then raise exception 'too_big'; end if;
  v_files := case
    when jsonb_typeof(p_payload -> 'attachments') = 'array' and jsonb_array_length(p_payload -> 'attachments') > 0
      then p_payload -> 'attachments'
    when jsonb_typeof(p_payload -> 'attachment') = 'object' then jsonb_build_array(p_payload -> 'attachment')
    else '[]'::jsonb end;
  if jsonb_array_length(v_files) > 10 or exists (select 1 from jsonb_array_elements(v_files) f
       where jsonb_typeof(f) <> 'object'
          or coalesce(f ->> 'dataUrl', '') !~ '^data:(application/pdf|image/[a-zA-Z0-9.+-]+);base64,') then
    raise exception 'invalid';
  end if;
  select jsonb_agg(public._jokko_short(t)) into v_targets
    from jsonb_array_elements_text(case when jsonb_typeof(p_payload -> 'targetDeviceIds') = 'array'
           then p_payload -> 'targetDeviceIds' else '[]'::jsonb end) t
   where public._jokko_short(t) is not null;
  if v_teacher like 'sb-%' then
    select coalesce(nullif(to_jsonb(u) -> 'raw_user_meta_data' ->> 'full_name', ''), 'Professeur') into v_name
      from auth.users u where u.id = auth.uid();
  else
    select display_name into v_name from public.jokko_accounts where id = v_teacher;
  end if;
  insert into public.jokko_messages (id, class_id, created_at, data, attachments)
  values ('comm-' || public._jokko_now() || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8), v_id, public._jokko_now(),
    jsonb_build_object(
      'type', case when p_payload ->> 'type' in ('message', 'pdf', 'image') then p_payload ->> 'type' else 'message' end,
      'title', left(coalesce(nullif(trim(p_payload ->> 'title'), ''), 'Sans titre'), 200),
      'body', left(coalesce(p_payload ->> 'body', ''), 8000),
      'teacherId', v_teacher, 'teacherName', v_name,
      'deadlineAt', case when jsonb_typeof(p_payload -> 'deadlineAt') = 'number' then p_payload -> 'deadlineAt' end,
      'targetDeviceIds', case when p_users is null then v_targets end)
      || case when p_users is null then '{}'::jsonb else jsonb_build_object('targetUserIds', to_jsonb(p_users)) end,
    v_files)
  returning * into v;
  -- Une notification ratée (ou notifications non installées) ne fait jamais échouer l'envoi.
  begin
    for k in select m.user_id from public._jokko_members(v_id) m where public._jokko_for_user(v.data, m.user_id) loop
      perform public._notify(k.user_id, 'devoir', left('Message de ' || coalesce(v_name, 'ton professeur'), 80),
        left(coalesce(nullif(trim(p_payload ->> 'title'), ''), nullif(trim(p_payload ->> 'body'), ''), 'Un fichier'), 160),
        'annonce:' || v.id, 'view=reception');
    end loop;
  exception when others then
    null;
  end;
  return public._jokko_lite(v.id, v.class_id, v.created_at, v.data, v.files) || jsonb_build_object('readBy', '[]'::jsonb);
end;
$$;

create or replace function public.jokko_send(p_class text, p_payload jsonb, p_session text default null) returns jsonb
language sql security definer set search_path = '' as $$
  select public._jokko_post(p_class, p_payload, null, p_session);
$$;
-- Fonction à part : une base plus ancienne la refuse, au lieu d'envoyer à toute la classe un message personnel.
create or replace function public.jokko_send_to(p_class text, p_payload jsonb, p_users uuid[], p_session text default null) returns jsonb
language sql security definer set search_path = '' as $$
  select public._jokko_post(p_class, p_payload, coalesce(p_users, '{}'), p_session);
$$;

create or replace function public.jokko_message_delete(p_class text, p_id text, p_session text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id text := public._jokko_own(p_class, p_session);
begin
  update public.jokko_messages set deleted_at = now() where id = p_id and class_id = v_id and deleted_at is null;
  if not found then raise exception 'not_found'; end if;
end;
$$;

/* ── Anciens comptes : réservé à la fonction `jokko-login` (service_role) ── */

create or replace function public.jokko_account_for_login(p_login text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_login text := lower(trim(coalesce(p_login, '')));
begin
  delete from public.jokko_login_failures where at < now() - interval '15 minutes';
  if (select count(*) from public.jokko_login_failures where login = v_login) >= 10 then
    return jsonb_build_object('locked', true);
  end if;
  return (select jsonb_build_object('id', a.id, 'login', a.login, 'displayName', a.display_name,
            'hash', a.password_hash, 'salt', a.salt)
            from public.jokko_accounts a where a.login = v_login);
end;
$$;
create or replace function public.jokko_login_failed(p_login text) returns void
language sql security definer set search_path = '' as $$
  insert into public.jokko_login_failures (login) values (left(lower(trim(p_login)), 200));
$$;
create or replace function public.jokko_open_session(p_account text, p_token_hash text) returns void
language sql security definer set search_path = '' as $$
  delete from public.jokko_sessions where expires_at < now();
  insert into public.jokko_sessions (token_hash, account_id, expires_at) values (p_token_hash, p_account, now() + interval '24 hours');
$$;

/* ── Reprise des données de l'ancien serveur (SQL Editor) ; rejouable, n'écrase rien. ── */

create or replace function public.jokko_import(p_classes jsonb, p_accounts jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a jsonb; c jsonb; s jsonb; m jsonb; r jsonb; v_class text; v_files jsonb; v_id text;
  n_classes int := 0; n_messages int := 0; n_accounts int := 0; n int;
begin
  for a in select * from jsonb_array_elements(coalesce(p_accounts, '[]')) loop
    insert into public.jokko_accounts (id, login, display_name, password_hash, salt)
    values (a ->> 'id', lower(trim(a ->> 'login')), coalesce(a ->> 'display_name', a ->> 'displayName', a ->> 'login'),
            coalesce(a ->> 'password_hash', a ->> 'passwordHash'), a ->> 'salt')
    on conflict do nothing;
    get diagnostics n = row_count; n_accounts := n_accounts + n;
  end loop;
  for c in select * from jsonb_array_elements(coalesce(p_classes, '[]')) loop
    v_class := upper(coalesce(c ->> 'classId', c ->> 'class_id'));
    insert into public.jokko_rooms (class_id, name, teacher_id, archived_at)
    values (v_class, coalesce(c ->> 'name', v_class), c ->> 'teacherId', to_timestamp((c ->> 'archivedAt')::numeric / 1000))
    on conflict do nothing;
    get diagnostics n = row_count; n_classes := n_classes + n;
    for s in select * from jsonb_array_elements(coalesce(c -> 'students', '[]')) loop
      insert into public.jokko_devices (class_id, device_id, display_name, enrolled_at)
      values (v_class, coalesce(public._jokko_short(s ->> 'deviceId'), s ->> 'deviceId'), coalesce(s ->> 'displayName', 'Élève'), coalesce((s ->> 'enrolledAt')::bigint, public._jokko_now()))
      on conflict do nothing;
    end loop;
    for m in select * from jsonb_array_elements(coalesce(c -> 'communications', '[]')) loop
      v_id := m ->> 'id';
      v_files := case when jsonb_typeof(m -> 'attachments') = 'array' and jsonb_array_length(m -> 'attachments') > 0 then m -> 'attachments'
        when jsonb_typeof(m -> 'attachment') = 'object' then jsonb_build_array(m -> 'attachment') else '[]'::jsonb end;
      insert into public.jokko_messages (id, class_id, created_at, data, attachments)
      values (v_id, v_class, coalesce((m ->> 'createdAt')::bigint, public._jokko_now()),
              m - array['id', 'createdAt', 'attachments', 'attachment', 'readBy', 'classId'], v_files)
      on conflict do nothing;
      get diagnostics n = row_count; n_messages := n_messages + n;
      for r in select * from jsonb_array_elements(coalesce(m -> 'readBy', '[]')) loop
        insert into public.jokko_reads (message_id, device_id, display_name, seen_at)
        values (v_id, coalesce(public._jokko_short(r ->> 'deviceId'), r ->> 'deviceId'), coalesce(r ->> 'displayName', 'Élève'), coalesce((r ->> 'seenAt')::bigint, public._jokko_now()))
        on conflict do nothing;
      end loop;
    end loop;
  end loop;
  return jsonb_build_object('classes', n_classes, 'messages', n_messages, 'accounts', n_accounts);
end;
$$;

-- Compte d'un professeur supprimé : ses classes de messagerie sont archivées, rien n'est effacé.
create or replace function public._jokko_archive_of_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.jokko_rooms set archived_at = coalesce(archived_at, now()) where teacher_id = 'sb-' || old.id;
  return old;
end;
$$;
drop trigger if exists jokko_archive_of_deleted on auth.users;
create trigger jokko_archive_of_deleted before delete on auth.users
  for each row execute function public._jokko_archive_of_deleted();

/* ── Droits ── */

revoke all on function
  public._jokko_now(), public._jokko_code(text), public._jokko_device(text), public._jokko_teacher(text),
  public._jokko_own(text, text, boolean), public._jokko_visible(jsonb, text), public._jokko_lite(text, text, bigint, jsonb, jsonb), public._jokko_files(jsonb), public._jokko_short(text), public._jokko_secret(text),
  public._jokko_for_device(text, text, text), public._jokko_archive_of_deleted(),
  public._jokko_members(text), public._jokko_for_user(jsonb, uuid), public._jokko_mine(text), public._jokko_post(text, jsonb, uuid[], text),
  public.my_class_messages(), public.my_class_message(text), public.my_class_message_seen(text), public.jokko_send_to(text, jsonb, uuid[], text),
  public.jokko_inbox(text), public.jokko_message(text, text, text), public.jokko_seen(text, text, text, text),
  public.jokko_classes_list(text), public.jokko_class_create(text, text, text), public.jokko_class(text, text),
  public.jokko_class_rename(text, text, text), public.jokko_class_archive(text, boolean, text),
  public.jokko_enroll(text, text, text, text), public.jokko_unenroll(text, text, text),
  public.jokko_send(text, jsonb, text), public.jokko_message_delete(text, text, text),
  public.jokko_account_for_login(text), public.jokko_login_failed(text), public.jokko_open_session(text, text),
  public.jokko_import(jsonb, jsonb)
from public, anon, authenticated;

grant execute on function
  public.jokko_inbox(text), public.jokko_message(text, text, text), public.jokko_seen(text, text, text, text),
  public.jokko_classes_list(text), public.jokko_class_create(text, text, text), public.jokko_class(text, text),
  public.jokko_class_rename(text, text, text), public.jokko_class_archive(text, boolean, text),
  public.jokko_enroll(text, text, text, text), public.jokko_unenroll(text, text, text),
  public.jokko_send(text, jsonb, text), public.jokko_message_delete(text, text, text)
to anon, authenticated;
grant execute on function
  public.my_class_messages(), public.my_class_message(text), public.my_class_message_seen(text), public.jokko_send_to(text, jsonb, uuid[], text)
to authenticated;

grant execute on function
  public.jokko_account_for_login(text), public.jokko_login_failed(text), public.jokko_open_session(text, text)
to service_role;
