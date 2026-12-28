-- École : administration, emploi du temps des classes, tablettes et leur Premium à vie.
-- À exécuter APRÈS profiles.sql, roles.sql, classes.sql, admin.sql et direct.sql. Rejouable sans danger.
--
-- Sécurité : toutes les tables sont fermées, on n'y accède que par les fonctions ci-dessous.
--   · administration d'une école : un compte Google qui l'a demandé ET que l'administrateur de SeNote a validé.
--     Il n'agit que sur SON école : classes, horaires, jours sans cours. Il ne lit ni devoirs, ni copies, ni messages ;
--   · enseignant validé : rattache SES classes à une classe de l'école. C'est ce lien, et l'acceptation de l'élève
--     par l'enseignant, qui font descendre l'horaire sur la tablette ;
--   · élève : lit l'horaire de ses classes acceptées, rien d'autre ;
--   · Premium des tablettes : l'app installée ne donne aucun droit. Le QR d'un lot contient un jeton secret, limité au
--     nombre de tablettes du lot ; le serveur lie chaque tablette à UN compte Google, une seule fois.

create table if not exists public.schools (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 2 and 120),
  city       text not null default '' check (char_length(city) <= 60),
  timezone   text not null default 'Africa/Dakar',
  created_at timestamptz not null default now()
);

create table if not exists public.school_admins (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  school_id   uuid references public.schools (id) on delete set null,
  school_name text not null check (char_length(school_name) between 2 and 120), -- ce que le compte a demandé
  city        text not null default '' check (char_length(city) <= 60),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  asked_at    timestamptz not null default now(),
  decided_at  timestamptz
);

-- La vraie classe de l'école (« 3e B »), commune à tous ses enseignants.
create table if not exists public.school_groups (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 30),
  archived_at timestamptz,
  updated_at  timestamptz not null default now()
);
create unique index if not exists school_groups_name on public.school_groups (school_id, lower(name)) where archived_at is null;

-- Un cours par semaine, à l'heure de l'école. 1 = lundi … 7 = dimanche.
create table if not exists public.school_lessons (
  id        uuid primary key default gen_random_uuid(),
  group_id  uuid not null references public.school_groups (id) on delete cascade,
  weekday   smallint not null check (weekday between 1 and 7),
  starts    time not null,
  ends      time not null,
  subject   text not null check (char_length(subject) between 1 and 60),
  room      text not null default '' check (char_length(room) <= 30),
  check (ends > starts)
);
create index if not exists school_lessons_group on public.school_lessons (group_id, weekday, starts);

-- Vacances, fêtes, journée libérée : aucun cours, donc aucun blocage.
create table if not exists public.school_closures (
  id        uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  first_day date not null,
  last_day  date not null,
  label     text not null default '' check (char_length(label) <= 60),
  check (last_day >= first_day and last_day - first_day <= 200)
);
create index if not exists school_closures_school on public.school_closures (school_id, last_day);

alter table public.school_classes add column if not exists group_id uuid references public.school_groups (id) on delete set null;
create index if not exists school_classes_group on public.school_classes (group_id) where group_id is not null;

create table if not exists public.tablet_batches (
  id         uuid primary key default gen_random_uuid(),
  label      text not null check (char_length(label) between 2 and 80),
  token      text not null unique check (char_length(token) >= 40),
  quantity   integer not null check (quantity between 1 and 5000),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create table if not exists public.tablets (
  device_hash text primary key check (device_hash ~ '^[0-9a-f]{64}$'),
  batch_id    uuid not null references public.tablet_batches (id),
  user_id     uuid references auth.users (id) on delete set null,
  claimed_at  timestamptz not null default now(),
  prior_plan  text,          -- offre d'avant, rendue si l'administrateur libère la tablette
  prior_until timestamptz
);
create index if not exists tablets_batch on public.tablets (batch_id);
create index if not exists tablets_user on public.tablets (user_id);

do $$
declare t text;
begin
  foreach t in array array['schools', 'school_admins', 'school_groups', 'school_lessons', 'school_closures', 'tablet_batches', 'tablets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

create or replace function public._tidy(p text, p_length integer) returns text
language sql immutable set search_path = '' as $$
  select left(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), p_length);
$$;

-- L'école que ce compte administre, ou une erreur.
create or replace function public._my_school() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  select a.school_id into v from public.school_admins a
   where a.user_id = auth.uid() and a.status = 'approved' and a.school_id is not null;
  if v is null then raise exception 'not_a_school_admin'; end if;
  return v;
end;
$$;

/* ── Demander et obtenir l'accès « administration » ───────────────────────── */

create or replace function public.my_school_access() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  return coalesce((select jsonb_build_object('status', a.status, 'school', coalesce(s.name, a.school_name),
                                             'city', coalesce(s.city, a.city))
                     from public.school_admins a left join public.schools s on s.id = a.school_id
                    where a.user_id = auth.uid()), jsonb_build_object('status', 'none'))
         || jsonb_build_object('requests', case when public.is_admin() then
              (select count(*) from public.school_admins a where a.status = 'pending') else 0 end);
end;
$$;

create or replace function public.ask_school_admin(p_school text, p_city text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_name text := public._tidy(p_school, 120);
  a record;
  v_new boolean;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if char_length(v_name) < 2 then raise exception 'school_missing'; end if;
  insert into public.school_admins as x (user_id, school_name, city) values (v_uid, v_name, public._tidy(p_city, 60))
  on conflict (user_id) do update
    set school_name = excluded.school_name, city = excluded.city, status = 'pending', asked_at = now(), decided_at = null, school_id = null
    -- Une administration validée ne se défait pas en redemandant ; un refus se redemande au plus une fois par heure.
    where x.status = 'pending' or (x.status = 'rejected' and x.decided_at < now() - interval '1 hour')
  returning (xmax = 0) into v_new;
  if v_new then
    begin
      for a in select user_id from public.app_admins loop
        perform public._notify(a.user_id, 'admin', 'Nouvelle demande d’école',
          left(public._account_name(v_uid) || ' · ' || v_name, 80), 'school:' || v_uid, 'page=admin');
      end loop;
    exception when others then
      null; -- une notification ratée ne bloque jamais la demande
    end;
  end if;
  return public.my_school_access();
end;
$$;

/* ── Administrateur de SeNote : écoles et lots de tablettes ───────────────── */

create or replace function public.admin_schools() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return jsonb_build_object(
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('user_id', a.user_id, 'email', u.email,
                          'name', public._account_name(a.user_id), 'school', a.school_name, 'city', a.city, 'asked_at', a.asked_at,
                          -- Même nom et même ville : la demande rejoindra cette école au lieu d'en créer une autre.
                          'joins', (select s.id from public.schools s where lower(s.name) = lower(a.school_name)
                                       and lower(s.city) = lower(a.city) order by s.created_at limit 1))
                        order by a.asked_at), '[]'::jsonb)
                   from public.school_admins a join auth.users u on u.id = a.user_id where a.status = 'pending'),
    'schools', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'city', s.city,
                          'groups', (select count(*) from public.school_groups g where g.school_id = s.id and g.archived_at is null),
                          'admins', (select coalesce(jsonb_agg(jsonb_build_object('user_id', a.user_id, 'email', u.email,
                                       'name', public._account_name(a.user_id))), '[]'::jsonb)
                                       from public.school_admins a join auth.users u on u.id = a.user_id
                                      where a.school_id = s.id and a.status = 'approved'))
                        order by s.name), '[]'::jsonb) from public.schools s),
    'batches', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'label', b.label, 'token', b.token, 'quantity', b.quantity,
                          'created_at', b.created_at, 'revoked', b.revoked_at is not null,
                          'tablets', (select coalesce(jsonb_agg(jsonb_build_object('device', t.device_hash, 'claimed_at', t.claimed_at,
                                        'account', case when t.user_id is null then null else public._account_name(t.user_id) end)
                                        order by t.claimed_at), '[]'::jsonb) from public.tablets t where t.batch_id = b.id))
                        order by b.created_at desc), '[]'::jsonb) from public.tablet_batches b));
end;
$$;

-- L'accord porte sur ce que l'administrateur a lu : si le demandeur change d'école entre-temps, il faut relire.
drop function if exists public.admin_decide_school(uuid, boolean);
create or replace function public.admin_decide_school(p_user uuid, p_approve boolean, p_school text, p_city text, p_joins uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ask public.school_admins;
  v_school uuid;
begin
  perform public._require_admin();
  if p_approve is null then raise exception 'invalid'; end if;
  select * into v_ask from public.school_admins a where a.user_id = p_user for update;
  if v_ask.user_id is null or v_ask.status = 'approved' then raise exception 'request_gone'; end if;
  if p_approve then
    select s.id into v_school from public.schools s
     where lower(s.name) = lower(v_ask.school_name) and lower(s.city) = lower(v_ask.city) order by s.created_at limit 1;
    if v_ask.school_name is distinct from p_school or v_ask.city is distinct from p_city or v_school is distinct from p_joins then
      raise exception 'request_changed';
    end if;
    if v_school is null then
      insert into public.schools (name, city) values (v_ask.school_name, v_ask.city) returning id into v_school;
    end if;
  end if;
  update public.school_admins set status = case when p_approve then 'approved' else 'rejected' end,
         school_id = v_school, decided_at = now() where user_id = p_user;
  begin
    perform public._notify(p_user, 'admin',
      case when p_approve then 'Administration validée' else 'Demande d’école refusée' end,
      case when p_approve then 'Tu peux ouvrir JokooNote pour ' || left(v_ask.school_name, 80) || '.'
           else 'Contacte l’équipe SeNote si c’est une erreur.' end, 'school-answer', '');
  exception when others then
    null;
  end;
end;
$$;

-- Retirer un administrateur : l'école, ses classes et ses horaires restent.
create or replace function public.admin_revoke_school(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  update public.school_admins set status = 'rejected', school_id = null, decided_at = now() where user_id = p_user;
end;
$$;

create or replace function public.admin_new_batch(p_label text, p_quantity integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform public._require_admin();
  if char_length(public._tidy(p_label, 80)) < 2 or p_quantity is null or p_quantity not between 1 and 5000 then
    raise exception 'invalid';
  end if;
  -- Deux identifiants aléatoires : 244 bits, introuvables par essais.
  insert into public.tablet_batches (label, token, quantity)
  values (public._tidy(p_label, 80), replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), p_quantity)
  returning id into v;
  return v;
end;
$$;

-- QR perdu ou copié : plus aucune nouvelle tablette. Celles déjà liées gardent leur Premium.
create or replace function public.admin_revoke_batch(p_batch uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  update public.tablet_batches set revoked_at = coalesce(revoked_at, now()) where id = p_batch;
end;
$$;

-- Mauvais compte connecté le premier jour : la tablette redevient libre, ce compte retrouve son offre d'avant.
create or replace function public.admin_release_tablet(p_device text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.tablets;
begin
  perform public._require_admin();
  select * into v from public.tablets t where t.device_hash = p_device for update;
  if v.device_hash is null then raise exception 'tablet_unknown'; end if;
  update public.tablets set user_id = null, prior_plan = null, prior_until = null where device_hash = p_device;
  -- Payé à vie par ailleurs, ou lié à une autre tablette : rien ne lui est retiré.
  if v.user_id is not null and v.prior_plan is distinct from 'lifetime'
     and not exists (select 1 from public.tablets t where t.user_id = v.user_id)
     and not exists (select 1 from public.payments p where p.user_id = v.user_id and p.plan = 'lifetime' and p.status = 'succeeded') then
    update public.profiles set plan = coalesce(v.prior_plan, 'free'), premium_until = v.prior_until
     where id = v.user_id and plan = 'lifetime';
  end if;
end;
$$;

-- Offrir le Premium à vie à un compte (tablette d'avant les QR, geste commercial). Refait sans effet s'il l'a déjà.
create or replace function public.admin_grant_lifetime(p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid;
begin
  perform public._require_admin();
  select u.id into v_uid from auth.users u where lower(u.email) = lower(btrim(coalesce(p_email, ''))) limit 1;
  if v_uid is null then raise exception 'account_unknown'; end if;
  insert into public.profiles (id, email, plan) select u.id, u.email, 'lifetime' from auth.users u where u.id = v_uid
  on conflict (id) do update set plan = 'lifetime', premium_until = null;
  return public._account_name(v_uid);
end;
$$;

/* ── Tablette : Premium à vie du premier compte Google connecté ───────────── */

-- Renvoie : granted (à l'instant), yours (déjà lié à ce compte), taken (liée à un autre compte), full, invalid.
create or replace function public.claim_tablet(p_token text, p_device text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_batch public.tablet_batches;
  v_old public.tablets;
  v_profile public.profiles;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_device is null or p_device !~ '^[0-9a-f]{64}$' then return 'invalid'; end if;
  -- La ligne du lot est verrouillée : deux tablettes au même instant ne dépassent jamais la quantité.
  select * into v_batch from public.tablet_batches b where b.token = p_token for update;
  if v_batch.id is null then return 'invalid'; end if;

  select * into v_old from public.tablets t where t.device_hash = p_device for update;
  if v_old.user_id = v_uid then return 'yours'; end if;
  if v_old.user_id is not null then return 'taken'; end if;
  if v_old.device_hash is null then
    if v_batch.revoked_at is not null then return 'invalid'; end if;
    if (select count(*) from public.tablets t where t.batch_id = v_batch.id) >= v_batch.quantity then return 'full'; end if;
  end if;

  insert into public.profiles (id, email) select u.id, u.email from auth.users u where u.id = v_uid on conflict (id) do nothing;
  select * into v_profile from public.profiles p where p.id = v_uid for update;
  -- Offre d'avant : celle notée à la première tablette, si ce compte en a déjà une.
  insert into public.tablets as t (device_hash, batch_id, user_id, prior_plan, prior_until)
  values (p_device, v_batch.id, v_uid,
          coalesce((select x.prior_plan from public.tablets x where x.user_id = v_uid order by x.claimed_at limit 1), v_profile.plan),
          coalesce((select x.prior_until from public.tablets x where x.user_id = v_uid order by x.claimed_at limit 1), v_profile.premium_until))
  on conflict (device_hash) do update
    set user_id = excluded.user_id, claimed_at = now(), prior_plan = excluded.prior_plan, prior_until = excluded.prior_until;
  update public.profiles set plan = 'lifetime', premium_until = null where id = v_uid and plan <> 'lifetime';
  return 'granted';
end;
$$;

/* ── Administration de l'école : classes, horaires, jours sans cours ──────── */

create or replace function public._lessons_json(p_group uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('day', l.weekday, 'start', to_char(l.starts, 'HH24:MI'), 'end', to_char(l.ends, 'HH24:MI'),
                                               'subject', l.subject, 'room', l.room) order by l.weekday, l.starts), '[]'::jsonb)
    from public.school_lessons l where l.group_id = p_group;
$$;

create or replace function public._closures_json(p_school uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'from', c.first_day, 'to', c.last_day, 'label', c.label) order by c.first_day), '[]'::jsonb)
    from public.school_closures c where c.school_id = p_school and c.last_day >= current_date - 1;
$$;

create or replace function public.school_desk() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public._my_school();
begin
  return (select jsonb_build_object('id', s.id, 'name', s.name, 'city', s.city, 'timezone', s.timezone,
            'closures', public._closures_json(s.id),
            'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'lessons', public._lessons_json(g.id),
                         -- Les enseignants rattachés et le nombre d'élèves : jamais la liste des élèves.
                         'classes', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
                                       'teacher', public._account_name(c.teacher_id),
                                       'members', (select count(*) from public.school_class_members m where m.class_id = c.id)) order by c.name), '[]'::jsonb)
                                       from public.school_classes c where c.group_id = g.id and c.archived_at is null),
                         'students', (select count(distinct m.user_id) from public.school_class_members m
                                        join public.school_classes c on c.id = m.class_id
                                       where c.group_id = g.id and c.archived_at is null))
                       order by g.name), '[]'::jsonb)
                         from public.school_groups g where g.school_id = s.id and g.archived_at is null))
            from public.schools s where s.id = v_school);
end;
$$;

-- Crée ou remplace une classe et tout son horaire, d'un bloc : jamais d'horaire à moitié enregistré.
create or replace function public.school_save_group(p_id uuid, p_name text, p_lessons jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid := public._my_school();
  v_name text := public._tidy(p_name, 30);
  v_id uuid := p_id;
begin
  if v_name = '' then raise exception 'group_missing'; end if;
  if jsonb_typeof(coalesce(p_lessons, 'null')) <> 'array' or jsonb_array_length(p_lessons) > 120 then raise exception 'invalid'; end if;
  begin
    if v_id is null then
      insert into public.school_groups (school_id, name) values (v_school, v_name) returning id into v_id;
    else
      update public.school_groups set name = v_name, updated_at = now()
       where id = v_id and school_id = v_school and archived_at is null;
      if not found then raise exception 'group_not_found'; end if;
    end if;
  exception when unique_violation then
    raise exception 'group_exists';
  end;
  delete from public.school_lessons where group_id = v_id;
  begin
    insert into public.school_lessons (group_id, weekday, starts, ends, subject, room)
    select v_id, (x ->> 'day')::smallint, (x ->> 'start')::time, (x ->> 'end')::time, public._tidy(x ->> 'subject', 60), public._tidy(x ->> 'room', 30)
      from jsonb_array_elements(p_lessons) x;
  exception when others then
    raise exception 'bad_lesson';
  end;
  if exists (select 1 from public.school_lessons a join public.school_lessons b
               on a.group_id = b.group_id and a.weekday = b.weekday and a.id < b.id and a.starts < b.ends and b.starts < a.ends
              where a.group_id = v_id) then
    raise exception 'lessons_overlap';
  end if;
  return v_id;
end;
$$;

create or replace function public.school_archive_group(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public._my_school();
begin
  update public.school_groups set archived_at = now(), updated_at = now() where id = p_id and school_id = v_school and archived_at is null;
  if not found then raise exception 'group_not_found'; end if;
end;
$$;

create or replace function public.school_add_closure(p_from date, p_to date, p_label text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid := public._my_school();
  v uuid;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 200 or p_to < current_date - 1 then raise exception 'bad_dates'; end if;
  if (select count(*) from public.school_closures c where c.school_id = v_school and c.last_day >= current_date) >= 60 then raise exception 'rate_limited'; end if;
  insert into public.school_closures (school_id, first_day, last_day, label)
  values (v_school, p_from, p_to, public._tidy(p_label, 60)) returning id into v;
  return v;
end;
$$;

create or replace function public.school_remove_closure(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public._my_school();
begin
  delete from public.school_closures where id = p_id and school_id = v_school;
end;
$$;

-- Une classe rattachée par erreur : elle ne suit plus cet horaire. Elle, ses élèves et ses devoirs restent.
create or replace function public.school_detach_class(p_class uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public._my_school();
begin
  update public.school_classes c set group_id = null from public.school_groups g
   where c.id = p_class and g.id = c.group_id and g.school_id = v_school;
end;
$$;

/* ── Enseignant : rattacher sa classe à celle de l'école ──────────────────── */

create or replace function public.teacher_schools() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not public._is_teacher(v_uid) then raise exception 'not_a_teacher'; end if;
  return jsonb_build_object(
    'schools', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'city', s.city,
                          'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name) order by g.name), '[]'::jsonb)
                                       from public.school_groups g where g.school_id = s.id and g.archived_at is null))
                        order by s.name), '[]'::jsonb) from public.schools s),
    'links', (select coalesce(jsonb_object_agg(c.sync_id, c.group_id), '{}'::jsonb)
                from public.school_classes c join public.school_groups g on g.id = c.group_id and g.archived_at is null
               where c.teacher_id = v_uid));
end;
$$;

create or replace function public.teacher_link_class(p_sync_id text, p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not public._is_teacher(v_uid) then raise exception 'not_a_teacher'; end if;
  if p_group is not null and not exists (select 1 from public.school_groups g where g.id = p_group and g.archived_at is null) then
    raise exception 'group_not_found';
  end if;
  update public.school_classes set group_id = p_group
   where teacher_id = v_uid and sync_id = upper(p_sync_id) and archived_at is null;
  if not found then raise exception 'class_not_found'; end if;
end;
$$;

/* ── Élève : l'horaire de ses classes, gardé hors ligne par la tablette ───── */

create or replace function public.my_timetable() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  return jsonb_build_object(
    'account', v_uid,
    'now', floor(extract(epoch from clock_timestamp()) * 1000)::bigint,
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'school', s.name, 'tz', s.timezone,
                         'lessons', public._lessons_json(g.id), 'closures', public._closures_json(s.id)) order by s.name, g.name), '[]'::jsonb)
                 from public.school_groups g join public.schools s on s.id = g.school_id
                where g.archived_at is null and exists (
                  select 1 from public.school_class_members m join public.school_classes c on c.id = m.class_id
                   where m.user_id = v_uid and c.group_id = g.id and c.archived_at is null)));
end;
$$;

/* ── En direct : un changement d'horaire prévient les élèves concernés ────── */

create or replace function public._signal_timetable() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  if tg_op = 'DELETE' then v := old; else v := new; end if;
  if tg_table_name = 'school_groups' then
    perform public._class_signal(array(select m.user_id from public.school_class_members m join public.school_classes c on c.id = m.class_id where c.group_id = v.id));
  elsif tg_table_name = 'school_closures' then
    perform public._class_signal(array(select m.user_id from public.school_class_members m join public.school_classes c on c.id = m.class_id
                                         join public.school_groups g on g.id = c.group_id where g.school_id = v.school_id));
  else
    perform public._class_signal(array(select m.user_id from public.school_class_members m where m.class_id = v.id) || v.teacher_id);
  end if;
  return null;
exception when others then
  return null;
end;
$$;
drop trigger if exists school_groups_signal on public.school_groups;
create trigger school_groups_signal after update on public.school_groups for each row execute function public._signal_timetable();
drop trigger if exists school_closures_signal on public.school_closures;
create trigger school_closures_signal after insert or delete on public.school_closures for each row execute function public._signal_timetable();
drop trigger if exists school_classes_group_signal on public.school_classes;
create trigger school_classes_group_signal after update on public.school_classes for each row
  when (old.group_id is distinct from new.group_id or old.archived_at is distinct from new.archived_at)
  execute function public._signal_timetable();

revoke all on function public._tidy(text, integer), public._my_school(), public._lessons_json(uuid), public._closures_json(uuid),
  public._signal_timetable() from public, anon, authenticated;

revoke all on function public.my_school_access(), public.ask_school_admin(text, text), public.admin_schools(),
  public.admin_decide_school(uuid, boolean, text, text, uuid), public.admin_revoke_school(uuid), public.admin_new_batch(text, integer),
  public.admin_revoke_batch(uuid), public.admin_release_tablet(text), public.admin_grant_lifetime(text), public.claim_tablet(text, text), public.school_desk(),
  public.school_save_group(uuid, text, jsonb), public.school_archive_group(uuid), public.school_add_closure(date, date, text),
  public.school_remove_closure(uuid), public.school_detach_class(uuid), public.teacher_schools(),
  public.teacher_link_class(text, uuid), public.my_timetable() from public, anon;
grant execute on function public.my_school_access(), public.ask_school_admin(text, text), public.admin_schools(),
  public.admin_decide_school(uuid, boolean, text, text, uuid), public.admin_revoke_school(uuid), public.admin_new_batch(text, integer),
  public.admin_revoke_batch(uuid), public.admin_release_tablet(text), public.admin_grant_lifetime(text), public.claim_tablet(text, text), public.school_desk(),
  public.school_save_group(uuid, text, jsonb), public.school_archive_group(uuid), public.school_add_closure(date, date, text),
  public.school_remove_closure(uuid), public.school_detach_class(uuid), public.teacher_schools(),
  public.teacher_link_class(text, uuid), public.my_timetable() to authenticated;
