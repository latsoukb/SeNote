-- SeNote : notifications push des messages entre amis (édition publique).
-- À exécuter dans Supabase APRÈS friends.sql. Rejouable sans danger.
--
--  • Chaque appareil enregistre son abonnement Web Push ; personne ne peut lire ceux des autres.
--  • À chaque message, la base appelle la fonction `push-message` avec le seul identifiant du message (pg_net,
--    asynchrone : l'envoi du message n'attend pas et n'échoue jamais à cause d'une notification).
--  • La fonction « réserve » le message (une seule notification par message) avec la clé service_role.

create extension if not exists pg_net;

create table if not exists public.push_subscriptions (
  endpoint   text primary key check (
    char_length(endpoint) <= 1000
    -- Services de notification connus seulement : la fonction n'appelle jamais une adresse choisie par un utilisateur.
    and endpoint ~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)/'
  ),
  user_id    uuid        not null references auth.users (id) on delete cascade,
  p256dh     text        not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}=?$'),
  auth       text        not null check (auth ~ '^[A-Za-z0-9_-]{16,32}={0,2}$'),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id, updated_at desc);

alter table public.push_subscriptions enable row level security;
alter table public.push_subscriptions force row level security;
revoke all on public.push_subscriptions from anon, authenticated;

alter table public.messages add column if not exists pushed_at timestamptz;

-- 'jokko' : un abonnement pris dans JokkoNote (bureau du professeur). Il ne reçoit que ce qui concerne la classe,
-- jamais les messages entre amis ni les rappels personnels.
alter table public.push_subscriptions add column if not exists app text not null default 'senote';

-- Enregistre l'abonnement de CET appareil pour MON compte (un appareil passé à un autre compte change de propriétaire).
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
    values (p_endpoint, me, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = me, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now(),
    app = 'senote';
  -- Dix appareils au plus par compte : les plus anciens sont oubliés.
  delete from public.push_subscriptions where endpoint in (
    select endpoint from public.push_subscriptions where user_id = me order by updated_at desc offset 10
  );
end;
$$;

create or replace function public.save_jokko_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.save_push_subscription(p_endpoint, p_p256dh, p_auth);
  update public.push_subscriptions set app = 'jokko' where endpoint = p_endpoint and user_id = auth.uid();
end;
$$;
revoke all on function public.save_jokko_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_jokko_push_subscription(text, text, text) to authenticated;

create or replace function public.remove_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- Réservé à la fonction `push-message`. Renvoie null s'il n'y a rien à envoyer (déjà fait, déjà lu, plus ami…).
create or replace function public.claim_message_push(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m public.messages;
  subs jsonb;
begin
  update public.messages set pushed_at = now()
    where id = p_id and pushed_at is null and read_at is null and created_at > now() - interval '5 minutes'
    returning * into m;
  if not found then return null; end if;
  if not public._are_friends(m.sender_id, m.recipient_id) or public._is_blocked(m.sender_id, m.recipient_id) then
    return null;
  end if;
  select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
                                      'fresh', s.created_at > now() - interval '10 minutes')) into subs
    from public.push_subscriptions s where s.user_id = m.recipient_id and s.app = 'senote';
  if subs is null then return null; end if;
  return jsonb_build_object(
    'sender', m.sender_id,
    'name', coalesce((select display_name from public.public_profiles where id = m.sender_id), 'Un ami'),
    'body', m.body,
    'unread', (select count(*) from public.messages x
                where x.recipient_id = m.recipient_id and x.sender_id = m.sender_id and x.read_at is null),
    'subscriptions', subs
  );
end;
$$;

create or replace function public._push_new_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.push_subscriptions where user_id = new.recipient_id) then
    perform net.http_post(
      url := 'https://yftgvqbqrflqcikmotcm.supabase.co/functions/v1/push-message',
      body := jsonb_build_object('id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 30000
    );
  end if;
  return new;
exception when others then
  return new; -- une notification ratée ne fait jamais échouer un message
end;
$$;

drop trigger if exists messages_push on public.messages;
create trigger messages_push after insert on public.messages
  for each row execute function public._push_new_message();

revoke all on function public._push_new_message() from public, anon, authenticated;
revoke all on function public.claim_message_push(uuid) from public, anon, authenticated;
grant execute on function public.claim_message_push(uuid) to service_role;
grant select, delete on public.push_subscriptions to service_role;
revoke all on function public.save_push_subscription(text, text, text), public.remove_push_subscription(text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text), public.remove_push_subscription(text) to authenticated;
