-- Tablettes SeNote : le Premium à vie appartient à la TABLETTE, jamais au compte qui s'en sert.
-- À exécuter APRÈS admin.sql et ecole.sql. Rejouable sans danger.
--
--   · un droit par tablette, avec son propre QR. Le QR ne sert qu'à la première activation : ensuite il est lié à
--     la clé que la puce de cette tablette a créée, et qui ne peut pas en sortir ;
--   · la fonction `tablet` vérifie la preuve de la puce (certificats de Google, application SeNote d'origine, Android
--     non modifié) AVANT d'appeler tablet_register : personne d'autre ne peut l'appeler ;
--   · aucun compte n'est noté ici : iPad, site et autres tablettes n'ont que l'offre du compte ;
--   · tout est fermé : seul l'administrateur de SeNote lit et agit, par les fonctions admin_*.

do $$
begin
  -- Avant 2.29, le Premium allait au premier compte connecté. Ces tables n'ont jamais servi : on refuse de les effacer sinon.
  if to_regclass('public.tablets') is not null then
    if exists (select 1 from public.tablets) or exists (select 1 from public.tablet_batches) then
      raise exception 'anciennes tablettes présentes : à reprendre à la main';
    end if;
    drop table public.tablets;
    drop table public.tablet_batches;
  end if;
end $$;
drop function if exists public.claim_tablet(text, text);
drop function if exists public.admin_release_tablet(text);
drop function if exists public.admin_new_batch(text, integer);

create table if not exists public.tablet_batches (
  id         uuid primary key default gen_random_uuid(),
  label      text not null check (char_length(label) between 2 and 80),
  model      text not null default '' check (char_length(model) <= 60),  -- modèle attesté exigé, si rempli
  serials    text[] not null default '{}',                               -- empreintes des numéros de série vendus, si connus
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table if not exists public.tablet_rights (
  id            uuid primary key default gen_random_uuid(),
  batch_id      uuid not null references public.tablet_batches (id),
  number        integer not null,
  token         text not null unique check (token ~ '^[0-9a-f]{64}$'),
  key_id        text unique check (key_id ~ '^[0-9a-f]{64}$'),           -- empreinte de la clé publique de la puce
  public_key    text,
  serial_hash   text check (serial_hash ~ '^[0-9a-f]{64}$'),             -- numéro de série attesté par la puce, s'il existe
  serial_end    text not null default '',
  model         text not null default '',
  registered_at timestamptz,
  last_seen     timestamptz,
  last_nonce    bigint not null default 0,
  refused       integer not null default 0,                              -- essais de ce QR par un autre appareil
  revoked_at    timestamptz,
  replaces      uuid references public.tablet_rights (id),
  free_until    timestamptz,                                             -- libérée en urgence par SeNote, même pendant les cours
  unique (batch_id, number)
);
create index if not exists tablet_rights_serial on public.tablet_rights (serial_hash) where serial_hash is not null;
create unique index if not exists tablet_rights_one_serial on public.tablet_rights (serial_hash) where serial_hash is not null and revoked_at is null;
create unique index if not exists tablet_rights_replaced_once on public.tablet_rights (replaces) where replaces is not null and revoked_at is null;

create table if not exists public.tablet_log (
  id       bigint generated always as identity primary key,
  right_id uuid not null references public.tablet_rights (id),
  action   text not null,
  detail   text not null default '',
  at       timestamptz not null default now()
);
create index if not exists tablet_log_right on public.tablet_log (right_id, at desc);

do $$
declare t text;
begin
  foreach t in array array['tablet_batches', 'tablet_rights', 'tablet_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- 244 bits de hasard : introuvable par essais.
create or replace function public._tablet_token() returns text
language sql volatile set search_path = '' as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
$$;

/* ── Appelées par la fonction `tablet` seulement, après vérification de la puce ── */

-- active, used (QR d'une autre tablette), revoked, wrong_model, wrong_serial, invalid.
create or replace function public.tablet_register(p_token text, p_key_id text, p_public_key text, p_serial_hash text, p_serial_end text, p_model text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v public.tablet_rights;
  v_own public.tablet_rights;
  v_batch public.tablet_batches;
begin
  if p_key_id is null or p_key_id !~ '^[0-9a-f]{64}$' or coalesce(p_public_key, '') = '' then return 'invalid'; end if;
  -- Une tablette à la fois : deux activations simultanées ne prennent jamais deux droits ni le même.
  perform pg_advisory_xact_lock(hashtext('senote-tablettes'));
  select * into v from public.tablet_rights r where r.token = p_token for update;
  if v.id is null then return 'invalid'; end if;
  if v.revoked_at is not null then return 'revoked'; end if;
  if v.key_id = p_key_id then return 'active'; end if;
  select * into v_own from public.tablet_rights r where r.key_id = p_key_id; -- déjà activée avec un autre QR
  if v_own.id is not null then return case when v_own.revoked_at is null then 'active' else 'revoked' end; end if;

  -- La même tablette remise à zéro : sa puce refait une clé, mais atteste le même numéro de série.
  if p_serial_hash is not null then
    select * into v_own from public.tablet_rights r where r.serial_hash = p_serial_hash
     order by (r.revoked_at is null) desc, r.revoked_at desc limit 1 for update;
    if v_own.revoked_at is not null then return 'revoked'; end if; -- volée ou remplacée : un autre QR ne la relance pas
    if v_own.id is not null then
      update public.tablet_rights set key_id = p_key_id, public_key = p_public_key, last_seen = now(), last_nonce = 0 where id = v_own.id;
      insert into public.tablet_log (right_id, action) values (v_own.id, 'reset');
      return 'active';
    end if;
  end if;

  if v.key_id is not null then
    update public.tablet_rights set refused = refused + 1 where id = v.id;
    return 'used';
  end if;
  select * into v_batch from public.tablet_batches b where b.id = v.batch_id;
  if v.replaces is null then -- un remplacement sous garantie peut être d'un autre modèle, et survit à l'arrêt du lot
    if v_batch.revoked_at is not null then return 'revoked'; end if;
    if v_batch.model <> '' and lower(v_batch.model) <> lower(coalesce(p_model, '')) then return 'wrong_model'; end if;
    if cardinality(v_batch.serials) > 0 and (p_serial_hash is null or not (p_serial_hash = any (v_batch.serials))) then return 'wrong_serial'; end if;
  end if;
  update public.tablet_rights
     set key_id = p_key_id, public_key = p_public_key, serial_hash = p_serial_hash, serial_end = left(coalesce(p_serial_end, ''), 6),
         model = left(coalesce(p_model, ''), 60), registered_at = now(), last_seen = now(), last_nonce = 0
   where id = v.id;
  insert into public.tablet_log (right_id, action) values (v.id, 'activated');
  return 'active';
end;
$$;

create or replace function public.tablet_key(p_key_id text) returns text
language sql stable security definer set search_path = '' as $$
  select r.public_key from public.tablet_rights r where r.key_id = p_key_id;
$$;

-- La signature a été vérifiée. Une preuve déjà utilisée (même instant ou plus ancienne) est refusée.
create or replace function public.tablet_seen(p_key_id text, p_nonce bigint) returns text
language plpgsql security definer set search_path = '' as $$
declare v public.tablet_rights;
begin
  select * into v from public.tablet_rights r where r.key_id = p_key_id for update;
  if v.id is null then return 'unknown'; end if;
  if v.revoked_at is not null then return 'revoked'; end if;
  if p_nonce is null or p_nonce <= v.last_nonce then return 'replayed'; end if;
  update public.tablet_rights set last_nonce = p_nonce, last_seen = now() where id = v.id;
  return 'active';
end;
$$;

-- Fin de la libération en urgence (millisecondes), 0 s'il n'y en a pas.
create or replace function public.tablet_free(p_key_id text) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select floor(extract(epoch from r.free_until) * 1000)::bigint from public.tablet_rights r where r.key_id = p_key_id and r.free_until > now()), 0);
$$;

-- Compte Google de secours : après une remise à zéro par les boutons, Android n'accepte que lui. C'est le compte
-- administrateur DÉDIÉ à SeNote, désigné par set_rescue_admin ; jamais tous les administrateurs, dont l'adresse peut être personnelle.
alter table public.app_admins add column if not exists rescue boolean not null default false;
create unique index if not exists app_admins_one_rescue on public.app_admins (rescue) where rescue;
create or replace function public.set_rescue_admin(p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  select a.user_id into v_user from public.app_admins a join auth.users u on u.id = a.user_id
    join auth.identities i on i.user_id = a.user_id and i.provider = 'google' and i.provider_id ~ '^[0-9]{15,25}$'
   where lower(u.email) = lower(trim(p_email)) limit 1;
  if v_user is null then raise exception 'Ce compte n''est pas un administrateur connecté avec Google'; end if;
  update public.app_admins set rescue = false where rescue and user_id <> v_user;
  update public.app_admins set rescue = true where user_id = v_user;
  return 'Compte de secours des tablettes enregistré';
end;
$$;
create or replace function public.tablet_rescue() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(i.provider_id order by i.provider_id), '{}')
    from public.app_admins a join auth.identities i on i.user_id = a.user_id
   where a.rescue and i.provider = 'google' and i.provider_id ~ '^[0-9]{15,25}$';
$$;

/* ── Administrateur de SeNote ─────────────────────────────────────────────── */

create or replace function public.admin_tablets() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'label', b.label, 'model', b.model, 'serials', cardinality(b.serials),
            'created_at', b.created_at, 'revoked', b.revoked_at is not null,
            'total', (select count(*) from public.tablet_rights r where r.batch_id = b.id and r.revoked_at is null),
            'active', (select count(*) from public.tablet_rights r where r.batch_id = b.id and r.revoked_at is null and r.key_id is not null),
            'refused', (select coalesce(sum(r.refused), 0) from public.tablet_rights r where r.batch_id = b.id))
          order by b.created_at desc), '[]'::jsonb) from public.tablet_batches b);
end;
$$;

create or replace function public.admin_tablet_batch(p_batch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'number', r.number,
            'token', case when r.revoked_at is null and (r.key_id is not null or r.replaces is not null or b.revoked_at is null) then r.token end,
            'state', case when r.revoked_at is not null then 'revoked' when r.key_id is not null then 'active' when b.revoked_at is not null and r.replaces is null then 'stopped' else 'new' end,
            'model', r.model, 'serial_end', r.serial_end, 'registered_at', r.registered_at, 'last_seen', r.last_seen, 'refused', r.refused,
            'free_until', case when r.free_until > now() then r.free_until end,
            'replaces', (select o.number from public.tablet_rights o where o.id = r.replaces),
            'replaced_by', (select n.number from public.tablet_rights n where n.replaces = r.id and n.revoked_at is null),
            'log', (select coalesce(jsonb_agg(jsonb_build_object('action', l.action, 'detail', l.detail, 'at', l.at) order by l.at desc, l.id desc), '[]'::jsonb)
                      from (select * from public.tablet_log x where x.right_id = r.id order by x.at desc, x.id desc limit 10) l))
          order by r.number), '[]'::jsonb)
            from public.tablet_rights r join public.tablet_batches b on b.id = r.batch_id where r.batch_id = p_batch);
end;
$$;

-- `p_serials` : numéros de série vendus par le fournisseur, facultatifs. Seule leur empreinte est gardée.
create or replace function public.admin_new_tablets(p_label text, p_quantity integer, p_model text, p_serials text[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v uuid;
  v_serials text[];
begin
  perform public._require_admin();
  if char_length(public._tidy(p_label, 80)) < 2 or p_quantity is null or p_quantity not between 1 and 500 then raise exception 'invalid'; end if;
  select coalesce(array_agg(distinct encode(sha256(convert_to('senote-serial:' || upper(btrim(s)), 'UTF8')), 'hex')), '{}') into v_serials
    from unnest(coalesce(p_serials, '{}')) s where btrim(s) <> '';
  if cardinality(v_serials) > 0 and cardinality(v_serials) < p_quantity then raise exception 'serials_missing'; end if;
  insert into public.tablet_batches (label, model, serials) values (public._tidy(p_label, 80), public._tidy(p_model, 60), v_serials) returning id into v;
  insert into public.tablet_rights (batch_id, number, token) select v, n, public._tablet_token() from generate_series(1, p_quantity) n;
  return v;
end;
$$;

-- Feuille de QR perdue ou copiée : les QR jamais utilisés meurent. Les tablettes déjà activées ne changent pas.
create or replace function public.admin_revoke_batch(p_batch uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  update public.tablet_batches set revoked_at = coalesce(revoked_at, now()) where id = p_batch;
end;
$$;

-- Volée, fraude : plus de Premium sur cette tablette, même remise à zéro, même avec un autre QR.
create or replace function public.admin_revoke_tablet(p_right uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  update public.tablet_rights set revoked_at = now() where id = p_right and revoked_at is null;
  if not found then raise exception 'tablet_unknown'; end if;
  insert into public.tablet_log (right_id, action) values (p_right, 'revoked');
end;
$$;

-- Casse, garantie, erreur : l'ancienne tablette perd son droit, un QR neuf l'active sur une autre. Jamais deux à la fois.
create or replace function public.admin_replace_tablet(p_right uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.tablet_rights;
  v_new uuid;
begin
  perform public._require_admin();
  perform pg_advisory_xact_lock(hashtext('senote-tablettes'));
  select * into v from public.tablet_rights r where r.id = p_right for update;
  if v.id is null then raise exception 'tablet_unknown'; end if;
  if exists (select 1 from public.tablet_rights n where n.replaces = p_right and n.revoked_at is null) then raise exception 'tablet_replaced'; end if;
  update public.tablet_rights set revoked_at = coalesce(revoked_at, now()) where id = p_right;
  insert into public.tablet_rights (batch_id, number, token, replaces)
  select v.batch_id, max(r.number) + 1, public._tablet_token(), p_right from public.tablet_rights r where r.batch_id = v.batch_id
  returning id into v_new;
  insert into public.tablet_log (right_id, action) values (p_right, 'replaced');
  return v_new;
end;
$$;

-- Secours pour UNE tablette, sans toucher à l'école : libre pendant p_hours (0 : la libération s'arrête). Le motif est gardé.
create or replace function public.admin_free_tablet(p_right uuid, p_hours integer, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if p_hours is null or p_hours not between 0 and 720 then raise exception 'invalid'; end if;
  if p_hours > 0 and char_length(public._tidy(p_reason, 100)) < 3 then raise exception 'reason_missing'; end if;
  update public.tablet_rights set free_until = case when p_hours > 0 then now() + make_interval(hours => p_hours) end where id = p_right and key_id is not null;
  if not found then raise exception 'tablet_unknown'; end if;
  insert into public.tablet_log (right_id, action, detail)
  values (p_right, case when p_hours > 0 then 'freed' else 'unfreed' end, case when p_hours > 0 then p_hours || ' h · ' || public._tidy(p_reason, 100) else '' end);
end;
$$;

-- Révoquée par erreur, ou retrouvée. Impossible si la remplaçante est déjà activée.
create or replace function public.admin_restore_tablet(p_right uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.tablet_rights;
begin
  perform public._require_admin();
  perform pg_advisory_xact_lock(hashtext('senote-tablettes'));
  select * into v from public.tablet_rights r where r.id = p_right for update;
  if v.id is null or v.revoked_at is null then raise exception 'tablet_unknown'; end if;
  if exists (select 1 from public.tablet_rights n where n.replaces = p_right and n.key_id is not null and n.revoked_at is null) then raise exception 'tablet_replaced'; end if;
  if v.serial_hash is not null and exists (select 1 from public.tablet_rights r where r.serial_hash = v.serial_hash and r.revoked_at is null) then raise exception 'tablet_replaced'; end if;
  update public.tablet_rights set revoked_at = now() where replaces = p_right and key_id is null and revoked_at is null;
  update public.tablet_rights set revoked_at = null where id = p_right;
  insert into public.tablet_log (right_id, action) values (p_right, 'restored');
end;
$$;

revoke all on function public._tablet_token(), public.tablet_register(text, text, text, text, text, text), public.tablet_key(text),
  public.tablet_seen(text, bigint), public.tablet_free(text), public.tablet_rescue(), public.set_rescue_admin(text) from public, anon, authenticated;
grant execute on function public.tablet_register(text, text, text, text, text, text), public.tablet_key(text),
  public.tablet_seen(text, bigint), public.tablet_free(text), public.tablet_rescue(), public.set_rescue_admin(text) to service_role;

revoke all on function public.admin_tablets(), public.admin_tablet_batch(uuid), public.admin_new_tablets(text, integer, text, text[]),
  public.admin_revoke_batch(uuid), public.admin_revoke_tablet(uuid), public.admin_replace_tablet(uuid), public.admin_restore_tablet(uuid), public.admin_free_tablet(uuid, integer, text) from public, anon;
grant execute on function public.admin_tablets(), public.admin_tablet_batch(uuid), public.admin_new_tablets(text, integer, text, text[]),
  public.admin_revoke_batch(uuid), public.admin_revoke_tablet(uuid), public.admin_replace_tablet(uuid), public.admin_restore_tablet(uuid), public.admin_free_tablet(uuid, integer, text) to authenticated;
