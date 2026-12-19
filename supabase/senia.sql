-- SeNia grand public : compteur de messages par utilisateur et par jour.
-- À exécuter une fois dans Supabase (SQL Editor), APRÈS profiles.sql. Rejouable sans danger.
--
-- Quota : 20 messages par jour en gratuit, 100 par jour pour un compte Premium actif
-- (mensuel, annuel ou à vie : le « à vie » n'est jamais illimité). Le plafond est défini
-- ICI, à un seul endroit (fonction senia_daily_limit). Le jour est calculé en UTC (= heure de Dakar).
-- Aucune conversation n'est stockée : seulement un compteur.

create table if not exists public.senia_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null default ((now() at time zone 'utc')::date),
  count   integer not null default 0 check (count >= 0),
  primary key (user_id, day)
);

comment on table public.senia_usage is 'Messages SeNia envoyés par utilisateur et par jour (UTC). Écrit par le serveur uniquement.';

-- Garde-fou : si une table senia_usage d'un autre schéma existait déjà, `create table if not exists`
-- l'aurait laissée telle quelle et les fonctions ci-dessous échoueraient. On s'arrête avec un message clair.
do $$
declare
  missing text;
begin
  select string_agg(c, ', ') into missing
    from unnest(array['user_id', 'day', 'count']) as c
   where not exists (
     select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'senia_usage' and column_name = c);
  if missing is not null then
    raise exception 'public.senia_usage existe avec un autre schéma (colonnes manquantes : %). Renomme-la (alter table public.senia_usage rename to senia_usage_old;) puis relance ce script.', missing;
  end if;
  if not exists (
    select 1 from pg_index i
     where i.indrelid = 'public.senia_usage'::regclass and i.indisunique
       and (select array_agg(a.attname::text order by a.attname)
              from pg_attribute a
             where a.attrelid = i.indrelid and a.attnum = any (i.indkey)) = array['day', 'user_id']
  ) then
    raise exception 'public.senia_usage n''a pas de clé unique (user_id, day). Renomme-la (alter table public.senia_usage rename to senia_usage_old;) puis relance ce script.';
  end if;
end;
$$;

alter table public.senia_usage enable row level security;
alter table public.senia_usage force row level security;

drop policy if exists "senia_usage_select_own" on public.senia_usage;
create policy "senia_usage_select_own"
  on public.senia_usage
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.senia_usage from anon, authenticated;
grant select on public.senia_usage to authenticated;

-- Plafond quotidien d'un utilisateur : 100 si Premium actif, sinon 20.
create or replace function public.senia_daily_limit(p_user uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.profiles p
       where p.id = p_user
         and (p.plan = 'lifetime'
              or (p.plan in ('monthly', 'yearly') and p.premium_until is not null and p.premium_until > now()))
    ) then 100
    else 20
  end;
$$;

-- Compte un message si le plafond n'est pas atteint (atomique : deux requêtes simultanées
-- ne peuvent pas dépasser le plafond). Renvoie (allowed, used, daily_limit).
create or replace function public.consume_senia_message(p_user uuid)
returns table (allowed boolean, used integer, daily_limit integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day   date := (now() at time zone 'utc')::date;
  v_limit integer := public.senia_daily_limit(p_user);
  v_count integer;
begin
  insert into public.senia_usage (user_id, day, count) values (p_user, v_day, 0)
    on conflict (user_id, day) do nothing;

  update public.senia_usage u
     set count = u.count + 1
   where u.user_id = p_user and u.day = v_day and u.count < v_limit
   returning u.count into v_count;

  if found then
    return query select true, v_count, v_limit;
  else
    select u.count into v_count from public.senia_usage u where u.user_id = p_user and u.day = v_day;
    return query select false, coalesce(v_count, 0), v_limit;
  end if;
end;
$$;

-- Rend un message quand le fournisseur d'IA a échoué : l'utilisateur ne perd rien.
create or replace function public.refund_senia_message(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.senia_usage u
     set count = greatest(u.count - 1, 0)
   where u.user_id = p_user and u.day = (now() at time zone 'utc')::date;
$$;

-- Pour l'app : « il te reste N messages ». Ne révèle que les chiffres de l'utilisateur connecté.
create or replace function public.senia_quota()
returns table (used integer, daily_limit integer)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select u.count from public.senia_usage u
                    where u.user_id = (select auth.uid())
                      and u.day = (now() at time zone 'utc')::date), 0),
         public.senia_daily_limit((select auth.uid()));
$$;

-- Droits : le compteur n'est modifiable que par le serveur (service_role).
revoke all on function public.senia_daily_limit(uuid) from public, anon, authenticated;
revoke all on function public.consume_senia_message(uuid) from public, anon, authenticated;
revoke all on function public.refund_senia_message(uuid) from public, anon, authenticated;
revoke all on function public.senia_quota() from public, anon;
grant execute on function public.senia_daily_limit(uuid) to service_role;
grant execute on function public.consume_senia_message(uuid) to service_role;
grant execute on function public.refund_senia_message(uuid) to service_role;
grant execute on function public.senia_quota() to authenticated;

-- Vérification (à lancer après ce script, en remplaçant l'e-mail) : doit renvoyer une ligne
-- (allowed = true, used = 1, daily_limit = 20 ou 100). Elle consomme 1 message ; pour le rendre :
--   select public.refund_senia_message((select id from auth.users where email = '<ton e-mail>'));
--   select * from public.consume_senia_message((select id from auth.users where email = '<ton e-mail>'));
