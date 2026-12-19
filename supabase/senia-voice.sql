-- SeNia voix : réservé aux Premium, 40 transcriptions par jour.
-- À exécuter dans le SQL Editor APRÈS profiles.sql et senia.sql. Rejouable sans danger.

create table if not exists public.senia_voice_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null,
  count   integer not null default 0,
  primary key (user_id, day)
);

alter table public.senia_voice_usage enable row level security;
drop policy if exists "senia_voice_usage_select_own" on public.senia_voice_usage;
create policy "senia_voice_usage_select_own"
  on public.senia_voice_usage for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.senia_voice_usage from anon, authenticated;
grant select on public.senia_voice_usage to authenticated;

-- Premium actif ? Même règle que senia_daily_limit : à vie, ou mensuel/annuel non échu.
create or replace function public.senia_is_premium(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
     where p.id = p_user
       and (p.plan = 'lifetime'
            or (p.plan in ('monthly', 'yearly') and p.premium_until is not null and p.premium_until > now()))
  );
$$;

-- Compte une transcription si le plafond n'est pas atteint (atomique). Renvoie (allowed, used, daily_limit).
create or replace function public.consume_senia_voice(p_user uuid)
returns table (allowed boolean, used integer, daily_limit integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day   date := (now() at time zone 'utc')::date;
  v_limit constant integer := 40;
  v_count integer;
begin
  insert into public.senia_voice_usage (user_id, day, count) values (p_user, v_day, 0)
    on conflict (user_id, day) do nothing;

  update public.senia_voice_usage u
     set count = u.count + 1
   where u.user_id = p_user and u.day = v_day and u.count < v_limit
   returning u.count into v_count;

  if found then
    return query select true, v_count, v_limit;
  else
    select u.count into v_count from public.senia_voice_usage u where u.user_id = p_user and u.day = v_day;
    return query select false, coalesce(v_count, 0), v_limit;
  end if;
end;
$$;

create or replace function public.refund_senia_voice(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.senia_voice_usage u
     set count = greatest(u.count - 1, 0)
   where u.user_id = p_user and u.day = (now() at time zone 'utc')::date;
$$;

revoke all on function public.senia_is_premium(uuid) from public, anon, authenticated;
revoke all on function public.consume_senia_voice(uuid) from public, anon, authenticated;
revoke all on function public.refund_senia_voice(uuid) from public, anon, authenticated;
grant execute on function public.senia_is_premium(uuid) to service_role;
grant execute on function public.consume_senia_voice(uuid) to service_role;
grant execute on function public.refund_senia_voice(uuid) to service_role;
