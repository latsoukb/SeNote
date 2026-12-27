-- Devoirs : un enseignant validé dépose un devoir dans SA classe, chaque élève remet sa copie, l'enseignant la
-- corrige, la note et la renvoie. À exécuter APRÈS roles.sql et notify.sql. Rejouable sans danger.
--
-- Sécurité : aucune table n'est lisible ni modifiable par l'app. Tout passe par les fonctions ci-dessous,
-- qui vérifient l'identité (auth.uid()). Les fichiers sont privés et jamais écrasés :
--   sujets/<enseignant>/<uuid>.pdf              lu par l'enseignant et sa classe
--   copies/<devoir>/<élève>/<uuid>.pdf          lu par cet élève et l'enseignant du devoir
--   corriges/<devoir>/<élève>/<uuid>.pdf        lu par l'enseignant ; par l'élève une fois la copie renvoyée
-- Les dates de remise sont celles du SERVEUR.

create table if not exists public.devoirs (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.school_classes (id),
  teacher_id   uuid not null references auth.users (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 120),
  instructions text not null default '' check (char_length(instructions) <= 4000),
  file_path    text,
  file_name    text check (char_length(file_name) <= 120),
  due_at       timestamptz not null,
  max_mark     numeric not null default 20 check (max_mark between 1 and 1000),
  created_at   timestamptz not null default now(),
  reminded_at  timestamptz
);
create index if not exists devoirs_class_idx on public.devoirs (class_id, due_at);
-- Effacer une classe qui a des devoirs est refusé (« no action » laisse passer la suppression d'un compte).
alter table public.devoirs drop constraint if exists devoirs_class_id_fkey;
alter table public.devoirs add constraint devoirs_class_id_fkey foreign key (class_id) references public.school_classes (id);

-- « Supprimer » un devoir l'archive ; copies, notes et fichiers restent. Restaurable.
alter table public.devoirs add column if not exists archived_at timestamptz;
-- Le compte de l'enseignant peut disparaître : le devoir et les copies restent.
alter table public.devoirs alter column teacher_id drop not null;
alter table public.devoirs drop constraint if exists devoirs_teacher_id_fkey;
alter table public.devoirs add constraint devoirs_teacher_id_fkey
  foreign key (teacher_id) references auth.users (id) on delete set null;

-- Destinataires : toute la classe (`targeted` faux), ou seulement les élèves de `devoir_targets`. Le choix est une
-- colonne à part : si le seul élève choisi supprime son compte, le devoir ne s'ouvre pas à toute la classe.
alter table public.devoirs add column if not exists targeted boolean not null default false;
create table if not exists public.devoir_targets (
  devoir_id uuid not null references public.devoirs (id) on delete cascade,
  user_id   uuid not null references auth.users (id) on delete cascade,
  primary key (devoir_id, user_id)
);

create table if not exists public.devoir_copies (
  devoir_id      uuid not null references public.devoirs (id) on delete cascade,
  student_id     uuid not null references auth.users (id) on delete cascade,
  student_name   text not null,
  file_path      text not null,
  submitted_at   timestamptz not null default now(),
  mark           numeric,
  comment        text not null default '' check (char_length(comment) <= 2000),
  corrected_path text,
  graded_at      timestamptz,
  returned_at    timestamptz,
  primary key (devoir_id, student_id)
);

-- La copie et la note d'un élève restent dans la classe même si son compte est supprimé.
alter table public.devoir_copies drop constraint if exists devoir_copies_student_id_fkey;

alter table public.devoirs enable row level security;
alter table public.devoir_copies enable row level security;
alter table public.devoir_targets enable row level security;
revoke all on public.devoirs, public.devoir_copies, public.devoir_targets from anon, authenticated;

-- Outils internes ----------------------------------------------------------------------------------

create or replace function public._devoir_owner(p_devoir uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public._is_teacher(p_user)
     and exists (select 1 from public.devoirs d where d.id = p_devoir and d.teacher_id = p_user);
$$;

-- Les élèves à qui ce devoir est donné (encore dans la classe).
create or replace function public._devoir_people(p_devoir uuid)
returns table (user_id uuid, display_name text) language sql stable security definer set search_path = '' as $$
  select m.user_id, m.display_name
    from public.devoirs d join public.school_class_members m on m.class_id = d.class_id
   where d.id = p_devoir and m.user_id is distinct from d.teacher_id
     and (not d.targeted or exists (select 1 from public.devoir_targets t where t.devoir_id = d.id and t.user_id = m.user_id));
$$;

create or replace function public._devoir_member(p_devoir uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public._devoir_people(p_devoir) p where p.user_id = p_user);
$$;

create or replace function public._devoir_archived(p_devoir uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.devoirs d join public.school_classes k on k.id = d.class_id
                  where d.id = p_devoir and k.archived_at is not null);
$$;

-- Une copie de ce compte suffit pour revoir le devoir, même après avoir quitté la classe.
create or replace function public._devoir_has_copy(p_devoir uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.devoir_copies c where c.devoir_id = p_devoir and c.student_id = p_user);
$$;

-- Une notification ratée (ou notifications non installées) ne fait jamais échouer l'action.
create or replace function public._devoir_notify(p_user uuid, p_title text, p_body text, p_tag text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._notify(p_user, 'devoir', left(p_title, 80), p_body, p_tag,
    -- La notification ouvre le devoir lui-même (la copie corrigée et sa note), pas seulement la liste.
    'view=devoirs' || case when p_tag like 'devoir:%' then '&devoir=' || split_part(p_tag, ':', 2) else '' end);
exception when others then
  return;
end;
$$;

create or replace function public._devoir_date(p timestamptz)
returns text language sql stable set search_path = '' as $$
  select to_char(p at time zone 'Africa/Dakar', 'DD/MM à HH24:MI');
$$;

create or replace function public._uuid(p text)
returns uuid language sql immutable set search_path = '' as $$
  select case when p ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p::uuid end;
$$;

-- Droits sur les fichiers (appelés par les politiques de stockage, pour le compte connecté seulement) ----

create or replace function public.devoir_file_read(p_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  part text[] := string_to_array(p_name, '/');
  v_devoir uuid;
  v_student uuid;
begin
  if me is null then return false; end if;
  if part[1] = 'sujets' then
    return (part[2] = me::text and public._is_teacher(me))
        or exists (select 1 from public.devoirs d
                    where d.file_path = p_name
                      and ((d.teacher_id = me and public._is_teacher(me)) or public._devoir_member(d.id, me)
                           or public._devoir_has_copy(d.id, me)));
  end if;
  v_devoir := public._uuid(part[2]);
  v_student := public._uuid(part[3]);
  if v_devoir is null or v_student is null then return false; end if;
  if public._devoir_owner(v_devoir, me) then return true; end if;
  if v_student <> me then return false; end if;
  if part[1] = 'copies' then return true; end if;
  return part[1] = 'corriges' and exists (select 1 from public.devoir_copies c
    where c.devoir_id = v_devoir and c.student_id = me and c.corrected_path = p_name and c.returned_at is not null);
end;
$$;

create or replace function public.devoir_file_write(p_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  part text[] := string_to_array(p_name, '/');
  v_devoir uuid;
  v_student uuid;
begin
  if me is null then return false; end if;
  if part[1] = 'sujets' then
    return array_length(part, 1) = 3 and part[2] = me::text and part[3] ~ '^[0-9a-f-]{36}\.pdf$' and public._is_teacher(me);
  end if;
  v_devoir := public._uuid(part[2]);
  v_student := public._uuid(part[3]);
  if array_length(part, 1) <> 4 or v_devoir is null or v_student is null or part[4] !~ '^[0-9a-f-]{36}\.pdf$' then
    return false;
  end if;
  if part[1] = 'copies' then
    -- Vingt fichiers au plus par élève et par devoir : remettre à nouveau reste possible, remplir le stockage non.
    return v_student = me and public._devoir_member(v_devoir, me) and not public._devoir_archived(v_devoir)
       and not exists (select 1 from public.devoirs d where d.id = v_devoir and d.archived_at is not null)
       and (select count(*) from storage.objects o
             where o.bucket_id = 'devoirs' and o.name like 'copies/' || v_devoir || '/' || me || '/%') < 20;
  end if;
  return part[1] = 'corriges' and public._devoir_owner(v_devoir, me)
     and exists (select 1 from public.devoir_copies c where c.devoir_id = v_devoir and c.student_id = v_student);
end;
$$;

-- Enseignant ---------------------------------------------------------------------------------------

-- p_students : null pour toute la classe, sinon les élèves choisis (un ou plusieurs, tous membres de la classe).
drop function if exists public.devoir_create(uuid, text, text, timestamptz, text, text, numeric);
create or replace function public.devoir_create(
  p_class uuid, p_title text, p_instructions text, p_due timestamptz,
  p_path text default null, p_file_name text default null, p_max numeric default 20, p_students uuid[] default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_id uuid;
  v_class text;
  m record;
begin
  if me is null or not public._is_teacher(me) then raise exception 'not_a_teacher'; end if;
  select c.name into v_class from public.school_classes c
   where c.id = p_class and c.teacher_id = me and c.archived_at is null;
  if v_class is null then raise exception 'class_not_found'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'title_missing'; end if;
  if p_due is null or p_due <= now() then raise exception 'due_in_past'; end if;
  if p_path is not null and not (p_path like 'sujets/' || me || '/%'
      and exists (select 1 from storage.objects o where o.bucket_id = 'devoirs' and o.name = p_path)) then
    raise exception 'bad_path';
  end if;
  -- Un élève hors de la classe, ou une liste vide : refusé, jamais remplacé par « toute la classe ».
  if p_students is not null and (cardinality(p_students) = 0 or exists (
       select 1 from unnest(p_students) s(id) where s.id is null or s.id = me or not exists (
         select 1 from public.school_class_members k where k.class_id = p_class and k.user_id = s.id))) then
    raise exception 'bad_students';
  end if;
  insert into public.devoirs (class_id, teacher_id, title, instructions, due_at, file_path, file_name, max_mark, targeted)
  values (p_class, me, left(trim(p_title), 120), left(coalesce(p_instructions, ''), 4000), p_due,
          p_path, case when p_path is not null then left(p_file_name, 120) end, coalesce(p_max, 20), p_students is not null)
  returning id into v_id;
  insert into public.devoir_targets (devoir_id, user_id)
  select distinct v_id, s from unnest(p_students) s;
  for m in select user_id from public._devoir_people(v_id) loop
    perform public._devoir_notify(m.user_id, 'Nouveau devoir · ' || v_class,
      left(trim(p_title), 80) || ' · à rendre le ' || public._devoir_date(p_due), 'devoir:' || v_id);
  end loop;
  return v_id;
end;
$$;

create or replace function public.devoir_update(p_id uuid, p_title text, p_instructions text, p_due timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  old public.devoirs;
  m record;
begin
  if me is null or not public._devoir_owner(p_id, me) then raise exception 'not_allowed'; end if;
  if public._devoir_archived(p_id) then raise exception 'class_archived'; end if;
  if exists (select 1 from public.devoirs d where d.id = p_id and d.archived_at is not null) then raise exception 'devoir_archived'; end if;
  select * into old from public.devoirs where id = p_id for update;
  if coalesce(trim(p_title), '') = '' then raise exception 'title_missing'; end if;
  if p_due is null or (p_due <> old.due_at and p_due <= now()) then raise exception 'due_in_past'; end if;
  update public.devoirs
     set title = left(trim(p_title), 120), instructions = left(coalesce(p_instructions, ''), 4000), due_at = p_due,
         reminded_at = case when p_due = old.due_at then reminded_at end
   where id = p_id;
  if p_due <> old.due_at then
    for m in select user_id from public._devoir_people(p_id) loop
      perform public._devoir_notify(m.user_id, 'Date limite changée', left(trim(p_title), 80) || ' · ' || public._devoir_date(p_due), 'devoir:' || p_id);
    end loop;
  end if;
end;
$$;

-- Aucun fichier ne s'efface. La fonction reste pour les versions déjà ouvertes, qui l'appellent avant de supprimer.
create or replace function public.devoir_files(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public._devoir_owner(p_id, auth.uid()) then raise exception 'not_allowed'; end if;
  return '[]'::jsonb;
end;
$$;

-- « Supprimer » = archiver (même nom de fonction que les versions déjà en ligne).
create or replace function public.devoir_delete(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public._devoir_owner(p_id, auth.uid()) then raise exception 'not_allowed'; end if;
  update public.devoirs set archived_at = coalesce(archived_at, now()) where id = p_id;
end;
$$;

create or replace function public.devoir_restore(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public._devoir_owner(p_id, auth.uid()) then raise exception 'not_allowed'; end if;
  update public.devoirs set archived_at = null where id = p_id;
end;
$$;

-- Tous les destinataires, avec la copie de chacun (ou rien). Une copie reste visible si l'élève a quitté la classe.
create or replace function public.devoir_copies_of(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not public._devoir_owner(p_id, me) then raise exception 'not_allowed'; end if;
  return (
    with people as (
      select p.user_id as id, p.display_name as name from public._devoir_people(p_id) p
      union
      select c.student_id, c.student_name from public.devoir_copies c
       where c.devoir_id = p_id and not public._devoir_member(p_id, c.student_id)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'student_id', p.id, 'name', p.name,
             'file_path', c.file_path, 'submitted_at', c.submitted_at, 'late', coalesce(c.submitted_at > d.due_at, false),
             'mark', c.mark, 'comment', coalesce(c.comment, ''), 'corrected_path', c.corrected_path,
             'graded_at', c.graded_at, 'returned_at', c.returned_at) order by p.name), '[]'::jsonb)
      from people p
      join public.devoirs d on d.id = p_id
      left join public.devoir_copies c on c.devoir_id = p_id and c.student_id = p.id);
end;
$$;

-- p_version : la copie que l'enseignant a lue. Si l'élève en a remis une autre entre-temps, rien n'est écrit.
create or replace function public.devoir_grade(
  p_id uuid, p_student uuid, p_version text, p_mark numeric, p_comment text, p_corrected text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  d public.devoirs;
  c public.devoir_copies;
begin
  if me is null or not public._devoir_owner(p_id, me) then raise exception 'not_allowed'; end if;
  select * into d from public.devoirs where id = p_id;
  select * into c from public.devoir_copies where devoir_id = p_id and student_id = p_student for update;
  if not found then raise exception 'copy_not_found'; end if;
  if c.file_path is distinct from p_version then raise exception 'copy_changed'; end if;
  if p_mark is not null and (p_mark < 0 or p_mark > d.max_mark) then raise exception 'bad_mark'; end if;
  if p_corrected is not null and not (p_corrected like 'corriges/' || p_id || '/' || p_student || '/%'
      and exists (select 1 from storage.objects o where o.bucket_id = 'devoirs' and o.name = p_corrected)) then
    raise exception 'bad_path';
  end if;
  update public.devoir_copies
     set mark = p_mark, comment = left(coalesce(p_comment, ''), 2000),
         corrected_path = coalesce(p_corrected, corrected_path), graded_at = now()
   where devoir_id = p_id and student_id = p_student;
  if c.returned_at is not null then
    perform public._devoir_notify(p_student, 'Correction mise à jour', d.title, 'devoir:' || p_id);
  end if;
end;
$$;

-- Renvoie une copie corrigée (p_student) ou toutes celles qui le sont (null). Rend le nombre renvoyé.
create or replace function public.devoir_return(p_id uuid, p_student uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_title text;
  r record;
  n integer := 0;
begin
  if me is null or not public._devoir_owner(p_id, me) then raise exception 'not_allowed'; end if;
  select title into v_title from public.devoirs where id = p_id;
  for r in update public.devoir_copies set returned_at = now()
            where devoir_id = p_id and returned_at is null and graded_at is not null
              and (p_student is null or student_id = p_student)
            returning student_id loop
    perform public._devoir_notify(r.student_id, 'Copie corrigée', v_title, 'devoir:' || p_id);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Élève ---------------------------------------------------------------------------------------------

create or replace function public.devoir_submit(p_id uuid, p_path text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  d public.devoirs;
  c public.devoir_copies;
  v_name text;
begin
  if me is null or not public._devoir_member(p_id, me) then raise exception 'not_allowed'; end if;
  if public._devoir_archived(p_id) then raise exception 'class_archived'; end if;
  select * into d from public.devoirs where id = p_id;
  if d.archived_at is not null then raise exception 'devoir_archived'; end if;
  if p_path is null or not (p_path like 'copies/' || p_id || '/' || me || '/%'
      and exists (select 1 from storage.objects o where o.bucket_id = 'devoirs' and o.name = p_path)) then
    raise exception 'bad_path';
  end if;
  select m.display_name into v_name from public.school_class_members m where m.class_id = d.class_id and m.user_id = me;
  -- Deux envois en même temps : le second attend, puis lit le premier.
  insert into public.devoir_copies (devoir_id, student_id, student_name, file_path)
  values (p_id, me, v_name, p_path) on conflict (devoir_id, student_id) do nothing;
  if not found then
    select * into c from public.devoir_copies where devoir_id = p_id and student_id = me for update;
    if c.graded_at is not null or c.returned_at is not null then raise exception 'copy_locked'; end if;
    if now() > d.due_at then raise exception 'too_late_to_replace'; end if;
    update public.devoir_copies set file_path = p_path, submitted_at = now()
     where devoir_id = p_id and student_id = me;
  end if;
  perform public._devoir_notify(d.teacher_id, 'Copie remise' || case when now() > d.due_at then ' en retard' else '' end,
    v_name || ' · ' || d.title, 'copie:' || p_id);
  return jsonb_build_object('submitted_at', now(), 'late', now() > d.due_at);
end;
$$;

-- Tout ce que ce compte voit : les devoirs qu'il donne et ceux qu'il reçoit. La note, l'appréciation et la
-- copie corrigée n'existent pour l'élève qu'une fois la copie renvoyée.
create or replace function public.devoirs_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_teacher boolean;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  v_teacher := public._is_teacher(me);
  return jsonb_build_object(
    'now', now(),
    'teaching', case when v_teacher then (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', d.id, 'class_id', d.class_id, 'class_name', k.name, 'removed', d.archived_at is not null,
               'archived', k.archived_at is not null or d.archived_at is not null, 'title', d.title, 'instructions', d.instructions,
               'file_path', d.file_path, 'file_name', d.file_name, 'due_at', d.due_at, 'max_mark', d.max_mark,
               'created_at', d.created_at,
               'members', (select count(*) from public._devoir_people(d.id)),
               'targets', case when d.targeted then (select coalesce(jsonb_agg(p.display_name order by p.display_name), '[]'::jsonb)
                                                       from public._devoir_people(d.id) p) end,
               'submitted', (select count(*) from public.devoir_copies c where c.devoir_id = d.id),
               'late', (select count(*) from public.devoir_copies c where c.devoir_id = d.id and c.submitted_at > d.due_at),
               'graded', (select count(*) from public.devoir_copies c where c.devoir_id = d.id and c.graded_at is not null),
               'returned', (select count(*) from public.devoir_copies c where c.devoir_id = d.id and c.returned_at is not null)
             ) order by d.due_at desc), '[]'::jsonb)
        from public.devoirs d join public.school_classes k on k.id = d.class_id
       where d.teacher_id = me) else '[]'::jsonb end,
    'learning', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', d.id, 'class_name', k.name, 'removed', d.archived_at is not null,
               'archived', k.archived_at is not null or d.archived_at is not null or m.user_id is null, 'left', m.user_id is null, 'title', d.title, 'instructions', d.instructions,
               'file_path', d.file_path, 'file_name', d.file_name, 'due_at', d.due_at, 'max_mark', d.max_mark,
               'created_at', d.created_at,
               'copy', (select jsonb_build_object(
                          'file_path', c.file_path, 'submitted_at', c.submitted_at, 'late', c.submitted_at > d.due_at,
                          'locked', c.graded_at is not null,
                          'returned_at', c.returned_at,
                          'mark', case when c.returned_at is not null then c.mark end,
                          'comment', case when c.returned_at is not null then c.comment end,
                          'corrected_path', case when c.returned_at is not null then c.corrected_path end)
                          from public.devoir_copies c where c.devoir_id = d.id and c.student_id = me)
             ) order by d.due_at desc), '[]'::jsonb)
        from public.devoirs d
        join public.school_classes k on k.id = d.class_id
        left join public.school_class_members m on m.class_id = d.class_id and m.user_id = me
       -- Un devoir retiré (ou une classe quittée) reste visible pour qui a remis une copie.
       where d.teacher_id is distinct from me
         and (public._devoir_has_copy(d.id, me)
              or (m.user_id is not null and d.archived_at is null and public._devoir_member(d.id, me)))));
end;
$$;

-- SeNia aide à corriger (fonction `correction-assist`) ------------------------------------------------
-- Elle ne fait que PROPOSER : aucune de ces fonctions n'écrit de note.

-- Serveur seulement : vérifie que ce compte est l'enseignant de ce devoir, que la copie existe, puis compte
-- un message SeNia. Même compteur et même plafond que SeNia dans SeNote (`senia.sql`) : 20 par jour, 100 en
-- Premium. Le nom de l'élève n'en fait pas partie : il n'est envoyé à aucune IA.
create or replace function public.devoir_assist_context(p_user uuid, p_devoir uuid, p_student uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.devoirs;
  q record;
begin
  if not public._devoir_owner(p_devoir, p_user) then raise exception 'not_allowed'; end if;
  if not exists (select 1 from public.devoir_copies c where c.devoir_id = p_devoir and c.student_id = p_student) then
    raise exception 'copy_not_found';
  end if;
  select * into q from public.consume_senia_message(p_user);
  if not q.allowed then raise exception 'assist_quota %', q.daily_limit; end if;
  select * into d from public.devoirs where id = p_devoir;
  return jsonb_build_object('title', d.title, 'instructions', d.instructions, 'max', d.max_mark, 'used', q.used, 'limit', q.daily_limit);
end;
$$;

-- Rend le message quand aucune IA n'a répondu.
create or replace function public.devoir_assist_refund(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.refund_senia_message(p_user);
end;
$$;
revoke all on function public.devoir_assist_context(uuid, uuid, uuid), public.devoir_assist_refund(uuid)
  from public, anon, authenticated;
grant execute on function public.devoir_assist_context(uuid, uuid, uuid), public.devoir_assist_refund(uuid) to service_role;

-- La veille : un rappel à ceux qui n'ont rien remis.
create or replace function public._devoir_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.devoirs;
  m record;
begin
  for d in select * from public.devoirs
            where reminded_at is null and due_at > now() and due_at <= now() + interval '24 hours'
              and created_at < now() - interval '1 hour' and archived_at is null and not public._devoir_archived(id)
            for update skip locked loop
    update public.devoirs set reminded_at = now() where id = d.id;
    for m in select s.user_id from public._devoir_people(d.id) s
              where not exists (select 1 from public.devoir_copies c where c.devoir_id = d.id and c.student_id = s.user_id) loop
      perform public._devoir_notify(m.user_id, 'Devoir à rendre bientôt',
        d.title || ' · ' || public._devoir_date(d.due_at), 'devoir:' || d.id);
    end loop;
  end loop;
end;
$$;

revoke all on function public._devoir_people(uuid), public._devoir_owner(uuid, uuid), public._devoir_member(uuid, uuid), public._devoir_archived(uuid),
  public._devoir_has_copy(uuid, uuid), public._devoir_notify(uuid, text, text, text), public._devoir_date(timestamptz), public._uuid(text), public._devoir_tick()
  from public, anon, authenticated;

revoke all on function public.devoir_file_read(text), public.devoir_file_write(text), public.devoir_restore(uuid),
  public.devoir_create(uuid, text, text, timestamptz, text, text, numeric, uuid[]), public.devoir_update(uuid, text, text, timestamptz),
  public.devoir_files(uuid), public.devoir_delete(uuid), public.devoir_copies_of(uuid),
  public.devoir_grade(uuid, uuid, text, numeric, text, text), public.devoir_return(uuid, uuid),
  public.devoir_submit(uuid, text), public.devoirs_list()
  from public, anon;
-- Les politiques de stockage s'exécutent avec les droits du compte : sans « execute », tout serait refusé.
grant execute on function public.devoir_file_read(text), public.devoir_file_write(text), public.devoir_restore(uuid),
  public.devoir_create(uuid, text, text, timestamptz, text, text, numeric, uuid[]), public.devoir_update(uuid, text, text, timestamptz),
  public.devoir_files(uuid), public.devoir_delete(uuid), public.devoir_copies_of(uuid),
  public.devoir_grade(uuid, uuid, text, numeric, text, text), public.devoir_return(uuid, uuid),
  public.devoir_submit(uuid, text), public.devoirs_list()
  to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('devoirs', 'devoirs', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

drop policy if exists "devoirs_read" on storage.objects;
create policy "devoirs_read" on storage.objects for select to authenticated
  using (bucket_id = 'devoirs' and public.devoir_file_read(name));
drop policy if exists "devoirs_write" on storage.objects;
create policy "devoirs_write" on storage.objects for insert to authenticated
  with check (bucket_id = 'devoirs' and public.devoir_file_write(name));
-- Personne n'efface un fichier depuis l'app.
drop policy if exists "devoirs_delete" on storage.objects;
drop function if exists public.devoir_file_delete(text);

do $$
begin
  if to_regnamespace('cron') is not null then
    perform cron.schedule('senote-devoirs', '*/5 * * * *', 'select public._devoir_tick()');
  end if;
end $$;
