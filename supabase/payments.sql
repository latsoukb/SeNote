-- SeNote Premium : journal des paiements + application d'un paiement confirmé.
-- À exécuter une fois dans Supabase (SQL Editor), APRÈS profiles.sql. Rejouable sans danger.
--
-- Sécurité : un utilisateur ne peut que LIRE ses propres paiements. Aucune écriture côté
-- client. Les lignes sont créées (statut `pending`) par la future fonction de création de
-- paiement, puis mises à jour par le webhook, tous deux avec la clé `service_role`
-- (serveur uniquement), via la fonction `apply_payment_event` ci-dessous.

create table if not exists public.payments (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid references auth.users (id) on delete set null,
  user_email    text,                       -- copie pour la comptabilité si le compte est supprimé
  plan          text not null check (plan in ('monthly', 'yearly', 'lifetime')),
  amount_xof    integer not null,
  currency      text not null default 'XOF' check (currency = 'XOF'),
  status        text not null default 'pending'
                  check (status in ('pending', 'succeeded', 'failed', 'refunded')),
  provider      text not null,              -- wave | paydunya | 221pay | generic …
  reference     text not null unique
                  default ('sn_' || replace(gen_random_uuid()::text, '-', '')),
  provider_ref  text,                       -- référence côté fournisseur
  created_at    timestamptz not null default now(),
  paid_at       timestamptz,
  updated_at    timestamptz not null default now(),
  -- Le montant doit toujours correspondre au tarif du plan (à mettre à jour si les prix changent).
  constraint payments_amount_matches_plan check (
    (plan = 'monthly'  and amount_xof = 1500) or
    (plan = 'yearly'   and amount_xof = 9900) or
    (plan = 'lifetime' and amount_xof = 20000)
  ),
  constraint payments_provider_ref_unique unique (provider, provider_ref)
);

comment on table public.payments is 'Journal des paiements SeNote Premium (écrit par le serveur uniquement).';

create index if not exists payments_user_id_idx on public.payments (user_id, created_at desc);

alter table public.payments enable row level security;
alter table public.payments force row level security;

drop policy if exists "payments_select_own" on public.payments;
create policy "payments_select_own"
  on public.payments
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.payments from anon, authenticated;
grant select on public.payments to authenticated;

-- Applique un événement de paiement confirmé par le fournisseur. Atomique et idempotent :
-- un même événement rejoué ne prolonge jamais deux fois l'abonnement.
-- Renvoie un code lisible : applied | already_applied | refund_recorded | failed_recorded |
-- ignored | unknown_reference | amount_mismatch.
create or replace function public.apply_payment_event(
  p_reference    text,
  p_provider     text,
  p_provider_ref text,
  p_status       text,
  p_amount_xof   integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay     public.payments%rowtype;
  v_profile public.profiles%rowtype;
  v_active  boolean;
  v_base    timestamptz;
  v_until   timestamptz;
begin
  select * into v_pay from public.payments
   where reference = p_reference and provider = p_provider
   for update;
  if not found then
    return 'unknown_reference';
  end if;

  if p_amount_xof is distinct from v_pay.amount_xof then
    return 'amount_mismatch';
  end if;

  if p_status = 'succeeded' then
    if v_pay.status = 'succeeded' then
      return 'already_applied';
    end if;
    if v_pay.status = 'refunded' then
      return 'ignored';
    end if;

    update public.payments
       set status = 'succeeded', provider_ref = coalesce(p_provider_ref, provider_ref),
           paid_at = now(), updated_at = now()
     where id = v_pay.id;

    if v_pay.user_id is null then
      return 'applied';   -- compte supprimé entre-temps : rien à débloquer
    end if;

    insert into public.profiles (id, email)
      select u.id, u.email from auth.users u where u.id = v_pay.user_id
      on conflict (id) do nothing;
    select * into v_profile from public.profiles where id = v_pay.user_id for update;

    if v_pay.plan = 'lifetime' then
      update public.profiles set plan = 'lifetime', premium_until = null where id = v_pay.user_id;
    elsif v_profile.plan = 'lifetime' then
      null;  -- un compte à vie n'est jamais rétrogradé ni prolongé
    else
      v_active := v_profile.plan in ('monthly', 'yearly')
                  and v_profile.premium_until is not null
                  and v_profile.premium_until > now();
      v_base  := case when v_active then v_profile.premium_until else now() end;
      v_until := v_base + case v_pay.plan when 'monthly' then interval '1 month' else interval '1 year' end;
      update public.profiles
         -- Une offre active n'est jamais rétrogradée ; passer du mensuel à l'annuel prend effet tout de suite.
         set plan = case when v_active and v_profile.plan = 'yearly' then 'yearly' else v_pay.plan end,
             premium_until = v_until
       where id = v_pay.user_id;
    end if;
    return 'applied';

  elsif p_status = 'failed' then
    if v_pay.status = 'pending' then
      update public.payments set status = 'failed', updated_at = now() where id = v_pay.id;
      return 'failed_recorded';
    end if;
    return 'ignored';

  elsif p_status = 'refunded' then
    -- Consigné seulement : le Premium n'est PAS retiré automatiquement (décision manuelle).
    if v_pay.status = 'succeeded' then
      update public.payments set status = 'refunded', updated_at = now() where id = v_pay.id;
      return 'refund_recorded';
    end if;
    return 'ignored';
  end if;

  return 'ignored';
end;
$$;

-- Réservée au serveur : jamais appelable depuis l'app.
revoke all on function public.apply_payment_event(text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.apply_payment_event(text, text, text, text, integer) to service_role;
