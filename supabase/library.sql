-- SeNote : documents publiés par les utilisateurs (édition publique). Rejouable sans danger.
-- Parcours : dépôt du PDF (privé) → `library_submit` → fonction `library-review` (l'IA trie) →
--   refusé, ou « à vérifier » : seule une personne publie. Trois signalements retirent le document
--   en attendant la vérification. Aucune écriture directe par l'application.
--
-- Vérification humaine (tableau de bord, SQL Editor) :
--   select id, titre, niveau, matiere, source, licence, status, reason, file_path from public.library_submissions
--    where status = 'review' order by created_at;
--   update public.library_submissions set status = 'published' where id = '…';   -- accepter
--   update public.library_submissions set status = 'removed'   where id = '…';   -- retirer
--   select * from public.library_reports order by created_at desc;

create table if not exists public.library_submissions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users (id) on delete cascade,
  titre      text        not null check (char_length(titre) between 4 and 160),
  niveau     text        not null check (niveau in ('elementaire','cfee','college','bfem','lycee','bac','universite')),
  matiere    text        not null check (matiere ~ '^[a-z-]{2,30}$'),
  annee      integer     check (annee between 1990 and 2100),
  genre      text        not null check (genre in ('sujet','corrige','cours','exercices','fascicule')),
  source     text        not null check (char_length(source) between 3 and 200),
  licence    text        not null check (licence in ('oeuvre-auteur','creative-commons','autorisation-ecrite','sujet-officiel')),
  file_path  text        not null unique,
  size_bytes bigint      not null check (size_bytes between 1 and 10485760),
  status     text        not null default 'pending' check (status in ('pending','published','review','rejected','removed')),
  reason     text,
  created_at timestamptz not null default now()
);
create index if not exists library_published_idx on public.library_submissions (status, created_at desc);

create table if not exists public.library_reports (
  submission_id uuid        not null references public.library_submissions (id) on delete cascade,
  reporter_id   uuid        not null references auth.users (id) on delete cascade,
  reason        text        not null check (char_length(reason) between 1 and 500),
  created_at    timestamptz not null default now(),
  handled_at    timestamptz,             -- traité par l'administrateur (admin.sql)
  primary key (submission_id, reporter_id)
);
-- Quel que soit l'ordre d'exécution avec admin.sql, la colonne existe.
alter table public.library_reports add column if not exists handled_at timestamptz;

alter table public.library_submissions enable row level security;
alter table public.library_submissions force row level security;
alter table public.library_reports enable row level security;
alter table public.library_reports force row level security;
revoke all on public.library_submissions, public.library_reports from anon, authenticated;
-- L'auteur n'est jamais lisible par les autres : ni `user_id`, ni `reason`, et le nom du fichier est tiré au hasard.
grant select (id, titre, niveau, matiere, annee, genre, source, licence, file_path, size_bytes, status, created_at)
  on public.library_submissions to authenticated;

drop policy if exists "library_visible" on public.library_submissions;
create policy "library_visible" on public.library_submissions for select to authenticated
  using (status = 'published' or user_id = (select auth.uid()));

create or replace function public.library_submit(
  p_titre text, p_niveau text, p_matiere text, p_annee integer, p_genre text,
  p_source text, p_licence text, p_path text, p_size bigint
) returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); new_id uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_path !~ '^[0-9a-f-]{36}\.pdf$'
     or not exists (select 1 from storage.objects where bucket_id = 'library' and name = p_path and owner_id = me::text) then
    raise exception 'bad_path';
  end if;
  if (select count(*) from library_submissions where user_id = me and created_at > now() - interval '1 day') >= 5 then
    raise exception 'daily_limit';
  end if;
  insert into library_submissions (user_id, titre, niveau, matiere, annee, genre, source, licence, file_path, size_bytes)
  values (me, trim(p_titre), p_niveau, p_matiere, p_annee, p_genre, trim(p_source), p_licence, p_path, p_size)
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.library_report(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from library_submissions where id = p_id and status = 'published') then return; end if;
  insert into library_reports (submission_id, reporter_id, reason) values (p_id, me, left(trim(p_reason), 500))
  on conflict do nothing;
  if (select count(*) from library_reports where submission_id = p_id) >= 3 then
    update library_submissions set status = 'review', reason = 'signalements' where id = p_id;
  end if;
end $$;

-- Mes envois : la seule façon de savoir qu'un document est le sien.
create or replace function public.library_mine() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from library_submissions where user_id = auth.uid();
$$;

-- L'auteur retire son document quand il veut.
create or replace function public.library_withdraw(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update library_submissions set status = 'removed' where id = p_id and user_id = auth.uid();
$$;

revoke all on function public.library_submit(text,text,text,integer,text,text,text,text,bigint),
  public.library_report(uuid,text), public.library_withdraw(uuid), public.library_mine() from public, anon;
grant execute on function public.library_submit(text,text,text,integer,text,text,text,text,bigint),
  public.library_report(uuid,text), public.library_withdraw(uuid), public.library_mine() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('library', 'library', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

-- Un fichier n'entre que s'il peut encore être proposé aujourd'hui (5 envois) ; 10 fichiers au plus par jour, essais
-- ratés compris : le stockage ne se remplit pas de PDF sans fiche.
create or replace function public.library_can_upload(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and p_name ~ '^[0-9a-f-]{36}\.pdf$'
     and (select count(*) from library_submissions where user_id = auth.uid() and created_at > now() - interval '1 day') < 5
     and (select count(*) from storage.objects o
           where o.bucket_id = 'library' and o.owner_id = auth.uid()::text and o.created_at > now() - interval '1 day') < 10;
$$;
revoke all on function public.library_can_upload(text) from public, anon;
grant execute on function public.library_can_upload(text) to authenticated;

drop policy if exists "library_upload" on storage.objects;
create policy "library_upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'library' and public.library_can_upload(name));

-- Un fichier se lit s'il est publié, ou si on l'a déposé soi-même.
drop policy if exists "library_read" on storage.objects;
create policy "library_read" on storage.objects for select to authenticated
  using (bucket_id = 'library' and (
    owner_id = (select auth.uid())::text
    or exists (select 1 from public.library_submissions s where s.file_path = name and s.status = 'published')
  ));
