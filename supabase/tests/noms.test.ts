// Le nom choisi est le seul montré : classes, demandes, messages du professeur, notifications, école, administration.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [ADMIN, PROF, AWA] = [id(1), id(2), id(3)];
const sql = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8").replace(/create extension[^;]*;/g, "");

async function setup() {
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
    create table storage.objects (bucket_id text, name text, owner_id text, created_at timestamptz not null default now(), unique (bucket_id, name));
    alter table storage.objects enable row level security;
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    create schema net;
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql as $$ select 1::bigint $$;
    create schema cron;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(n text, s text, c text) returns bigint language sql as
      $$ insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = s returning 1::bigint $$;
    create publication supabase_realtime;`);
  for (const f of ["profiles.sql", "payments.sql", "friends.sql", "collab.sql", "push.sql", "notify.sql", "roles.sql", "messages.sql",
    "classes.sql", "devoirs.sql", "admin.sql", "chat.sql", "direct.sql", "ecole.sql"]) await db.exec(sql(f));
  for (const [u, name] of [[ADMIN, "Admin"], [PROF, "Compte Google Du Prof"], [AWA, "Compte Google D'Awa"]]) {
    await db.query("insert into auth.users values ($1,$2,$3)", [u, `${u.slice(-1)}@test.sn`, { full_name: name }]);
    await db.query("insert into push_subscriptions (user_id, endpoint, p256dh, auth, app) values ($1,$2,$4,$5,$3)", [u, `https://fcm.googleapis.com/fcm/send/${u}`, u === AWA ? "senote" : "jokko", "B" + "a".repeat(86), "a".repeat(22)]);
  }
  await db.query("select set_admin('1@test.sn')");
  const run = async (u: string, q: string, p: unknown[] = []) => {
    await db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);
    try { return Object.values((await db.query<any>(q, p)).rows[0] ?? {})[0] as any; }
    finally { await db.exec("reset role; set test.uid = ''"); }
  };
  return { db, run };
}

test("nom choisi : partout, y compris ce qui a été envoyé avant de le changer", async () => {
  const { db, run } = await setup();
  await run(PROF, "select set_display_name('Mme Sow')");
  await run(AWA, "select set_display_name('Awa D.')");
  await run(AWA, "select choose_role('student')");
  await run(PROF, "select ask_teacher()");
  assert.equal((await run(ADMIN, "select admin_overview()")).requests[0].name, "Mme Sow");
  await run(ADMIN, `select admin_decide_teacher('${PROF}', true)`);
  await run(PROF, "select jokko_class_create('CLS-3A', '3e A')");
  const { join_code } = await run(PROF, "select teacher_save_class('CLS-3A', '3e A', '3e', null)");
  await run(AWA, "select join_class($1)", [join_code]);
  // Le nom change pendant que la demande attend : le professeur voit le nouveau.
  await run(AWA, "select set_display_name('Awa Diop')");
  const [klass] = await run(PROF, "select teacher_classes()");
  assert.equal(klass.requests[0].name, "Awa Diop");
  await run(PROF, "select teacher_decide_join($1, $2, true)", [klass.id, AWA]);
  const sent = await run(PROF, "select jokko_send('CLS-3A', $1)", [{ title: "Contrôle", body: "Lundi" }]);
  assert.equal(sent.teacherName, "Mme Sow");
  await run(AWA, "select my_class_message_seen($1)", [sent.id]);

  await run(PROF, "select set_display_name('Madame Sow')");
  await run(AWA, "select set_display_name('Awa 3e A')");
  assert.equal((await run(AWA, "select my_class_messages()"))[0].teacherName, "Madame Sow");
  assert.equal((await run(AWA, "select my_class_message($1)", [sent.id])).teacherName, "Madame Sow");
  const room = await run(PROF, "select jokko_class('CLS-3A')");
  assert.equal(room.communications[0].readBy[0].displayName, "Awa 3e A");
  assert.equal((await run(PROF, "select teacher_classes()"))[0].members[0].name, "Awa 3e A");
  assert.equal((await run(ADMIN, "select admin_overview()")).teachers[0].name, "Madame Sow");

  const shown = (await db.query<any>("select title, body from push_outbox")).rows.map((r) => `${r.title} ${r.body}`).join("\n");
  assert.match(shown, /Message de Mme Sow/);
  assert.match(shown, /Awa D\. veut rejoindre/);
  assert.doesNotMatch(shown, /Compte Google/);
});

test("nom choisi : rattrapé en rejouant le SQL, sans toucher un autre professeur ; personne ne lit ni ne force un nom", async () => {
  const { db, run } = await setup();
  await db.exec(`insert into jokko_rooms (class_id, name, teacher_id) values ('A', 'A', 'sb-${PROF}'), ('B', 'B', 'sb-${ADMIN}');
    insert into display_names (user_id, name) values ('${PROF}', 'Mme Sow');
    insert into jokko_messages (id, class_id, created_at, data, attachments) values
      ('m1', 'A', 1, '{"teacherId":"sb-${PROF}","teacherName":"Compte Google Du Prof","title":"t"}', '[]'),
      ('m2', 'B', 1, '{"teacherId":"sb-${ADMIN}","teacherName":"Admin","title":"t"}', '[]')`);
  await db.exec(sql("chat.sql"));
  assert.deepEqual((await db.query<any>("select data ->> 'teacherName' n, data ->> 'title' t from jokko_messages order by id")).rows,
    [{ n: "Mme Sow", t: "t" }, { n: "Admin", t: "t" }]);
  await assert.rejects(run(AWA, `select _spread_name('${PROF}', 'Pirate')`), /permission denied/);
  await assert.rejects(run(AWA, `select _shown_name('${PROF}')`), /permission denied/);
});
