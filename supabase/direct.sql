-- La classe en direct : devoirs, copies, notes, demandes et messages arrivent sans attendre la relecture d'une minute.
-- À exécuter APRÈS collab.sql, roles.sql, devoirs.sql et messages.sql. Rejouable sans danger.
--
-- Rien de scolaire ne passe par le canal : chaque compte a UNE ligne, lisible par lui seul, dont le numéro change
-- quand quelque chose le concerne. L'application relit alors ses listes par les fonctions habituelles, qui vérifient
-- les droits. Sans ce fichier, ou si le direct ne passe pas, la relecture chaque minute continue.

create table if not exists public.class_signals (
  user_id uuid primary key references auth.users (id) on delete cascade,
  n       bigint not null default 1,
  at      timestamptz not null default now()
);
alter table public.class_signals enable row level security;
alter table public.class_signals force row level security;
revoke all on public.class_signals from anon, authenticated;
grant select on public.class_signals to authenticated;
drop policy if exists "class_signals_own" on public.class_signals;
create policy "class_signals_own" on public.class_signals for select to authenticated using (user_id = (select auth.uid()));

-- Comptes triés : deux envois simultanés prennent les lignes dans le même ordre. Une panne ici ne bloque aucune action.
create or replace function public._class_signal(p_users uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.class_signals as s (user_id)
  select u.id from auth.users u where u.id = any (p_users) order by u.id
  on conflict (user_id) do update set n = s.n + 1, at = now();
exception when others then
  return;
end;
$$;

create or replace function public._signal_devoir() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._class_signal(array(select p.user_id from public._devoir_people(new.id) p)
    || array(select c.student_id from public.devoir_copies c where c.devoir_id = new.id) || new.teacher_id);
  return null;
exception when others then
  return null;
end;
$$;
-- « deferred » : les destinataires choisis sont écrits juste après le devoir, dans la même transaction.
drop trigger if exists devoirs_signal on public.devoirs;
create constraint trigger devoirs_signal after insert or update on public.devoirs
  deferrable initially deferred for each row execute function public._signal_devoir();

create or replace function public._signal_copy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._class_signal(array[new.student_id, (select d.teacher_id from public.devoirs d where d.id = new.devoir_id)]);
  return null;
exception when others then
  return null;
end;
$$;
drop trigger if exists devoir_copies_signal on public.devoir_copies;
create trigger devoir_copies_signal after insert or update on public.devoir_copies
  for each row execute function public._signal_copy();

-- Demandes d'adhésion et membres : l'élève et l'enseignant de la classe.
create or replace function public._signal_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  if tg_op = 'DELETE' then v := old; else v := new; end if;
  perform public._class_signal(array[v.user_id, (select c.teacher_id from public.school_classes c where c.id = v.class_id)]);
  return null;
exception when others then
  return null;
end;
$$;
drop trigger if exists school_join_requests_signal on public.school_join_requests;
create trigger school_join_requests_signal after insert or update or delete on public.school_join_requests
  for each row execute function public._signal_member();
drop trigger if exists school_class_members_signal on public.school_class_members;
create trigger school_class_members_signal after insert or delete on public.school_class_members
  for each row execute function public._signal_member();

create or replace function public._signal_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._class_signal(array(select m.user_id from public._jokko_members(new.class_id) m
                                      where public._jokko_for_user(new.data, m.user_id)));
  return null;
exception when others then
  return null;
end;
$$;
drop trigger if exists jokko_messages_signal on public.jokko_messages;
create trigger jokko_messages_signal after insert or update on public.jokko_messages
  for each row execute function public._signal_message();

-- Message lu (compte ou tablette) : l'enseignant voit le compteur monter.
create or replace function public._signal_read() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._class_signal(array(select public._uuid(substr(r.teacher_id, 4))
    from public.jokko_messages m join public.jokko_rooms r using (class_id) where m.id = new.message_id and r.teacher_id like 'sb-%'));
  return null;
exception when others then
  return null;
end;
$$;
drop trigger if exists jokko_reads_signal on public.jokko_reads;
create trigger jokko_reads_signal after insert on public.jokko_reads for each row execute function public._signal_read();
drop trigger if exists jokko_account_reads_signal on public.jokko_account_reads;
create trigger jokko_account_reads_signal after insert on public.jokko_account_reads for each row execute function public._signal_read();

revoke all on function public._class_signal(uuid[]), public._signal_devoir(), public._signal_copy(), public._signal_member(),
  public._signal_message(), public._signal_read() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'class_signals') then
    alter publication supabase_realtime add table public.class_signals;
  end if;
  -- Le projet n'accepte que des canaux privés : celui de sa classe, à soi seul, en lecture.
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "senote_classe_read" on realtime.messages';
    execute 'create policy "senote_classe_read" on realtime.messages for select to authenticated
      using ((select realtime.topic()) = ''classe:'' || (select auth.uid())::text)';
  end if;
end $$;
