-- SeNote Premium : colonnes utilisées par GeniusPay. À exécuter APRÈS payments.sql.
-- Rejouable sans danger. Aucune politique ni droit modifié : les clients restent en lecture seule.

alter table public.payments add column if not exists environment text
  check (environment in ('sandbox', 'live'));
alter table public.payments add column if not exists provider_status text;

comment on column public.payments.environment is 'sandbox | live : clés GeniusPay utilisées.';
comment on column public.payments.provider_status is
  'Dernier statut brut vu chez GeniusPay (completed, failed, cancelled, expired, refunded…).';

-- Droits du rôle serveur (fonctions Edge). Sur ce projet, service_role n'en reçoit aucun
-- automatiquement : sans eux, create-payment répond « permission denied for table profiles ».
-- Les profils restent modifiables uniquement par apply_payment_event.
grant select on public.profiles to service_role;
grant select, insert, update on public.payments to service_role;
