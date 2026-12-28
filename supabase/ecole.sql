-- École : administration, enseignants acceptés, emploi du temps des classes. (Tablettes : tablettes.sql.)
-- À exécuter APRÈS profiles.sql, roles.sql, classes.sql, admin.sql et direct.sql. Rejouable sans danger.
--
-- Sécurité : toutes les tables sont fermées, on n'y accède que par les fonctions ci-dessous.
--   · administration d'une école : un compte Google qui l'a demandé ET que l'administrateur de SeNote a validé.
--     Il n'agit que sur SON école : classes, horaires, jours sans cours. Il ne lit ni devoirs, ni copies, ni messages ;
--   · enseignant validé par SeNote ET accepté par l'école : rattache SES classes à une classe de l'école. Refusé ou
--     retiré, il ne peut pas revenir seul. C'est ce lien, et l'acceptation de l'élève par l'enseignant, qui font
--     descendre l'horaire sur la tablette ;
--   · élève : lit l'horaire de ses classes acceptées, rien d'autre.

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
-- Vide : toute l'école. Sinon une seule classe (examen, sortie).
alter table public.school_closures add column if not exists group_id uuid references public.school_groups (id) on delete cascade;

-- Journal : qui a changé un horaire, libéré des tablettes ou décidé pour un enseignant. Personne ne peut l'effacer.
create table if not exists public.school_log (
  id        bigint generated always as identity primary key,
  school_id uuid not null references public.schools (id) on delete cascade,
  user_id   uuid references auth.users (id) on delete set null,
  action    text not null,
  detail    text not null default '',
  at        timestamptz not null default now()
);
create index if not exists school_log_school on public.school_log (school_id, id desc);

alter table public.school_classes add column if not exists group_id uuid references public.school_groups (id) on delete set null;
create index if not exists school_classes_group on public.school_classes (group_id) where group_id is not null;

-- Détachée par l'école : cette classe ne peut plus être reliée à cette école par son enseignant.
alter table public.school_classes add column if not exists detached_group uuid references public.school_groups (id) on delete set null;

-- Enseignants d'une école. « rejected » : refusé ou retiré ; seule l'école peut revenir dessus.
create table if not exists public.school_teachers (
  school_id  uuid not null references public.schools (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  asked_at   timestamptz not null default now(),
  decided_at timestamptz,
  primary key (school_id, user_id)
);
create index if not exists school_teachers_user on public.school_teachers (user_id);

do $$
declare t text;
begin
  foreach t in array array['schools', 'school_admins', 'school_groups', 'school_lessons', 'school_closures', 'school_teachers', 'school_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

create or replace function public._tidy(p text, p_length integer) returns text
language sql immutable set search_path = '' as $$
  select left(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), p_length);
$$;

-- Enseignant validé par SeNote et accepté par cette école ? Vérifié à chaque lecture d'horaire, pas seulement au lien.
create or replace function public._teaches_at(p_user uuid, p_school uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public._is_teacher(p_user) and exists (select 1 from public.school_teachers t
    where t.user_id = p_user and t.school_id = p_school and t.status = 'approved');
$$;

create or replace function public._school_log(p_school uuid, p_action text, p_detail text) returns void
language sql security definer set search_path = '' as $$
  insert into public.school_log (school_id, user_id, action, detail) values (p_school, auth.uid(), p_action, left(coalesce(p_detail, ''), 200));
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
    'batches', '[]'::jsonb); -- pages ouvertes d'avant 2.29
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

-- Secours : l'école ne répond pas ou s'est trompée. SeNote libère ses tablettes pour la journée ; c'est écrit au journal.
create or replace function public.admin_free_school(p_school uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_today date;
begin
  perform public._require_admin();
  if char_length(public._tidy(p_reason, 60)) < 3 then raise exception 'reason_missing'; end if;
  select (now() at time zone s.timezone)::date into v_today from public.schools s where s.id = p_school;
  if v_today is null then raise exception 'school_not_found'; end if;
  insert into public.school_closures (school_id, first_day, last_day, label) values (p_school, v_today, v_today, public._tidy(p_reason, 60));
  perform public._school_log(p_school, 'freed', concat_ws(' · ', 'Toute l’école', to_char(v_today, 'DD/MM/YYYY'), public._tidy(p_reason, 60)));
end;
$$;

-- Offrir le Premium à vie à un COMPTE (geste commercial) : il vaut partout. Sans rapport avec les tablettes.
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

/* ── Administration de l'école : classes, horaires, jours sans cours ──────── */

create or replace function public._lessons_json(p_group uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('day', l.weekday, 'start', to_char(l.starts, 'HH24:MI'), 'end', to_char(l.ends, 'HH24:MI'),
                                               'subject', l.subject, 'room', l.room) order by l.weekday, l.starts), '[]'::jsonb)
    from public.school_lessons l where l.group_id = p_group;
$$;

-- Pour une classe : les jours de toute l'école et les siens. Sans classe : tous, avec le nom de la classe.
drop function if exists public._closures_json(uuid);
create or replace function public._closures_json(p_school uuid, p_group uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'from', c.first_day, 'to', c.last_day, 'label', c.label)
           || case when p_group is null and g.id is not null then jsonb_build_object('group', g.id, 'group_name', g.name) else '{}'::jsonb end
           order by c.first_day), '[]'::jsonb)
    from public.school_closures c left join public.school_groups g on g.id = c.group_id
   where c.school_id = p_school and c.last_day >= current_date - 1
     and (case when p_group is null then g.id is null or g.archived_at is null else c.group_id is null or c.group_id = p_group end);
$$;

create or replace function public.school_desk() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public._my_school();
begin
  return (select jsonb_build_object('id', s.id, 'name', s.name, 'city', s.city, 'timezone', s.timezone,
            'closures', public._closures_json(s.id, null),
            'log', (select coalesce(jsonb_agg(jsonb_build_object('action', l.action, 'detail', l.detail, 'at', l.at,
                       'by', case when l.user_id is null then 'Compte supprimé' when exists (select 1 from public.app_admins x where x.user_id = l.user_id) then 'SeNote' else public._account_name(l.user_id) end) order by l.id desc), '[]'::jsonb)
                      from (select * from public.school_log x where x.school_id = s.id order by x.id desc limit 50) l),
            'teachers', (select coalesce(jsonb_agg(jsonb_build_object('user_id', t.user_id, 'name', public._account_name(t.user_id), 'email', u.email,
                           'status', t.status, 'asked_at', t.asked_at,
                           'classes', (select count(*) from public.school_classes c join public.school_groups g on g.id = c.group_id
                                        where c.teacher_id = t.user_id and g.school_id = s.id and c.archived_at is null)) order by t.asked_at), '[]'::jsonb)
                           from public.school_teachers t join auth.users u on u.id = t.user_id where t.school_id = s.id),
            'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'lessons', public._lessons_json(g.id),
                         -- Les enseignants rattachés et le nombre d'élèves : jamais la liste des élèves.
                         'classes', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
                                       'teacher', public._account_name(c.teacher_id),
                                       'members', (select count(*) from public.school_class_members m where m.class_id = c.id)) order by c.name), '[]'::jsonb)
                                       from public.school_classes c where c.group_id = g.id and c.archived_at is null),
                         'detached', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
                                       'teacher', public._account_name(c.teacher_id)) order by c.name), '[]'::jsonb)
                                       from public.school_classes c where c.detached_group = g.id and c.archived_at is null
                                        and public._teaches_at(c.teacher_id, s.id)),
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
  -- Une faute de frappe (« 08:00 – 23:59 ») enfermerait les élèves : 14 heures au plus, du premier au dernier cours.
  if exists (select 1 from public.school_lessons a where a.group_id = v_id group by a.weekday having max(a.ends) - min(a.starts) > interval '14 hours') then
    raise exception 'day_too_long';
  end if;
  perform public._school_log(v_school, case when p_id is null then 'group_new' else 'group_saved' end, v_name);
  return v_id;
end;
$$;

create or replace function public.school_archive_group(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public._my_school();
begin
  update public.school_groups set archived_at = now(), updated_at = now() where id = p_id and school_id = v_school and archived_at is null;
  if not found then raise exception 'group_not_found'; end if;
  perform public._school_log(v_school, 'group_deleted', (select g.name from public.school_groups g where g.id = p_id));
end;
$$;

drop function if exists public.school_add_closure(date, date, text);
create or replace function public.school_add_closure(p_from date, p_to date, p_label text, p_group uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid := public._my_school();
  v uuid;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 200 or p_to < current_date - 1 then raise exception 'bad_dates'; end if;
  if (select count(*) from public.school_closures c where c.school_id = v_school and c.last_day >= current_date) >= 60 then raise exception 'rate_limited'; end if;
  if p_group is not null and not exists (select 1 from public.school_groups g where g.id = p_group and g.school_id = v_school and g.archived_at is null) then
    raise exception 'group_not_found';
  end if;
  insert into public.school_closures (school_id, first_day, last_day, label, group_id)
  values (v_school, p_from, p_to, public._tidy(p_label, 60), p_group) returning id into v;
  perform public._school_log(v_school, 'freed', concat_ws(' · ', coalesce((select g.name from public.school_groups g where g.id = p_group), 'Toute l’école'),
    case when p_from = p_to then to_char(p_from, 'DD/MM/YYYY') else to_char(p_from, 'DD/MM/YYYY') || ' – ' || to_char(p_to, 'DD/MM/YYYY') end, nullif(public._tidy(p_label, 60), '')));
  return v;
end;
$$;

create or replace function public.school_remove_closure(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid := public._my_school();
  v public.school_closures;
begin
  delete from public.school_closures where id = p_id and school_id = v_school returning * into v;
  if v.id is not null then
    perform public._school_log(v_school, 'unfreed', concat_ws(' · ', to_char(v.first_day, 'DD/MM/YYYY'), nullif(v.label, '')));
  end if;
end;
$$;

-- Accepter ou refuser un enseignant. Refuser quelqu'un déjà accepté le retire : ses classes ne suivent plus aucun
-- horaire de l'école. Elles restent, avec leurs élèves et leurs devoirs.
create or replace function public.school_decide_teacher(p_user uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public._my_school();
begin
  if p_approve is null then raise exception 'invalid'; end if;
  if p_approve and not public._is_teacher(p_user) then raise exception 'teacher_gone'; end if;
  update public.school_teachers set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now()
   where school_id = v_school and user_id = p_user;
  if not found then raise exception 'teacher_gone'; end if;
  if not p_approve then
    update public.school_classes c set group_id = null from public.school_groups g
     where c.teacher_id = p_user and g.id = c.group_id and g.school_id = v_school;
  end if;
  perform public._school_log(v_school, case when p_approve then 'teacher_in' else 'teacher_out' end, public._account_name(p_user));
  begin
    perform public._notify(p_user, 'admin', case when p_approve then 'École : tu es accepté' else 'École : accès retiré ou refusé' end,
      (select left(s.name, 80) from public.schools s where s.id = v_school), 'school-teacher', '');
  exception when others then
    null;
  end;
end;
$$;

-- Une classe rattachée par erreur : elle ne suit plus cet horaire, et son enseignant ne peut pas la relier seul.
create or replace function public.school_detach_class(p_class uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public._my_school();
begin
  update public.school_classes c set detached_group = c.group_id, group_id = null from public.school_groups g
   where c.id = p_class and g.id = c.group_id and g.school_id = v_school;
  if found then perform public._school_log(v_school, 'class_out', (select c.name from public.school_classes c where c.id = p_class)); end if;
end;
$$;

create or replace function public.school_reattach_class(p_class uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public._my_school();
begin
  update public.school_classes c set group_id = c.detached_group, detached_group = null from public.school_groups g
   where c.id = p_class and g.id = c.detached_group and g.school_id = v_school and g.archived_at is null and c.archived_at is null
     and c.group_id is null and public._teaches_at(c.teacher_id, v_school);
  if not found then raise exception 'class_not_found'; end if;
  perform public._school_log(v_school, 'class_in', (select c.name from public.school_classes c where c.id = p_class));
end;
$$;

/* ── Enseignant : entrer dans une école, puis rattacher ses classes ───────── */

-- Le nom et la ville de chaque école ; ses classes seulement une fois accepté.
create or replace function public.teacher_schools() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not public._is_teacher(v_uid) then raise exception 'not_a_teacher'; end if;
  return jsonb_build_object(
    'schools', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'city', s.city, 'status', coalesce(t.status, 'none'),
                          'groups', case when t.status = 'approved' then
                             (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name) order by g.name), '[]'::jsonb)
                                from public.school_groups g where g.school_id = s.id and g.archived_at is null) else '[]'::jsonb end)
                        order by s.name), '[]'::jsonb)
                  from public.schools s left join public.school_teachers t on t.school_id = s.id and t.user_id = v_uid),
    'links', (select coalesce(jsonb_object_agg(c.sync_id, c.group_id), '{}'::jsonb)
                from public.school_classes c join public.school_groups g on g.id = c.group_id and g.archived_at is null
               where c.teacher_id = v_uid));
end;
$$;

create or replace function public.teacher_join_school(p_school uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  a record;
begin
  if v_uid is null or not public._is_teacher(v_uid) then raise exception 'not_a_teacher'; end if;
  if not exists (select 1 from public.schools s where s.id = p_school) then raise exception 'school_not_found'; end if;
  if (select count(*) from public.school_teachers t where t.user_id = v_uid and t.status = 'pending') >= 5 then raise exception 'rate_limited'; end if;
  insert into public.school_teachers (school_id, user_id) values (p_school, v_uid) on conflict do nothing;
  if found then
    begin
      for a in select x.user_id from public.school_admins x where x.school_id = p_school and x.status = 'approved' loop
        perform public._notify(a.user_id, 'admin', 'Un enseignant demande à entrer', left(public._account_name(v_uid), 80), 'school-teacher:' || v_uid, 'page=ecole');
      end loop;
    exception when others then
      null;
    end;
  end if;
  return (select t.status from public.school_teachers t where t.school_id = p_school and t.user_id = v_uid);
end;
$$;

create or replace function public.teacher_link_class(p_sync_id text, p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_school uuid;
begin
  if v_uid is null or not public._is_teacher(v_uid) then raise exception 'not_a_teacher'; end if;
  if p_group is not null then
    select g.school_id into v_school from public.school_groups g where g.id = p_group and g.archived_at is null;
    -- Même réponse pour « n'existe pas » et « pas accepté » : on n'apprend rien d'une autre école.
    if v_school is null or not public._teaches_at(v_uid, v_school) then raise exception 'group_not_found'; end if;
    if exists (select 1 from public.school_classes c join public.school_groups g on g.id = c.detached_group
                where c.teacher_id = v_uid and c.sync_id = upper(p_sync_id) and g.school_id = v_school) then
      raise exception 'class_detached';
    end if;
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
                         'lessons', public._lessons_json(g.id), 'closures', public._closures_json(s.id, g.id)) order by s.name, g.name), '[]'::jsonb)
                 from public.school_groups g join public.schools s on s.id = g.school_id
                where g.archived_at is null and exists (
                  select 1 from public.school_class_members m join public.school_classes c on c.id = m.class_id
                   where m.user_id = v_uid and c.group_id = g.id and c.archived_at is null
                     and public._teaches_at(c.teacher_id, s.id))));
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
  elsif tg_table_name = 'school_teachers' then
    -- L'enseignant, l'administration de l'école, et les élèves qui suivaient cet horaire.
    perform public._class_signal(array(select a.user_id from public.school_admins a where a.school_id = v.school_id and a.status = 'approved')
      || array(select m.user_id from public.school_class_members m join public.school_classes c on c.id = m.class_id where c.teacher_id = v.user_id)
      || v.user_id);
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
drop trigger if exists school_teachers_signal on public.school_teachers;
create trigger school_teachers_signal after insert or update or delete on public.school_teachers for each row execute function public._signal_timetable();
drop trigger if exists school_classes_group_signal on public.school_classes;
create trigger school_classes_group_signal after update on public.school_classes for each row
  when (old.group_id is distinct from new.group_id or old.archived_at is distinct from new.archived_at)
  execute function public._signal_timetable();

revoke all on function public._tidy(text, integer), public._my_school(), public._teaches_at(uuid, uuid), public._lessons_json(uuid), public._closures_json(uuid, uuid), public._school_log(uuid, text, text),
  public._signal_timetable() from public, anon, authenticated;

revoke all on function public.my_school_access(), public.ask_school_admin(text, text), public.admin_schools(),
  public.admin_decide_school(uuid, boolean, text, text, uuid), public.admin_revoke_school(uuid),
  public.admin_grant_lifetime(text), public.admin_free_school(uuid, text), public.school_desk(), public.school_decide_teacher(uuid, boolean), public.school_reattach_class(uuid), public.teacher_join_school(uuid),
  public.school_save_group(uuid, text, jsonb), public.school_archive_group(uuid), public.school_add_closure(date, date, text, uuid),
  public.school_remove_closure(uuid), public.school_detach_class(uuid), public.teacher_schools(),
  public.teacher_link_class(text, uuid), public.my_timetable() from public, anon;
grant execute on function public.my_school_access(), public.ask_school_admin(text, text), public.admin_schools(),
  public.admin_decide_school(uuid, boolean, text, text, uuid), public.admin_revoke_school(uuid),
  public.admin_grant_lifetime(text), public.admin_free_school(uuid, text), public.school_desk(), public.school_decide_teacher(uuid, boolean), public.school_reattach_class(uuid), public.teacher_join_school(uuid),
  public.school_save_group(uuid, text, jsonb), public.school_archive_group(uuid), public.school_add_closure(date, date, text, uuid),
  public.school_remove_closure(uuid), public.school_detach_class(uuid), public.teacher_schools(),
  public.teacher_link_class(text, uuid), public.my_timetable() to authenticated;
