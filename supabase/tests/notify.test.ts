// Demandes d'ami, cahiers envoyés, invitations et rappels : vrais fichiers SQL (Postgres embarqué).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { payloadFor, topicFor, ttlFor } from "../functions/push-message/core.ts";
import type { NoticeClaim } from "../functions/push-message/core.ts";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [ME, FRIEND] = [id(1), id(2)];
const sql = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8").replace(/create extension[^;]*;/g, "");
const KEY = "B".repeat(87), AUTH = "a".repeat(22);
const EP = "https://fcm.googleapis.com/fcm/send/moi", EP2 = "https://web.push.apple.com/moi2";

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
    create table storage.objects (bucket_id text, name text);
    alter table storage.objects enable row level security;
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    create schema net;
    create table net.calls (body jsonb);
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql security definer as
      $$ insert into net.calls values (body) returning 1::bigint $$;
    create schema cron;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(n text, s text, c text) returns bigint language sql as
      $$ insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = s, command = c returning 1::bigint $$;`);
  for (const f of ["friends.sql", "collab.sql", "push.sql", "notify.sql", "notify.sql"]) await db.exec(sql(f));
  for (const u of [ME, FRIEND]) await db.exec(`insert into auth.users values ('${u}','x${u}@test.sn')`);
  const as = (u: string) => db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);
  const root = () => db.exec("reset role");
  const rows = async <T = Record<string, any>>(q: string, p: unknown[] = []) => (await db.query<T>(q, p)).rows;
  await as(ME);
  await rows(`select ensure_my_profile('Moi')`);
  await rows(`select save_push_subscription($1,$2,$3)`, [EP, KEY, AUTH]);
  await as(FRIEND);
  await rows(`select ensure_my_profile('Awa')`);
  const outbox = async () => {
    await root();
    return rows(`select id, user_id, type, title, body, url, endpoint from push_outbox order by created_at, body`);
  };
  return { db, as, root, rows, outbox };
}

test("demande d'ami, cahier envoyé, invitation : une notification chacun, au destinataire abonné", async () => {
  const { db, as, root, rows, outbox } = await setup();
  await as(FRIEND);
  await rows(`select send_request($1)`, [ME]);
  let out = await outbox();
  assert.deepEqual(out.map((o) => [o.user_id, o.type, o.title, o.url]), [[ME, "friend", "Awa", "view=friends&tab=friends"]]);
  await as(ME);
  await rows(`select send_request($1)`, [FRIEND]); // acceptation : rien de plus, l'autre n'est pas abonné
  await as(FRIEND);
  const share = (await rows(`select * from send_share($1, 'Maths', 3, 10)`, [ME]))[0];
  assert.equal((await outbox()).length, 1, "rien tant que le fichier n'est pas déposé");
  await db.exec(`insert into storage.objects values ('shared-notebooks', '${share.file_path}')`);
  await as(FRIEND);
  await rows(`select mark_share_ready($1)`, [share.id]);
  await as(FRIEND);
  const nb = (await rows(`select collab_create('Physique', null, '{}'::jsonb) i`))[0].i;
  await rows(`select collab_invite($1, $2, 'editor')`, [nb, ME]);
  out = await outbox();
  assert.deepEqual(out.map((o) => o.type), ["friend", "share", "invite"]);
  assert.match(out[1].body, /Maths/);
  assert.match(out[2].body, /Physique/);
  assert.equal((await rows(`select * from net.calls`)).length, 3);
  await db.exec("set role service_role");
  const c = (await rows(`select claim_notice_push($1) c`, [out[2].id]))[0].c as NoticeClaim;
  assert.equal(c.subscriptions.length, 1);
  assert.equal((await rows(`select claim_notice_push($1) c`, [out[2].id]))[0].c, null);
  assert.equal(JSON.parse(payloadFor(c)).url, "view=friends&tab=received");
  assert.ok(topicFor(c).length <= 32);
  assert.equal(ttlFor(c), 86400);
  assert.equal(ttlFor({ ...c, type: "planning" }), 900);
  await root();
});

const item = (start: Date, more: Record<string, unknown> = {}) => ({
  id: "ev-1", title: "Maths", place: "Salle 2", clock: "10:00", start: start.toISOString(), lead: 10, weekly: false, tz: "Africa/Dakar", ...more,
});
const inMin = (m: number) => new Date(Date.now() + m * 60000);

test("rappel : avant puis à l'heure, une fois chacun, même si l'app resynchronise", async () => {
  const { db, as, rows, outbox } = await setup();
  const start = inMin(30);
  const sync = async (items: unknown[], ep = EP) => {
    await as(ME);
    await rows(`select planning_sync($1, $2::jsonb)`, [ep, JSON.stringify(items)]);
    await db.exec("reset role");
  };
  const advance = async (minutes: number) => {
    // Le temps passe : on recule les échéances.
    await db.exec(`update planning_reminders set due_at = due_at - interval '${minutes} minutes', start_at = start_at - interval '${minutes} minutes'`);
  };
  await sync([item(start)]);
  await rows(`select _planning_tick()`);
  assert.equal((await outbox()).length, 0);
  await advance(20);
  await rows(`select _planning_tick()`);
  await rows(`select _planning_tick()`);
  let out = await outbox();
  assert.deepEqual(out.map((o) => [o.title, o.body, o.endpoint]), [["Maths", "Commence à 10:00 · Salle 2", EP]]);
  await sync([item(new Date(start.getTime() - 20 * 60000))]); // l'app rouvre entre les deux
  await rows(`select _planning_tick()`);
  assert.equal((await outbox()).length, 1, "« avant » ne repart pas");
  await advance(10);
  await rows(`select _planning_tick()`);
  out = await outbox();
  assert.equal(out.length, 2);
  assert.ok(out.some((o) => o.body.startsWith("C’est l’heure")));
  assert.equal((await rows(`select * from planning_reminders`)).length, 0);
});

test("rappel hebdomadaire, « à l'heure » seul, retard, suppression, déconnexion, appareil d'un autre", async () => {
  const { db, as, rows, outbox } = await setup();
  const sync = async (items: unknown[]) => {
    await as(ME);
    await rows(`select planning_sync($1, $2::jsonb)`, [EP, JSON.stringify(items)]);
    await db.exec("reset role");
  };
  await sync([item(inMin(5), { weekly: true, lead: 0 })]);
  await db.exec(`update planning_reminders set start_at = now(), due_at = now()`);
  await rows(`select _planning_tick()`);
  assert.equal((await outbox()).length, 1);
  const [next] = await rows(`select round(extract(epoch from start_at - now()) / 86400) d, stage from planning_reminders`);
  assert.deepEqual([Number(next.d), next.stage], [7, 1]);
  await db.exec(`update planning_reminders set due_at = now() - interval '1 hour', start_at = now() - interval '1 hour'`);
  await rows(`select _planning_tick()`);
  assert.equal((await outbox()).length, 1, "un rappel trop vieux n'est pas envoyé");
  await sync([]);
  assert.equal((await rows(`select * from planning_reminders`)).length, 0);
  await sync([item(inMin(60))]);
  await as(FRIEND);
  await assert.rejects(rows(`select planning_sync($1, '[]'::jsonb)`, [EP]), /not_found/);
  await assert.rejects(rows(`select * from planning_reminders`), /permission denied/);
  await assert.rejects(rows(`select * from push_outbox`), /permission denied/);
  await assert.rejects(rows(`select _planning_tick()`), /permission denied/);
  await as(ME);
  await rows(`select remove_push_subscription($1)`, [EP]);
  await db.exec("reset role");
  assert.equal((await rows(`select * from planning_reminders`)).length, 0);
});

test("demande d'adhésion : le professeur est prévenu dans SeNote et JokkoNote ; JokkoNote ne reçoit rien de personnel", async () => {
  const { db, as, root, rows } = await setup();
  await root();
  await db.exec(`alter table auth.users add column raw_user_meta_data jsonb`);
  await db.exec(sql("roles.sql"));
  const JOKKO = "https://fcm.googleapis.com/fcm/send/bureau";
  await as(ME);
  await rows(`select choose_role('teacher')`);
  await rows(`select save_jokko_push_subscription($1,$2,$3)`, [JOKKO, KEY, AUTH]);
  await root();
  await db.exec(`select approve_teacher((select email from auth.users where id = '${ME}'))`);
  await as(ME);
  const code = (await rows(`select teacher_save_class('CLS', '3e A', '3e', null) c`))[0].c.join_code;
  await as(FRIEND);
  await rows(`select choose_role('student')`);
  await rows(`select join_class($1)`, [code]);
  await rows(`select join_class($1)`, [code]);
  await root();
  const sent = await rows<{ id: string; type: string; body: string }>(`select id, type, body from push_outbox where user_id = '${ME}'`);
  assert.deepEqual(sent.map((n) => n.type), ["class"]);
  const claim = async (n: string) => (await rows<{ c: NoticeClaim }>(`select claim_notice_push($1) c`, [n]))[0].c;
  assert.deepEqual((await claim(sent[0].id)).subscriptions.map((s) => s.endpoint).sort(), [JOKKO, EP].sort());
  // Une demande d'ami ne part que vers SeNote.
  await as(ME);
  await rows(`select save_push_subscription($1,$2,$3)`, [EP, KEY, AUTH]);
  await root();
  const other = (await rows<{ id: string }>(
    `insert into push_outbox (user_id, type, title, body, tag, url) values ('${ME}', 'friend', 'x', 'y', 'friend:1', 'view=friends') returning id`))[0].id;
  assert.deepEqual((await claim(other)).subscriptions.map((s) => s.endpoint), [EP]);
});
