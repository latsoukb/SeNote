-- SeNote Premium : table des profils (statut d'abonnement), à exécuter une fois
-- dans Supabase (SQL Editor). Rejouable sans danger.
--
-- Sécurité : chaque utilisateur ne peut que LIRE sa propre ligne. Aucune politique
-- d'écriture n'est créée pour les clients (anon / authenticated) : personne ne peut
-- s'attribuer le premium depuis l'app. Les écritures viendront du serveur (webhook
-- de paiement Wave) avec la clé `service_role`, qui contourne la RLS.

create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text,
  plan          text not null default 'free'
                  check (plan in ('free', 'monthly', 'yearly', 'lifetime')),
  premium_until timestamptz,
  created_at    timestamptz not null default now()
);

-- Table déjà créée avec un ancien schéma : garantit la colonne (voir fix-premium-until.sql
-- si l'ancien nom `plan_expires_at` existe, pour ne pas perdre ses valeurs).
alter table public.profiles add column if not exists premium_until timestamptz;

comment on table public.profiles is 'Profil et statut Premium de chaque compte SeNote.';
comment on column public.profiles.plan is 'free | monthly | yearly | lifetime';
comment on column public.profiles.premium_until is
  'Fin de l''abonnement mensuel/annuel ; ignoré pour lifetime ; null = pas d''abonnement actif.';

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

-- Lecture : sa propre ligne uniquement.
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

-- Pas d'insert / update / delete pour les clients : on retire aussi les droits de table.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;

-- Création automatique de la ligne « gratuit » à chaque nouvelle inscription.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Rattrapage : comptes déjà inscrits avant ce script.
insert into public.profiles (id, email)
select id, email from auth.users
on conflict (id) do nothing;
