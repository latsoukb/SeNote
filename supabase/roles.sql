-- Rôles des comptes (enseignant, élève, autre), validation des enseignants et classes.
-- À exécuter APRÈS profiles.sql. Rejouable sans danger.
--
-- Sécurité : aucune table n'est modifiable par l'app. Tout passe par les fonctions ci-dessous, qui
-- vérifient l'identité (auth.uid()). Choisir « enseignant » ne donne AUCUN droit : il faut en plus
-- une validation, écrite à la main par l'administrateur (voir la fin du fichier).

create table if not exists public.account_roles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       text not null check (role in ('teacher', 'student', 'other')),
  chosen_at  timestamptz not null default now(),
  changed_at timestamptz
);

create table if not exists public.teacher_approvals (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  approved_at timestamptz not null default now()
);

create table if not exists public.school_classes (
  id         uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  -- Identifiant de la classe dans JokkoNote (messages) ; propre à chaque enseignant.
  sync_id    text not null check (sync_id ~ '^[A-Z0-9-]{1,40}$'),
  name       text not null,
  level      text check (level in ('ci','cp','ce1','ce2','cm1','cm2','6e','5e','4e','3e','2nde','1re','tle','l1','l2','l3','m1','m2','doctorat')),
  series     text check (series in ('L','S1','S2','S3')),
  join_code  text not null unique,
  created_at timestamptz not null default now(),
  unique (teacher_id, sync_id)
);

-- Une classe ne s'efface pas : elle s'archive (élèves, devoirs, copies et notes restent), puis se restaure.
alter table public.school_classes add column if not exists archived_at timestamptz;

-- Supprimer le compte d'un enseignant n'efface rien : ses classes restent, sans enseignant, et sont archivées.
alter table public.school_classes alter column teacher_id drop not null;
alter table public.school_classes drop constraint if exists school_classes_teacher_id_fkey;
alter table public.school_classes add constraint school_classes_teacher_id_fkey
  foreign key (teacher_id) references auth.users (id) on delete set null;

create or replace function public._archive_classes_of_deleted()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.school_classes set archived_at = coalesce(archived_at, now()) where teacher_id = old.id;
  return old;
end;
$$;
revoke all on function public._archive_classes_of_deleted() from public, anon, authenticated;
drop trigger if exists archive_classes_of_deleted on auth.users;
create trigger archive_classes_of_deleted before delete on auth.users
  for each row execute function public._archive_classes_of_deleted();

-- Demandes refusées (la ligne reste ; une nouvelle demande, faite ensuite, réapparaît).
create table if not exists public.teacher_rejections (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  rejected_at timestamptz not null default now()
);

-- Administrateurs de SeNote. Aucune écriture depuis l'app : voir set_admin() à la fin du fichier.
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.school_class_members (
  class_id     uuid not null references public.school_classes (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  display_name text not null,
  joined_at    timestamptz not null default now(),
  primary key (class_id, user_id)
);

alter table public.account_roles enable row level security;
alter table public.teacher_approvals enable row level security;
alter table public.school_classes enable row level security;
alter table public.school_class_members enable row level security;
alter table public.teacher_rejections enable row level security;
alter table public.app_admins enable row level security;
revoke all on public.teacher_rejections, public.app_admins from anon, authenticated;
revoke all on public.account_roles, public.teacher_approvals, public.school_classes, public.school_class_members
  from anon, authenticated;

create or replace function public._is_teacher(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_roles r join public.teacher_approvals a using (user_id)
                  where r.user_id = p_user and r.role = 'teacher');
$$;

-- Une demande « enseignant » est refusée tant que le compte n'en a pas refait une.
create or replace function public._is_rejected(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teacher_rejections x join public.account_roles r using (user_id)
                  where x.user_id = p_user and x.rejected_at >= coalesce(r.changed_at, r.chosen_at));
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_admins a where a.user_id = auth.uid());
$$;

-- La classe qui fixe le niveau d'un compte : la dernière rejointe qui a un niveau. Un enseignant validé n'est pas concerné.
create or replace function public._imposed_class(p_user uuid)
returns table (name text, level text, series text)
language sql stable security definer set search_path = '' as $$
  select c.name, c.level, c.series
    from public.school_class_members m join public.school_classes c on c.id = m.class_id
   where m.user_id = p_user and c.level is not null and c.archived_at is null and not public._is_teacher(p_user)
   order by m.joined_at desc, c.id
   limit 1;
$$;

create or replace function public.my_account()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select r.role into v_role from public.account_roles r where r.user_id = v_uid;
  return jsonb_build_object(
    'user_id', v_uid,
    'role', v_role,
    'teacher', case when v_role is distinct from 'teacher' then 'none'
                    when public._is_teacher(v_uid) then 'approved'
                    when public._is_rejected(v_uid) then 'rejected' else 'pending' end,
    'admin', public.is_admin(),
    'requests', case when public.is_admin() then (
                  select count(*) from public.account_roles r where r.role = 'teacher' and not public._is_teacher(r.user_id)
                     and not public._is_rejected(r.user_id)) else 0 end,
    'class', (select to_jsonb(k) from public._imposed_class(v_uid) k),
    'classes', (select coalesce(jsonb_agg(c.name order by c.name), '[]'::jsonb)
                  from public.school_class_members m join public.school_classes c on c.id = m.class_id
                 where m.user_id = v_uid and c.archived_at is null));
end;
$$;

-- Inscription : un seul premier choix.
create or replace function public.choose_role(p_role text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_role is null or p_role not in ('teacher', 'student', 'other') then raise exception 'invalid_role'; end if;
  insert into public.account_roles (user_id, role) values (v_uid, p_role) on conflict (user_id) do nothing;
  if not found then raise exception 'role_already_chosen'; end if;
  return public.my_account();
end;
$$;

-- Changement depuis les Réglages : p_from doit être le rôle actuel (confirmation d'un écran à jour).
create or replace function public.change_role(p_from text, p_to text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_to is null or p_to not in ('teacher', 'student', 'other') then raise exception 'invalid_role'; end if;
  update public.account_roles set role = p_to, changed_at = now()
   where user_id = v_uid and role = p_from and role <> p_to;
  if not found then raise exception 'role_changed_elsewhere'; end if;
  return public.my_account();
end;
$$;

-- Élève (ou autre) : rejoindre une classe avec le code donné par l'enseignant. On n'en sort pas seul :
-- sinon le niveau imposé ne le serait pas. L'enseignant retire les membres.
create or replace function public.join_class(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_class uuid;
  v_name text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.account_roles r where r.user_id = v_uid) then raise exception 'role_missing'; end if;
  select c.id into v_class from public.school_classes c
   where c.join_code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) and c.archived_at is null;
  if v_class is null then raise exception 'class_not_found'; end if;
  select coalesce(nullif(to_jsonb(u) -> 'raw_user_meta_data' ->> 'full_name', ''), u.email, 'Élève')
    into v_name from auth.users u where u.id = v_uid;
  insert into public.school_class_members (class_id, user_id, display_name)
  values (v_class, v_uid, left(v_name, 80))
  on conflict (class_id, user_id) do nothing;
  return public.my_account();
end;
$$;

-- JokkoNote : créer ou modifier une de SES classes. Réservé aux enseignants validés.
create or replace function public.teacher_save_class(p_sync_id text, p_name text, p_level text, p_series text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_hex text := replace(gen_random_uuid()::text, '-', '');
  v_code text := '';
  v_row public.school_classes;
begin
  if v_uid is null or not public._is_teacher(v_uid) then raise exception 'not_a_teacher'; end if;
  if exists (select 1 from public.school_classes c
              where c.teacher_id = v_uid and c.sync_id = upper(p_sync_id) and c.archived_at is not null) then
    raise exception 'class_archived';
  end if;
  -- 8 caractères tirés au sort, sans 0/O ni 1/I (octets 0 à 5 et 10 à 11 : entièrement aléatoires).
  for i in 0..7 loop
    v_code := v_code || substr(v_alphabet,
      1 + (('x' || substr(v_hex, 1 + 2 * (array[0,1,2,3,4,5,10,11])[i + 1], 2))::bit(8)::int % 32), 1);
  end loop;
  insert into public.school_classes (teacher_id, sync_id, name, level, series, join_code)
  values (v_uid, upper(p_sync_id), left(coalesce(nullif(trim(p_name), ''), upper(p_sync_id)), 80),
          nullif(p_level, ''),
          case when p_level in ('2nde', '1re', 'tle') then nullif(p_series, '') end,
          v_code)
  on conflict (teacher_id, sync_id) do update
    set name = excluded.name, level = excluded.level, series = excluded.series
  returning * into v_row;
  return jsonb_build_object('sync_id', v_row.sync_id, 'name', v_row.name, 'level', v_row.level,
                            'series', v_row.series, 'join_code', v_row.join_code);
end;
$$;

create or replace function public.teacher_classes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not public._is_teacher(v_uid) then raise exception 'not_a_teacher'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
            'id', c.id, 'sync_id', c.sync_id, 'name', c.name, 'level', c.level, 'series', c.series,
            'join_code', c.join_code,
            'members', (select coalesce(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', m.display_name)
                                                  order by m.display_name), '[]'::jsonb)
                          from public.school_class_members m where m.class_id = c.id))
            order by c.name), '[]'::jsonb)
            from public.school_classes c where c.teacher_id = v_uid and c.archived_at is null);
end;
$$;

create or replace function public.teacher_archived_classes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not public._is_teacher(v_uid) then raise exception 'not_a_teacher'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('sync_id', c.sync_id, 'name', c.name) order by c.name), '[]'::jsonb)
            from public.school_classes c where c.teacher_id = v_uid and c.archived_at is not null);
end;
$$;

create or replace function public.teacher_remove_member(p_class uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public._is_teacher(auth.uid()) then raise exception 'not_a_teacher'; end if;
  delete from public.school_class_members m using public.school_classes c
   where m.class_id = p_class and m.user_id = p_user and c.id = p_class and c.teacher_id = auth.uid();
end;
$$;

create or replace function public.teacher_delete_class(p_sync_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public._is_teacher(auth.uid()) then raise exception 'not_a_teacher'; end if;
  -- « Supprimer » = archiver. Le nom de la fonction reste celui qu'appellent les versions déjà en ligne.
  update public.school_classes set archived_at = coalesce(archived_at, now())
   where teacher_id = auth.uid() and sync_id = upper(p_sync_id);
end;
$$;

create or replace function public.teacher_restore_class(p_sync_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public._is_teacher(auth.uid()) then raise exception 'not_a_teacher'; end if;
  update public.school_classes set archived_at = null where teacher_id = auth.uid() and sync_id = upper(p_sync_id);
end;
$$;

-- SeNia (serveur seulement) : le niveau imposé à ce compte, ou null s'il est libre de le choisir.
create or replace function public.senia_context(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('level', k.level, 'series', k.series) from public._imposed_class(p_user) k;
$$;

-- Administrateur (SQL Editor) : voir les demandes, valider, retirer.
create or replace function public.teacher_requests()
returns table (email text, asked_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select u.email::text, coalesce(r.changed_at, r.chosen_at)
    from public.account_roles r join auth.users u on u.id = r.user_id
   where r.role = 'teacher' and not exists (select 1 from public.teacher_approvals a where a.user_id = r.user_id)
     and not public._is_rejected(r.user_id)
   order by 2;
$$;

create or replace function public.approve_teacher(p_email text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  select u.id into v_user from auth.users u join public.account_roles r on r.user_id = u.id
   where lower(u.email) = lower(trim(p_email)) and r.role = 'teacher';
  if v_user is null then raise exception 'Aucun compte « enseignant » avec cet e-mail'; end if;
  insert into public.teacher_approvals (user_id) values (v_user) on conflict do nothing;
  delete from public.teacher_rejections where user_id = v_user;
  return 'Validé : ' || p_email;
end;
$$;

create or replace function public.revoke_teacher(p_email text)
returns void language sql security definer set search_path = '' as $$
  delete from public.teacher_approvals a using auth.users u
   where u.id = a.user_id and lower(u.email) = lower(trim(p_email));
$$;

-- Désigne l'administrateur (SQL Editor seulement). L'adresse n'est jamais écrite dans le dépôt.
create or replace function public.set_admin(p_email text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  select u.id into v_user from auth.users u where lower(u.email) = lower(trim(p_email));
  if v_user is null then raise exception 'Aucun compte avec cet e-mail : connecte-toi d''abord une fois à SeNote'; end if;
  insert into public.app_admins (user_id) values (v_user) on conflict do nothing;
  return 'Administrateur : ' || p_email;
end;
$$;
revoke all on function public.set_admin(text), public._is_rejected(uuid) from public, anon, authenticated;
grant execute on function public.set_admin(text) to service_role;
revoke all on function public.is_admin(), public.teacher_archived_classes() from public, anon;
grant execute on function public.is_admin(), public.teacher_archived_classes() to authenticated;

revoke all on function public._is_teacher(uuid), public._imposed_class(uuid), public.senia_context(uuid),
  public.teacher_requests(), public.approve_teacher(text), public.revoke_teacher(text)
  from public, anon, authenticated;
grant execute on function public.senia_context(uuid), public.teacher_requests(),
  public.approve_teacher(text), public.revoke_teacher(text) to service_role;

revoke all on function public.my_account(), public.choose_role(text), public.change_role(text, text),
  public.join_class(text), public.teacher_save_class(text, text, text, text), public.teacher_classes(),
  public.teacher_remove_member(uuid, uuid), public.teacher_delete_class(text), public.teacher_restore_class(text)
  from public, anon;
grant execute on function public.my_account(), public.choose_role(text), public.change_role(text, text),
  public.join_class(text), public.teacher_save_class(text, text, text, text), public.teacher_classes(),
  public.teacher_remove_member(uuid, uuid), public.teacher_delete_class(text), public.teacher_restore_class(text)
  to authenticated;

-- Pour valider un enseignant :
--   select * from public.teacher_requests();
--   select public.approve_teacher('prof@exemple.sn');
