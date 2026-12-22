-- Couronnes Premium entre amis. À exécuter APRÈS profiles.sql et friends.sql. Rejouable sans danger.
-- Ne révèle que l'offre active (mensuel, annuel, à vie) de soi et de ses amis acceptés non bloqués :
-- ni e-mail, ni date de fin. La table profiles reste lisible seulement par son propriétaire.
create or replace function public.friend_tiers()
returns table (user_id uuid, tier text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.plan
    from public.profiles p
   where (p.plan = 'lifetime'
          or (p.plan in ('monthly', 'yearly') and p.premium_until is not null and p.premium_until > now()))
     and (p.id = (select auth.uid())
          or (public._are_friends((select auth.uid()), p.id) and not public._is_blocked((select auth.uid()), p.id)));
$$;

revoke all on function public.friend_tiers() from public, anon;
grant execute on function public.friend_tiers() to authenticated;
