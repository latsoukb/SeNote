-- SeNote : notifications hors messages (édition publique) : demandes d'ami, cahiers envoyés, invitations à un
-- cahier partagé, rappels de l'emploi du temps.
-- À exécuter APRÈS friends.sql, collab.sql et push.sql. Rejouable sans danger.
--
--  • Tout passe par une file `push_outbox` que seuls les déclencheurs et le serveur écrivent ; chaque ligne
--    appelle la fonction `push-message`, qui la « réserve » (une seule notification).
--  • Les rappels sont rattachés à l'ABONNEMENT de l'appareil : se déconnecter ou couper les notifications
--    les efface. pg_cron (gratuit) les fait partir chaque minute.

create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists public.push_outbox (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users (id) on delete cascade,
  endpoint   text        references public.push_subscriptions (endpoint) on delete cascade, -- null : tous mes appareils
  type       text        not null,
  title      text        not null,
  body       text        not null,
  tag        text        not null,
  url        text        not null,
  created_at timestamptz not null default now(),
  pushed_at  timestamptz
);
create index if not exists push_outbox_age_idx on public.push_outbox (created_at);

create table if not exists public.planning_reminders (
  endpoint text        not null references public.push_subscriptions (endpoint) on delete cascade,
  event_id text        not null check (char_length(event_id) between 1 and 80),
  user_id  uuid        not null references auth.users (id) on delete cascade,
  title    text        not null check (char_length(title) between 1 and 80),
  place    text        not null default '' check (char_length(place) <= 60),
  clock    text        not null check (clock ~ '^[0-2][0-9]:[0-5][0-9]$'),
  start_at timestamptz not null,
  lead     integer     not null check (lead between 0 and 1440),
  weekly   boolean     not null default false,
  tz       text        not null,
  stage    smallint    not null,           -- 0 : « avant » à envoyer ; 1 : « à l'heure » à envoyer
  due_at   timestamptz not null,
  primary key (endpoint, event_id)
);
create index if not exists planning_reminders_due_idx on public.planning_reminders (due_at);

alter table public.push_outbox enable row level security;
alter table public.push_outbox force row level security;
alter table public.planning_reminders enable row level security;
alter table public.planning_reminders force row level security;
revoke all on public.push_outbox, public.planning_reminders from anon, authenticated;

create or replace function public._notify(p_user uuid, p_type text, p_title text, p_body text, p_tag text, p_url text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.push_subscriptions where user_id = p_user) then
    insert into public.push_outbox (user_id, type, title, body, tag, url)
      values (p_user, p_type, p_title, p_body, p_tag, p_url);
  end if;
end;
$$;

create or replace function public._name_of(u uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select display_name from public.public_profiles where id = u), 'Un ami');
$$;

create or replace function public._push_outbox_call() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://yftgvqbqrflqcikmotcm.supabase.co/functions/v1/push-message',
    body := jsonb_build_object('id', new.id, 'kind', 'notice'),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 30000
  );
  return new;
exception when others then
  return new;
end;
$$;
drop trigger if exists push_outbox_call on public.push_outbox;
create trigger push_outbox_call after insert on public.push_outbox
  for each row execute function public._push_outbox_call();

/* Les trois événements entre amis. Une notification ratée ne fait jamais échouer l'action. */
create or replace function public._push_friend_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'pending' then
    perform public._notify(new.addressee_id, 'friend', public._name_of(new.requester_id),
      'T’a envoyé une demande d’ami', 'friend:' || new.requester_id, 'view=friends&tab=friends');
  end if;
  return new;
exception when others then
  return new;
end;
$$;
drop trigger if exists friendships_push on public.friendships;
create trigger friendships_push after insert on public.friendships
  for each row execute function public._push_friend_request();

create or replace function public._push_share() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.ready and not old.ready then
    perform public._notify(new.recipient_id, 'share', public._name_of(new.sender_id),
      'T’a envoyé « ' || left(new.title, 80) || ' »', 'share:' || new.id, 'view=friends&tab=received');
  end if;
  return new;
exception when others then
  return new;
end;
$$;
drop trigger if exists shares_push on public.shares;
create trigger shares_push after update of ready on public.shares
  for each row execute function public._push_share();

create or replace function public._push_collab_invite() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._notify(new.invitee_id, 'invite', public._name_of(new.inviter_id),
    'T’invite sur « ' || left(coalesce((select title from public.collab_notebooks where id = new.notebook_id), 'un cahier'), 80) || ' »',
    'invite:' || new.notebook_id, 'view=friends&tab=received');
  return new;
exception when others then
  return new;
end;
$$;
drop trigger if exists collab_invites_push on public.collab_invites;
create trigger collab_invites_push after insert or update on public.collab_invites
  for each row execute function public._push_collab_invite();

-- Réservé à la fonction `push-message`.
create or replace function public.claim_notice_push(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n public.push_outbox;
  subs jsonb;
begin
  update public.push_outbox set pushed_at = now()
    where id = p_id and pushed_at is null and created_at > now() - interval '10 minutes'
    returning * into n;
  if not found then return null; end if;
  select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
                                      'fresh', s.created_at > now() - interval '10 minutes')) into subs
    from public.push_subscriptions s where s.user_id = n.user_id and (n.endpoint is null or s.endpoint = n.endpoint)
     -- Ce qui concerne l'enseignant (demandes, copies remises, accès) va à JokkoNote ; tout le reste à SeNote.
     and s.app = case when n.type in ('class', 'admin') or n.tag like 'copie:%' then 'jokko' else 'senote' end;
  if subs is null then return null; end if;
  return jsonb_build_object('type', n.type, 'title', n.title, 'body', n.body, 'tag', n.tag, 'url', n.url, 'subscriptions', subs);
end;
$$;

/* ───────────────────────── Emploi du temps ───────────────────────── */

-- Remplace les rappels de CET appareil. p_items : [{ id, title, place, clock, start, lead, weekly, tz }],
-- `start` : prochain début (à venir). Un rappel déjà en cours n'est jamais renvoyé.
create or replace function public.planning_sync(p_endpoint text, p_items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  it jsonb;
  s timestamptz; l integer; w boolean; st smallint; n integer := 0;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.push_subscriptions where endpoint = p_endpoint and user_id = me) then
    raise exception 'not_found';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 200 then raise exception 'invalid_data'; end if;

  delete from public.planning_reminders r
    where r.endpoint = p_endpoint
      and not exists (select 1 from jsonb_array_elements(p_items) x where x ->> 'id' = r.event_id)
      and not (r.due_at <= now() and r.due_at > now() - interval '2 minutes'); -- en train de partir

  for it in select * from jsonb_array_elements(p_items) loop
    s := (it ->> 'start')::timestamptz;
    l := (it ->> 'lead')::integer;
    w := coalesce((it ->> 'weekly')::boolean, false);
    if s is null or s <= now() then continue; end if;
    perform now() at time zone (it ->> 'tz'); -- fuseau inconnu : erreur
    st := case when l > 0 and s - make_interval(mins => l) > now() - interval '10 minutes' then 0 else 1 end;
    insert into public.planning_reminders as r (endpoint, event_id, user_id, title, place, clock, start_at, lead, weekly, tz, stage, due_at)
      values (p_endpoint, it ->> 'id', me, left(it ->> 'title', 80), left(coalesce(it ->> 'place', ''), 60), it ->> 'clock',
              s, l, w, it ->> 'tz', st, case when st = 0 then s - make_interval(mins => l) else s end)
    on conflict (endpoint, event_id) do update set
      user_id = me, title = excluded.title, place = excluded.place, clock = excluded.clock, tz = excluded.tz,
      start_at = excluded.start_at, lead = excluded.lead, weekly = excluded.weekly,
      -- Même échéance : on garde où on en est, sinon « avant » repartirait à chaque ouverture de l'app.
      stage = case when (r.start_at, r.lead) = (excluded.start_at, excluded.lead) then r.stage else excluded.stage end,
      due_at = case when (r.start_at, r.lead) = (excluded.start_at, excluded.lead) then r.due_at else excluded.due_at end
      -- Un rappel dû à l'instant part d'abord : l'app, elle, vise déjà la semaine suivante.
      where not (r.due_at <= now() and r.due_at > now() - interval '2 minutes');
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Chaque minute : met en file ce qui est dû, puis passe à l'échéance suivante.
create or replace function public._planning_tick() returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.planning_reminders;
  s timestamptz;
  what text;
begin
  for r in select * from public.planning_reminders where due_at <= now() for update skip locked loop
    if r.due_at > now() - interval '10 minutes' then -- trop tard : mieux vaut rien qu'un rappel périmé
      what := case
        when r.stage = 1 then 'C’est l’heure · ' || r.clock
        when r.lead = 1440 then 'Demain à ' || r.clock
        else 'Commence à ' || r.clock
      end;
      insert into public.push_outbox (user_id, endpoint, type, title, body, tag, url)
        values (r.user_id, r.endpoint, 'planning', r.title, what || case when r.place <> '' then ' · ' || r.place else '' end,
                'planning:' || r.event_id, 'view=planning');
    end if;
    if r.stage = 0 then
      update public.planning_reminders set stage = 1, due_at = start_at where endpoint = r.endpoint and event_id = r.event_id;
    elsif r.weekly then
      s := r.start_at;
      loop -- une semaine plus tard à la même heure locale
        s := ((s at time zone r.tz) + interval '7 days') at time zone r.tz;
        exit when s > now();
      end loop;
      update public.planning_reminders set start_at = s, stage = case when lead > 0 then 0 else 1 end,
          due_at = s - make_interval(mins => lead)
        where endpoint = r.endpoint and event_id = r.event_id;
    else
      delete from public.planning_reminders where endpoint = r.endpoint and event_id = r.event_id;
    end if;
  end loop;
  delete from public.push_outbox where created_at < now() - interval '1 day';
end;
$$;

revoke all on function public._notify(uuid, text, text, text, text, text), public._name_of(uuid), public._push_outbox_call(),
  public._push_friend_request(), public._push_share(), public._push_collab_invite(), public._planning_tick(),
  public.claim_notice_push(uuid), public.planning_sync(text, jsonb) from public, anon, authenticated;
grant execute on function public.claim_notice_push(uuid) to service_role;
grant execute on function public.planning_sync(text, jsonb) to authenticated;

select cron.schedule('senote-planning', '* * * * *', 'select public._planning_tick()');
