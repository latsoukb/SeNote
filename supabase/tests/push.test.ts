// Notifications push : vrais fichiers SQL (Postgres embarqué) et cœur de la fonction `push-message`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { excerpt, handlePushMessage } from "../functions/push-message/core.ts";
import type { Claim, Deps } from "../functions/push-message/core.ts";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [ME, FRIEND, STRANGER] = [id(1), id(2), id(3)];
const sql = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const KEY = "B".repeat(87), AUTH = "a".repeat(22);
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc";

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
    create table storage.objects (bucket_id text, name text);
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    create schema net;
    create table net.calls (body jsonb);
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql security definer as
      $$ insert into net.calls values (body) returning 1::bigint $$;`);
  await db.exec(sql("friends.sql"));
  const push = sql("push.sql").replace(/create extension[^;]*;/, "");
  await db.exec(push);
  await db.exec(push); // rejouable
  for (const u of [ME, FRIEND, STRANGER]) await db.exec(`insert into auth.users values ('${u}','x${u}@test.sn')`);
  const as = (u: string) => db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);
  const root = () => db.exec("reset role");
  const rows = async <T = Record<string, unknown>>(q: string, p: unknown[] = []) => (await db.query<T>(q, p)).rows;
  await as(ME);
  await rows(`select ensure_my_profile('Awa')`);
  await as(FRIEND);
  await rows(`select ensure_my_profile('Bineta')`);
  await rows(`select send_request($1)`, [ME]);
  await as(ME);
  await rows(`select send_request($1)`, [FRIEND]);
  const send = async (from: string, to: string, body: string) => {
    await as(from);
    return (await rows<{ id: string }>(`select (send_message($1,$2)).id`, [to, body]))[0].id;
  };
  const claim = async (msg: string) => {
    await db.exec("reset role; set role service_role");
    return (await rows<{ c: Claim | null }>(`select claim_message_push($1) c`, [msg]))[0].c;
  };
  const calls = async () => {
    await root();
    return rows(`select * from net.calls`);
  };
  return { db, as, root, rows, send, claim, calls };
}

test("sans appareil abonné, aucun appel ; abonné, un appel par message et une seule réservation", async () => {
  const { as, rows, send, claim, calls } = await setup();
  await send(FRIEND, ME, "salut");
  assert.equal((await calls()).length, 0);
  await as(ME);
  await rows(`select save_push_subscription($1,$2,$3)`, [ENDPOINT, KEY, AUTH]);
  const msg = await send(FRIEND, ME, "tu viens ?");
  assert.equal((await calls()).length, 1);
  const c = await claim(msg);
  assert.equal(c?.name, "Bineta");
  assert.equal(c?.body, "tu viens ?");
  assert.equal(c?.unread, 2);
  assert.equal(c?.subscriptions.length, 1);
  assert.equal(await claim(msg), null);
});

test("message lu, ancien, ou d'un ex-ami : pas de notification", async () => {
  const { as, root, db, rows, send, claim } = await setup();
  await as(ME);
  await rows(`select save_push_subscription($1,$2,$3)`, [ENDPOINT, KEY, AUTH]);
  const read = await send(FRIEND, ME, "a");
  await as(ME);
  await rows(`select mark_read($1)`, [FRIEND]);
  assert.equal(await claim(read), null);
  const old = await send(FRIEND, ME, "b");
  await root();
  await db.exec(`update messages set created_at = now() - interval '1 hour' where id = '${old}'`);
  assert.equal(await claim(old), null);
  const gone = await send(FRIEND, ME, "c");
  await as(ME);
  await rows(`select remove_friend($1)`, [FRIEND]);
  assert.equal(await claim(gone), null);
});

test("droits : adresses inconnues refusées, abonnements illisibles, réservation interdite aux clients", async () => {
  const { as, rows, root } = await setup();
  await as(ME);
  await assert.rejects(rows(`select save_push_subscription('https://evil.example/x',$1,$2)`, [KEY, AUTH]));
  await assert.rejects(rows(`select save_push_subscription('https://fcm.googleapis.com.evil.example/x',$1,$2)`, [KEY, AUTH]));
  await rows(`select save_push_subscription($1,$2,$3)`, [ENDPOINT, KEY, AUTH]);
  await assert.rejects(rows(`select * from push_subscriptions`), /permission denied/);
  await assert.rejects(rows(`select claim_message_push($1)`, [id(9)]), /permission denied/);
  // Un autre compte sur le même appareil le reprend ; l'ancien ne reçoit plus rien.
  await as(STRANGER);
  await rows(`select save_push_subscription($1,$2,$3)`, [ENDPOINT, KEY, AUTH]);
  await as(ME);
  await rows(`select remove_push_subscription($1)`, [ENDPOINT]); // pas le sien : sans effet
  await root();
  assert.deepEqual(await rows(`select user_id from push_subscriptions`), [{ user_id: STRANGER }]);
});

test("une panne de pg_net n'empêche pas le message de partir", async () => {
  const { as, root, db, rows, send } = await setup();
  await as(ME);
  await rows(`select save_push_subscription($1,$2,$3)`, [ENDPOINT, KEY, AUTH]);
  await root();
  await db.exec(`drop function net.http_post(text, jsonb, jsonb, integer)`);
  assert.ok(await send(FRIEND, ME, "quand même"));
});

const request = (body: unknown) => new Request("http://x", { method: "POST", body: JSON.stringify(body) });

test("fonction : envoie à chaque appareil, oublie les abonnements morts, ignore le reste", async () => {
  const sent: string[] = [], forgotten: string[] = [];
  const deps: Deps = {
    claim: async () => ({
      sender: FRIEND, name: "Bineta", body: "é".repeat(300), unread: 3,
      subscriptions: ["ok", "dead", "boom"].map((endpoint) => ({ endpoint, p256dh: KEY, auth: AUTH })),
    }),
    send: async (sub, payload, topic) => {
      if (sub.endpoint === "boom") throw new Error("réseau");
      assert.equal(topic.length, 32);
      sent.push(payload);
      return sub.endpoint === "dead" ? 410 : 201;
    },
    forget: async (e) => void forgotten.push(e),
    wait: async () => {},
    log: () => {},
  };
  assert.equal((await handlePushMessage(request({ id: id(5) }), deps)).status, 204);
  assert.equal(sent.length, 2);
  assert.deepEqual(forgotten, ["dead"]);
  const payload = JSON.parse(sent[0]);
  assert.equal(payload.title, "Bineta");
  assert.equal(Array.from(payload.body).length, 120);
  assert.equal((await handlePushMessage(request({ id: "x" }), deps)).status, 400);
  assert.equal((await handlePushMessage(new Request("http://x"), deps)).status, 405);
  assert.equal((await handlePushMessage(request({ id: id(5) }), { ...deps, claim: async () => null })).status, 204);
  assert.equal(sent.length, 2);
  // Abonnement tout neuf : un second essai, et jamais d'effacement.
  forgotten.length = 0;
  const answers = [410, 201];
  const fresh: Deps = {
    ...deps,
    claim: async () => ({ sender: FRIEND, name: "B", body: "x", unread: 1, subscriptions: [{ endpoint: "neuf", p256dh: KEY, auth: AUTH, fresh: true }] }),
    send: async () => answers.shift() ?? 410,
  };
  await handlePushMessage(request({ id: id(5) }), fresh);
  assert.equal(answers.length, 0);
  await handlePushMessage(request({ id: id(5) }), fresh);
  assert.deepEqual(forgotten, []);
  assert.equal(excerpt("  a\n\nb  "), "a b");
});
