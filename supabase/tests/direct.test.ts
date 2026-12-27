// La classe en direct : qui reçoit un signal, et quand. Vrai SQL, Postgres embarqué.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [PROF, AWA, MODOU, INTRUS] = [id(1), id(2), id(3), id(4)];
const sql = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8").replace(/create extension[^;]*;/g, "");

test("devoir, copie, note, demande, message, lecture : seuls les comptes concernés sont prévenus", async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text);
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    create schema realtime; create table realtime.messages (extension text, topic text); alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql as $$ select current_setting('test.topic', true) $$;
    grant usage on schema realtime to authenticated; grant select on realtime.messages to authenticated;
    create schema net; create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql as $$ select 1::bigint $$;
    create schema cron; create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ select 1::bigint $$;
    create publication supabase_realtime;`);
  for (const f of ["friends.sql", "collab.sql", "push.sql", "notify.sql", "roles.sql", "messages.sql", "devoirs.sql", "direct.sql", "direct.sql"]) await db.exec(sql(f));
  const names = { [PROF]: "Mme Sow", [AWA]: "Awa", [MODOU]: "Modou", [INTRUS]: "Intrus" };
  for (const [u, n] of Object.entries(names)) await db.query("insert into auth.users values ($1,$2,$3)", [u, `${u.slice(-1)}@test.sn`, { full_name: n }]);
  await db.exec(`insert into account_roles (user_id, role) select id, 'student' from auth.users; insert into teacher_asks (user_id) values ('${PROF}'); insert into teacher_approvals (user_id) values ('${PROF}')`);
  const one = async (u: string, q: string) => {
    await db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);
    try { return Object.values((await db.query<any>(q)).rows[0] ?? {})[0] as any; } finally { await db.exec("reset role; set test.uid = ''"); }
  };
  let before: Record<string, number> = {};
  const heard = async () => {
    const now = Object.fromEntries((await db.query<any>("select user_id, n from class_signals")).rows.map((r) => [r.user_id, Number(r.n)]));
    const out = Object.keys(now).filter((u) => now[u] !== before[u]).map((u) => names[u]).sort();
    before = now;
    return out;
  };
  const klass = await one(PROF, "select teacher_save_class('C1', '3e', '3e', null)");
  await one(PROF, "select jokko_class_create('C1', '3e')");
  const cid = (await one(PROF, "select teacher_classes()"))[0].id;
  await one(AWA, `select join_class('${klass.join_code}')`);
  assert.deepEqual(await heard(), ["Awa", "Mme Sow"]);
  await one(MODOU, `select join_class('${klass.join_code}')`);
  for (const u of [AWA, MODOU]) await one(PROF, `select teacher_decide_join('${cid}', '${u}', true)`);
  assert.deepEqual(await heard(), ["Awa", "Mme Sow", "Modou"]);

  const d = await one(PROF, `select devoir_create(p_class => '${cid}', p_title => 'A', p_instructions => '', p_due => now() + interval '2 days', p_students => array['${AWA}']::uuid[])`);
  assert.deepEqual(await heard(), ["Awa", "Mme Sow"]); // pas Modou : ce devoir n'est pas pour lui
  await one(PROF, `select devoir_create('${cid}', 'B', '', now() + interval '2 days')`);
  assert.deepEqual(await heard(), ["Awa", "Mme Sow", "Modou"]);
  const path = `copies/${d}/${AWA}/${id(9)}.pdf`;
  await db.query("insert into storage.objects values ('devoirs', $1)", [path]);
  await one(AWA, `select devoir_submit('${d}', '${path}')`);
  assert.deepEqual(await heard(), ["Awa", "Mme Sow"]);
  await one(PROF, `select devoir_grade('${d}', '${AWA}', '${path}', 12, 'Bien')`);
  await one(PROF, `select devoir_return('${d}')`);
  assert.deepEqual(await heard(), ["Awa", "Mme Sow"]);
  const m = await one(PROF, `select jokko_send_to('C1', '{"title":"T"}', array['${MODOU}']::uuid[])`);
  assert.deepEqual(await heard(), ["Modou"]);
  await one(MODOU, `select my_class_message_seen('${m.id}')`);
  assert.deepEqual(await heard(), ["Mme Sow"]);
  await one(PROF, `select jokko_message_delete('C1', '${m.id}')`);
  assert.deepEqual(await heard(), ["Modou"]);

  // Le canal et la ligne d'un autre restent fermés.
  await db.exec(`insert into realtime.messages values ('x', 'x'); set test.topic = 'classe:${AWA}'`);
  assert.equal(await one(AWA, "select count(*)::int from realtime.messages"), 1);
  assert.equal(await one(INTRUS, "select count(*)::int from realtime.messages"), 0);
  assert.equal(await one(INTRUS, "select count(*)::int from class_signals"), 0);

  // Le signal en panne ne bloque jamais l'action.
  await db.exec("alter table class_signals rename to panne");
  assert.ok(await one(PROF, `select devoir_create('${cid}', 'C', '', now() + interval '2 days')`));
});
