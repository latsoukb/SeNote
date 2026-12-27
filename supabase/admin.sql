-- Administration de SeNote : demandes « enseignant », enseignants validés, classes, signalements.
-- À exécuter APRÈS friends.sql, notify.sql, roles.sql et devoirs.sql. Rejouable sans danger.
-- library.sql est facultatif : sans lui, il n'y a simplement aucun document à vérifier.
--
-- Sécurité : chaque fonction `admin_*` refuse tout compte absent de `app_admins` (voir set_admin, roles.sql).
-- L'app n'affiche l'écran qu'à l'administrateur, mais c'est ici, et ici seulement, que l'accès est décidé.

alter table public.reports add column if not exists handled_at timestamptz;
alter table if exists public.library_reports add column if not exists handled_at timestamptz;

create or replace function public._require_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
end;
$$;

create or replace function public._account_name(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(to_jsonb(u) -> 'raw_user_meta_data' ->> 'full_name', ''), u.email, 'Compte supprimé')
    from auth.users u where u.id = p_user;
$$;

-- Documents de la bibliothèque à vérifier ; aucun tant que library.sql n'est pas installé.
create or replace function public._admin_documents()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if to_regclass('public.library_submissions') is null then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.titre, 'file_path', s.file_path,
                          'status', s.status, 'author', public._account_name(s.user_id),
                          'reasons', (select coalesce(jsonb_agg(p.reason order by p.created_at), '[]'::jsonb)
                                        from public.library_reports p where p.submission_id = s.id and p.handled_at is null))
                        order by s.created_at), '[]'::jsonb)
                    from public.library_submissions s
                   where s.status <> 'removed' and (s.status = 'review'
                      or exists (select 1 from public.library_reports p where p.submission_id = s.id and p.handled_at is null)));
end;
$$;

create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return jsonb_build_object(
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('user_id', u.id, 'email', u.email,
                          'name', public._account_name(u.id), 'asked_at', coalesce(r.changed_at, r.chosen_at))
                        order by coalesce(r.changed_at, r.chosen_at)), '[]'::jsonb)
                   from public.account_roles r join auth.users u on u.id = r.user_id
                  where r.role = 'teacher' and not public._is_teacher(r.user_id) and not public._is_rejected(r.user_id)),
    'rejected', (select coalesce(jsonb_agg(jsonb_build_object('user_id', u.id, 'email', u.email,
                          'name', public._account_name(u.id)) order by x.rejected_at desc), '[]'::jsonb)
                   from public.teacher_rejections x join auth.users u on u.id = x.user_id
                  where public._is_rejected(x.user_id) and exists (select 1 from public.account_roles r
                        where r.user_id = x.user_id and r.role = 'teacher')),
    'teachers', (select coalesce(jsonb_agg(jsonb_build_object('user_id', u.id, 'email', u.email,
                          'name', public._account_name(u.id), 'approved_at', a.approved_at,
                          'classes', (select count(*) from public.school_classes c where c.teacher_id = u.id and c.archived_at is null))
                        order by public._account_name(u.id)), '[]'::jsonb)
                   from public.teacher_approvals a join auth.users u on u.id = a.user_id),
    'classes', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'level', c.level, 'series', c.series,
                          'teacher', public._account_name(c.teacher_id), 'archived', c.archived_at is not null,
                          'members', (select count(*) from public.school_class_members m where m.class_id = c.id),
                          'devoirs', (select count(*) from public.devoirs d where d.class_id = c.id))
                        order by c.archived_at is not null, c.name), '[]'::jsonb)
                  from public.school_classes c),
    'documents', public._admin_documents(),
    'accounts', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'reported', public._account_name(p.reported_id),
                          'reporter', public._account_name(p.reporter_id), 'reason', p.reason, 'created_at', p.created_at)
                        order by p.created_at desc), '[]'::jsonb)
                   from public.reports p where p.handled_at is null));
end;
$$;

-- Valider ou refuser une demande. Ne touche que les comptes qui ont choisi « enseignant ».
create or replace function public.admin_decide_teacher(p_user uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if not exists (select 1 from public.account_roles r where r.user_id = p_user and r.role = 'teacher') then
    raise exception 'request_gone';
  end if;
  if p_approve then
    insert into public.teacher_approvals (user_id) values (p_user) on conflict do nothing;
    delete from public.teacher_rejections where user_id = p_user;
  else
    delete from public.teacher_approvals where user_id = p_user;
    insert into public.teacher_rejections (user_id) values (p_user)
    on conflict (user_id) do update set rejected_at = now();
  end if;
  begin
    perform public._notify(p_user, 'admin',
      case when p_approve then 'Compte enseignant validé' else 'Demande enseignant refusée' end,
      case when p_approve then 'Tu peux ouvrir JokkoNote avec ce compte.' else 'Contacte l’équipe SeNote si c’est une erreur.' end,
      'teacher-answer', 'view=devoirs');
  exception when others then
    null; -- une notification ratée ne fait jamais échouer la décision
  end;
end;
$$;

-- Retirer la validation : les classes, les devoirs et les copies restent.
create or replace function public.admin_revoke_teacher(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  delete from public.teacher_approvals where user_id = p_user;
  insert into public.teacher_rejections (user_id) values (p_user)
  on conflict (user_id) do update set rejected_at = now();
end;
$$;

-- Document de la bibliothèque : le publier ou le retirer. Les signalements sont gardés, marqués traités.
create or replace function public.admin_document(p_id uuid, p_publish boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  update public.library_submissions set status = case when p_publish then 'published' else 'removed' end where id = p_id;
  update public.library_reports set handled_at = now() where submission_id = p_id and handled_at is null;
end;
$$;

create or replace function public.admin_close_report(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  update public.reports set handled_at = now() where id = p_id and handled_at is null;
end;
$$;

-- Nouvelle demande « enseignant » : notification immédiate aux administrateurs.
create table if not exists public.teacher_notices (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  notified_at timestamptz not null default now()
);
alter table public.teacher_notices enable row level security;
revoke all on public.teacher_notices from anon, authenticated;

create or replace function public._notify_admins_of_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  if new.role <> 'teacher' or (tg_op = 'UPDATE' and old.role = 'teacher') or public._is_teacher(new.user_id) then
    return new;
  end if;
  -- Une par compte et par heure : changer de rôle en boucle n'inonde pas le téléphone.
  insert into public.teacher_notices as n (user_id) values (new.user_id)
  on conflict (user_id) do update set notified_at = now() where n.notified_at < now() - interval '1 hour';
  if not found then return new; end if;
  for a in select user_id from public.app_admins loop
    perform public._notify(a.user_id, 'admin', 'Nouvelle demande enseignant',
      left(public._account_name(new.user_id), 80), 'teacher:' || new.user_id, 'view=admin');
  end loop;
  return new;
exception when others then
  return new; -- une notification ratée ne bloque jamais le choix du rôle
end;
$$;
drop trigger if exists account_roles_request on public.account_roles;
create trigger account_roles_request after insert or update of role on public.account_roles
  for each row execute function public._notify_admins_of_request();

revoke all on function public._require_admin(), public._account_name(uuid), public._admin_documents(), public._notify_admins_of_request()
  from public, anon, authenticated;
revoke all on function public.admin_overview(), public.admin_decide_teacher(uuid, boolean), public.admin_revoke_teacher(uuid),
  public.admin_document(uuid, boolean), public.admin_close_report(uuid) from public, anon;
grant execute on function public.admin_overview(), public.admin_decide_teacher(uuid, boolean), public.admin_revoke_teacher(uuid),
  public.admin_document(uuid, boolean), public.admin_close_report(uuid) to authenticated;

-- L'administrateur lit les documents à vérifier.
drop policy if exists "library_admin_read" on storage.objects;
create policy "library_admin_read" on storage.objects for select to authenticated
  using (bucket_id = 'library' and public.is_admin());
