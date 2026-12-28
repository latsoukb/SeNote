-- Rôles des comptes SeNote (élève, autre), accès enseignant à JokkoNote et classes.
-- À exécuter APRÈS profiles.sql. Rejouable sans danger.
--
-- Sécurité : aucune table n'est modifiable par l'app. Tout passe par les fonctions ci-dessous, qui
-- vérifient l'identité (auth.uid()). L'accès enseignant se demande dans JokkoNote et ne dépend pas du rôle
-- SeNote : la demande seule ne donne AUCUN droit, il faut la validation de l'administrateur.

create table if not exists public.account_roles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       text not null,
  chosen_at  timestamptz not null default now(),
  changed_at timestamptz
);

create table if not exists public.teacher_approvals (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  approved_at timestamptz not null default now()
);

-- Demandes d'accès enseignant, faites dans JokkoNote. Le rôle SeNote du compte (élève, autre) n'y change rien.
create table if not exists public.teacher_asks (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  asked_at timestamptz not null default now()
);
alter table public.teacher_asks enable row level security;
revoke all on public.teacher_asks from anon, authenticated;
-- Avant 2.26, « enseignant » était un rôle SeNote : la demande est reprise telle quelle, le compte devient « autre ».
insert into public.teacher_asks (user_id, asked_at)
  select r.user_id, coalesce(r.changed_at, r.chosen_at) from public.account_roles r where r.role = 'teacher'
  on conflict (user_id) do nothing;
update public.account_roles set role = 'other' where role = 'teacher';
alter table public.account_roles drop constraint if exists account_roles_role_check;
alter table public.account_roles add constraint account_roles_role_check check (role in ('student', 'other'));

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

-- Demandes d'adhésion : rejoindre une classe se demande, l'enseignant accepte ou refuse. Tant que la demande
-- n'est pas acceptée, le compte n'est PAS membre : ni devoirs, ni niveau, ni liste d'élèves.
create table if not exists public.school_join_requests (
  class_id     uuid not null references public.school_classes (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  display_name text not null,
  status       text not null default 'pending' check (status in ('pending', 'rejected')),
  requested_at timestamptz not null default now(),
  decided_at   timestamptz,
  primary key (class_id, user_id)
);
create index if not exists school_join_requests_user_idx on public.school_join_requests (user_id);
alter table public.school_join_requests enable row level security;
revoke all on public.school_join_requests from anon, authenticated;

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
  select exists (select 1 from public.teacher_asks q join public.teacher_approvals a using (user_id) where q.user_id = p_user);
$$;

-- Une demande est refusée tant que le compte n'en a pas refait une.
create or replace function public._is_rejected(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teacher_rejections x join public.teacher_asks q using (user_id)
                  where x.user_id = p_user and x.rejected_at >= q.asked_at);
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
    'teacher', case when not exists (select 1 from public.teacher_asks q where q.user_id = v_uid) then 'none'
                    when public._is_teacher(v_uid) then 'approved'
                    when public._is_rejected(v_uid) then 'rejected' else 'pending' end,
    'admin', public.is_admin(),
    'requests', case when public.is_admin() then (
                  select count(*) from public.teacher_asks r where not public._is_teacher(r.user_id)
                     and not public._is_rejected(r.user_id)) else 0 end,
    'class', (select to_jsonb(k) from public._imposed_class(v_uid) k),
    'classes', (select coalesce(jsonb_agg(c.name order by c.name), '[]'::jsonb)
                  from public.school_class_members m join public.school_classes c on c.id = m.class_id
                 where m.user_id = v_uid and c.archived_at is null),
    'join_requests', (select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'status', q.status)
                                                order by q.requested_at desc), '[]'::jsonb)
                        from public.school_join_requests q join public.school_classes c on c.id = q.class_id
                       where q.user_id = v_uid and c.archived_at is null));
end;
$$;

-- JokkoNote : demander l'accès enseignant (ou le redemander après un refus).
create or replace function public.ask_teacher()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if public._is_rejected(v_uid) then
    update public.teacher_asks set asked_at = clock_timestamp() where user_id = v_uid;
  else
    insert into public.teacher_asks (user_id) values (v_uid) on conflict (user_id) do nothing;
  end if;
  return public.my_account();
end;
$$;

-- Inscription : un seul premier choix. 'teacher' ne vient plus que des versions d'avant 2.26 : rôle « autre » et demande.
create or replace function public.choose_role(p_role text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_role is null or p_role not in ('teacher', 'student', 'other') then raise exception 'invalid_role'; end if;
  insert into public.account_roles (user_id, role) values (v_uid, case when p_role = 'teacher' then 'other' else p_role end)
  on conflict (user_id) do nothing;
  if not found then raise exception 'role_already_chosen'; end if;
  if p_role = 'teacher' then return public.ask_teacher(); end if;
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
  -- Bouton « Demander un accès » des versions d'avant 2.26 : le rôle SeNote ne bouge pas.
  if p_to = 'teacher' then
    if not exists (select 1 from public.account_roles r where r.user_id = v_uid and r.role = p_from) then
      raise exception 'role_changed_elsewhere';
    end if;
    return public.ask_teacher();
  end if;
  update public.account_roles set role = p_to, changed_at = now()
   where user_id = v_uid and role = p_from and role <> p_to;
  if not found then raise exception 'role_changed_elsewhere'; end if;
  return public.my_account();
end;
$$;

-- Une notification ratée (ou notifications non installées) ne fait jamais échouer l'action.
create or replace function public._class_notify(p_user uuid, p_type text, p_title text, p_body text, p_tag text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._notify(p_user, p_type, left(p_title, 80), left(p_body, 160), p_tag, 'view=devoirs');
exception when others then
  return;
end;
$$;

-- Le nom qu'une personne montre : celui qu'elle a choisi (chat.sql), sinon celui de Google ; jamais une adresse e-mail.
-- Une seule règle pour les classes, les messages, l'école et l'administration. null si elle n'en a aucun.
create or replace function public._shown_name(p_user uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_name text;
begin
  if to_regclass('public.display_names') is not null then
    execute 'select name from public.display_names where user_id = $1' into v_name using p_user;
  end if;
  if v_name is null then
    select nullif(btrim(to_jsonb(u) -> 'raw_user_meta_data' ->> 'full_name'), '') into v_name from auth.users u where u.id = p_user;
    if position('@' in v_name) > 0 then v_name := null; end if;
  end if;
  return v_name;
end;
$$;
revoke all on function public._shown_name(uuid) from public, anon, authenticated;

-- Élève (ou autre) : DEMANDER à rejoindre une classe avec le code donné par l'enseignant. On n'en sort pas seul :
-- sinon le niveau imposé ne le serait pas. L'enseignant retire les membres.
-- Même nom qu'avant : les versions déjà ouvertes envoient elles aussi une demande, jamais une inscription directe.
create or replace function public.join_class(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_class public.school_classes;
  v_name text;
  v_old public.school_join_requests;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.account_roles r where r.user_id = v_uid) then raise exception 'role_missing'; end if;
  select * into v_class from public.school_classes c
   where c.join_code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) and c.archived_at is null;
  if v_class.id is null then raise exception 'class_not_found'; end if;
  if v_class.teacher_id = v_uid then raise exception 'own_class'; end if;
  if exists (select 1 from public.school_class_members m where m.class_id = v_class.id and m.user_id = v_uid) then
    return public.my_account();
  end if;
  select * into v_old from public.school_join_requests q where q.class_id = v_class.id and q.user_id = v_uid;
  if v_old.status = 'pending' then return public.my_account(); end if;
  if (select count(*) from public.school_join_requests q where q.user_id = v_uid and q.status = 'pending') >= 10 then
    raise exception 'too_many_requests';
  end if;
  v_name := coalesce(public._shown_name(v_uid), 'Élève');
  insert into public.school_join_requests (class_id, user_id, display_name)
  values (v_class.id, v_uid, left(v_name, 80))
  on conflict (class_id, user_id) do update
    set status = 'pending', requested_at = now(), decided_at = null, display_name = excluded.display_name;
  -- Redemander aussitôt après un refus ne fait pas sonner le professeur à répétition.
  if v_old.decided_at is null or v_old.decided_at < now() - interval '1 hour' then
    perform public._class_notify(v_class.teacher_id, 'class', 'Demande d’adhésion · ' || v_class.name,
      left(v_name, 80) || ' veut rejoindre ta classe', 'join:' || v_class.id);
  end if;
  return public.my_account();
end;
$$;

-- L'enseignant accepte ou refuse, après avoir lu le nom affiché et l'adresse e-mail (teacher_classes).
create or replace function public.teacher_decide_join(p_class uuid, p_user uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_class text;
  v_name text;
begin
  if v_uid is null or not public._is_teacher(v_uid) then raise exception 'not_a_teacher'; end if;
  if p_accept is null then raise exception 'invalid'; end if;
  select c.name into v_class from public.school_classes c
   where c.id = p_class and c.teacher_id = v_uid and c.archived_at is null;
  if v_class is null then raise exception 'class_not_found'; end if;
  select q.display_name into v_name from public.school_join_requests q
   where q.class_id = p_class and q.user_id = p_user and q.status = 'pending' for update;
  if not found then raise exception 'request_not_found'; end if;
  if p_accept then
    insert into public.school_class_members (class_id, user_id, display_name)
    values (p_class, p_user, v_name) on conflict (class_id, user_id) do nothing;
    delete from public.school_join_requests where class_id = p_class and user_id = p_user;
    perform public._class_notify(p_user, 'devoir', 'Demande acceptée', 'Tu es dans la classe ' || v_class, 'join:' || p_class);
  else
    update public.school_join_requests set status = 'rejected', decided_at = now()
     where class_id = p_class and user_id = p_user;
    perform public._class_notify(p_user, 'devoir', 'Demande refusée', 'Classe ' || v_class, 'join:' || p_class);
  end if;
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
                          from public.school_class_members m where m.class_id = c.id),
            'requests', (select coalesce(jsonb_agg(jsonb_build_object(
                             'user_id', q.user_id, 'name', q.display_name, 'email', u.email, 'requested_at', q.requested_at)
                             order by q.requested_at), '[]'::jsonb)
                           from public.school_join_requests q join auth.users u on u.id = q.user_id
                          where q.class_id = c.id and q.status = 'pending'))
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
  -- Retiré : pour revenir, il faut redemander.
  delete from public.school_join_requests q using public.school_classes c
   where q.class_id = p_class and q.user_id = p_user and c.id = p_class and c.teacher_id = auth.uid();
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
  select u.email::text, r.asked_at
    from public.teacher_asks r join auth.users u on u.id = r.user_id
   where not exists (select 1 from public.teacher_approvals a where a.user_id = r.user_id)
     and not public._is_rejected(r.user_id)
   order by 2;
$$;

create or replace function public.approve_teacher(p_email text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  select u.id into v_user from auth.users u join public.teacher_asks r on r.user_id = u.id
   where lower(u.email) = lower(trim(p_email));
  if v_user is null then raise exception 'Aucune demande d''accès enseignant avec cet e-mail'; end if;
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
  public.teacher_requests(), public.approve_teacher(text), public.revoke_teacher(text),
  public._class_notify(uuid, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.teacher_decide_join(uuid, uuid, boolean) from public, anon;
grant execute on function public.teacher_decide_join(uuid, uuid, boolean) to authenticated;
grant execute on function public.senia_context(uuid), public.teacher_requests(),
  public.approve_teacher(text), public.revoke_teacher(text) to service_role;

revoke all on function public.my_account(), public.ask_teacher(), public.choose_role(text), public.change_role(text, text),
  public.join_class(text), public.teacher_save_class(text, text, text, text), public.teacher_classes(),
  public.teacher_remove_member(uuid, uuid), public.teacher_delete_class(text), public.teacher_restore_class(text)
  from public, anon;
grant execute on function public.my_account(), public.ask_teacher(), public.choose_role(text), public.change_role(text, text),
  public.join_class(text), public.teacher_save_class(text, text, text, text), public.teacher_classes(),
  public.teacher_remove_member(uuid, uuid), public.teacher_delete_class(text), public.teacher_restore_class(text)
  to authenticated;

-- Pour valider un enseignant :
--   select * from public.teacher_requests();
--   select public.approve_teacher('prof@exemple.sn');
