// Administration et archivage : les vrais fichiers SQL dans un Postgres embarqué.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [LAT, PROF, AWA, MODOU, PIRATE] = [id(1), id(2), id(3), id(4), id(5)];
const sql = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8").replace(/create extension[^;]*;/g, "");
const file = (n: number) => `${id(n)}.pdf`;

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
    grant usage on schema storage to authenticated, anon;
    grant select, insert, update, delete on storage.objects to authenticated;
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    create schema net;
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql as $$ select 1::bigint $$;
    create schema cron;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(n text, s text, c text) returns bigint language sql as
      $$ insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = s, command = c returning 1::bigint $$;`);
  const files = ["friends.sql", "collab.sql", "push.sql", "notify.sql", "library.sql", "roles.sql", "devoirs.sql", "admin.sql"];
  for (const f of [...files, "roles.sql", "devoirs.sql", "admin.sql"]) await db.exec(sql(f)); // rejouables
  for (const [u, name] of [[LAT, "Lat"], [PROF, "Mme Sow"], [AWA, "Awa"], [MODOU, "Modou"], [PIRATE, "Pirate"]]) {
    await db.query(`insert into auth.users values ($1, $2, $3)`, [u, `${u.slice(-1)}@test.sn`, { full_name: name }]);
  }
  const as = (u: string) => db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);
  const anon = () => db.exec("reset role; set test.uid = ''; set role anon");
  const root = () => db.exec("reset role; set test.uid = ''");
  const one = async (q: string) => Object.values((await db.query<Record<string, any>>(q)).rows[0] ?? {})[0] as any;
  const fails = (q: string, re: RegExp) => assert.rejects(db.query(q), re, q);
  const put = (name: string, bucket = "devoirs") => db.query(`insert into storage.objects (bucket_id, name) values ('${bucket}', '${name}')`);
  const sees = async (name: string) => (await db.query(`select 1 from storage.objects where name = '${name}'`)).rows.length === 1;
  await db.query(`select set_admin('1@test.sn')`);
  await db.query(`insert into push_subscriptions (endpoint, user_id, p256dh, auth) values ($1, $2, $3, $4)`,
    ["https://fcm.googleapis.com/x", LAT, "a".repeat(87), "b".repeat(22)]);
  return { db, as, anon, root, one, fails, put, sees };
}

/** Un enseignant validé par l'administrateur, sa classe, deux élèves, un devoir avec une copie notée et renvoyée. */
async function school() {
  const t = await setup();
  const { as, one, put } = t;
  await as(PROF);
  await one(`select choose_role('teacher')`);
  await as(LAT);
  await one(`select admin_decide_teacher('${PROF}', true)`);
  await as(PROF);
  const klass = await one(`select teacher_save_class('CLS-A', '3e A', '3e', null)`);
  for (const u of [AWA, MODOU]) {
    await as(u);
    await one(`select choose_role('student')`);
    await one(`select join_class('${klass.join_code}')`);
  }
  await as(PROF);
  for (const k of await one(`select teacher_classes()`)) for (const r of k.requests) await one(`select teacher_decide_join('${k.id}', '${r.user_id}', true)`);
  const classId = (await one("select teacher_classes()"))[0].id;
  const sujet = `sujets/${PROF}/${file(1)}`;
  await put(sujet);
  const d = await one(`select devoir_create('${classId}', 'Thalès', 'ex 1', now() + interval '3 days', '${sujet}', 's.pdf')`);
  await as(AWA);
  const copie = `copies/${d}/${AWA}/${file(2)}`;
  await put(copie);
  await one(`select devoir_submit('${d}', '${copie}')`);
  await as(PROF);
  await one(`select devoir_grade('${d}', '${AWA}', '${copie}', 15, 'bien')`);
  await one(`select devoir_return('${d}', null)`);
  return { ...t, d, classId, sujet, copie };
}

const CALLS = [
  `select admin_overview()`, `select admin_decide_teacher('${PIRATE}', true)`, `select admin_revoke_teacher('${PROF}')`,
  `select admin_document('${id(9)}', true)`, `select admin_close_report('${id(9)}')`,
];

test("administration : réservée au compte administrateur, même pour un enseignant validé", async () => {
  const { as, anon, one, fails } = await school();
  await as(PIRATE);
  await one(`select choose_role('teacher')`);
  for (const u of [PIRATE, PROF, AWA]) {
    await as(u);
    for (const q of CALLS) await fails(q, /not_admin/);
    for (const q of [`select * from app_admins`, `insert into app_admins values ('${u}')`, `select set_admin('5@test.sn')`,
      `insert into teacher_approvals (user_id) values ('${u}')`, `select _require_admin()`, `select * from teacher_rejections`]) {
      await fails(q, /permission denied/);
    }
    const me = await one("select my_account()");
    assert.deepEqual([me.admin, me.requests], [false, 0]);
  }
  await anon();
  for (const q of [...CALLS, `select is_admin()`, `select my_account()`]) await fails(q, /permission denied/);
});

test("demande : une notification à l'administrateur, validation ou refus, nouvelle demande", async () => {
  const { as, root, one } = await setup();
  const notices = async () => {
    await root();
    return one(`select count(*)::int from push_outbox where url = 'page=admin'`);
  };
  await as(PROF);
  await one(`select choose_role('teacher')`);
  assert.equal(await notices(), 1);
  await as(LAT);
  let view = await one("select admin_overview()");
  assert.deepEqual(view.requests.map((r: any) => [r.name, r.email]), [["Mme Sow", "2@test.sn"]]);
  assert.equal((await one("select my_account()")).requests, 1);
  await one(`select admin_decide_teacher('${PROF}', false)`);
  view = await one("select admin_overview()");
  assert.equal(view.requests.length, 0);
  await as(PROF);
  assert.equal((await one("select my_account()")).teacher, "rejected");
  // Nouvelle demande : elle réapparaît, mais pas de seconde notification dans l'heure.
  await one(`select ask_teacher()`);
  assert.equal((await one("select my_account()")).teacher, "pending");
  assert.equal(await notices(), 1);
  await as(LAT);
  await one(`select admin_decide_teacher('${PROF}', true)`);
  view = await one("select admin_overview()");
  assert.deepEqual([view.requests.length, view.teachers[0].email], [0, "2@test.sn"]);
  await one(`select admin_revoke_teacher('${PROF}')`);
  await as(PROF);
  assert.equal((await one("select my_account()")).teacher, "rejected");
});

test("devoir supprimé : archivé, rien n'est effacé, puis restauré", async () => {
  const { as, root, one, fails, put, sees, d, sujet, copie } = await school();
  await as(PROF);
  assert.deepEqual(await one(`select devoir_files('${d}')`), []);
  await one(`select devoir_delete('${d}')`);
  // Aucun droit d'effacement sur les fichiers, même pour l'enseignant.
  assert.equal((await sees(copie)), true);
  const gone = await (async () => (await one(`select devoirs_list()`)).teaching[0])();
  assert.deepEqual([gone.removed, gone.archived, gone.submitted], [true, true, 1]);
  await fails(`select devoir_update('${d}', 't', '', now() + interval '1 day')`, /devoir_archived/);
  await as(AWA);
  const kept = (await one(`select devoirs_list()`)).learning[0];
  assert.deepEqual([kept.removed, kept.copy.mark, kept.copy.comment], [true, 15, "bien"]);
  assert.equal(await sees(sujet), true);
  await assert.rejects(put(`copies/${d}/${AWA}/${file(3)}`), /row-level security/);
  await as(MODOU); // n'avait rien remis : le devoir retiré disparaît
  assert.equal((await one(`select devoirs_list()`)).learning.length, 0);
  await as(PROF);
  await one(`select devoir_restore('${d}')`);
  await as(MODOU);
  assert.equal((await one(`select devoirs_list()`)).learning[0].archived, false);
  await root();
  assert.equal(await one(`select count(*)::int from devoir_copies`), 1);
});

test("aucun fichier de devoir ne peut être effacé depuis l'application", async () => {
  const { db, as, copie, sujet } = await school();
  await as(PROF);
  for (const name of [copie, sujet]) assert.equal((await db.query(`delete from storage.objects where name = '${name}' returning 1`)).rows.length, 0);
});

test("compte de l'enseignant supprimé : classes archivées, élèves gardent copies et notes", async () => {
  const { as, root, one, sees, sujet, copie } = await school();
  await root();
  await one(`delete from auth.users where id = '${PROF}'`);
  assert.equal(await one(`select count(*)::int from school_classes where archived_at is not null and teacher_id is null`), 1);
  await as(AWA);
  const list = await one(`select devoirs_list()`);
  assert.deepEqual([list.learning.length, list.learning[0].archived, list.learning[0].copy.mark], [1, true, 15]);
  assert.equal(await sees(copie), true);
  assert.equal(await sees(sujet), true);
  await as(LAT);
  const view = await one("select admin_overview()");
  assert.deepEqual([view.classes[0].archived, view.classes[0].devoirs, view.teachers.length], [true, 1, 0]);
});

test("élève retiré de la classe ou compte supprimé : la copie et la note restent", async () => {
  const { as, root, one, classId, d } = await school();
  await as(PROF);
  await one(`select teacher_remove_member('${classId}', '${AWA}')`);
  await as(AWA);
  const list = await one(`select devoirs_list()`);
  assert.deepEqual([list.learning[0].archived, list.learning[0].copy.mark], [true, 15]);
  await root();
  await one(`delete from auth.users where id = '${AWA}'`);
  await as(PROF);
  const copies = await one(`select devoir_copies_of('${d}')`);
  assert.deepEqual(copies.filter((c: any) => c.mark !== null).map((c: any) => [c.name, c.mark]), [["Awa", 15]]);
});

test("classes archivées de l'enseignant et signalements", async () => {
  const { as, root, one, put, sees } = await school();
  await as(PROF);
  await one(`select teacher_delete_class('CLS-A')`);
  assert.deepEqual(await one(`select teacher_archived_classes()`), [{ sync_id: "CLS-A", name: "3e A" }]);
  await one(`select teacher_restore_class('CLS-A')`);
  await root();
  const path = file(7);
  await put(path, "library");
  const doc = await one(`insert into library_submissions (user_id, titre, niveau, matiere, genre, source, licence, file_path, size_bytes, status)
    values ('${PIRATE}', 'Sujet douteux', 'bfem', 'maths', 'sujet', 'web', 'oeuvre-auteur', '${path}', 10, 'review') returning id`);
  await one(`insert into reports (reporter_id, reported_id, reason) values ('${AWA}', '${PIRATE}', 'insultes')`);
  await as(AWA);
  assert.equal(await sees(path), false);
  await as(LAT);
  assert.equal(await sees(path), true);
  const view = await one("select admin_overview()");
  assert.deepEqual([view.documents[0].title, view.accounts[0].reported, view.accounts[0].reason], ["Sujet douteux", "Pirate", "insultes"]);
  await one(`select admin_document('${doc}', false)`);
  await one(`select admin_close_report('${view.accounts[0].id}')`);
  const after = await one("select admin_overview()");
  assert.deepEqual([after.documents.length, after.accounts.length], [0, 0]);
});

test("aide à la correction : serveur seulement, pour l'enseignant du devoir, avec quota", async () => {
  const { db, as, root, one, fails, d } = await school();
  const q = (u: string) => `select devoir_assist_context('${u}', '${d}', '${AWA}')`;
  for (const u of [PROF, AWA, LAT]) {
    await as(u);
    await fails(q(PROF), /permission denied/);
  }
  await root();
  await db.exec(`do $$ begin if to_regclass('public.profiles') is null then create table public.profiles (id uuid primary key, plan text, premium_until timestamptz); end if; end $$;`);
  await db.exec(sql("senia.sql"));
  assert.deepEqual(await one(q(PROF)), { title: "Thalès", instructions: "ex 1", max: 20, used: 1, limit: 20 });
  for (const u of [AWA, LAT, PIRATE]) await fails(q(u), /not_allowed/);
  await fails(`select devoir_assist_context('${PROF}', '${d}', '${MODOU}')`, /copy_not_found/);
  assert.equal(await one(`select used from consume_senia_message('${PROF}')`), 2, "même compteur que SeNia");
  await db.exec(`update senia_usage set count = 20`);
  await fails(q(PROF), /assist_quota 20/);
  await one(`select devoir_assist_refund('${PROF}')`);
  assert.ok(await one(q(PROF)));
});

test("library.sql rejoué ou installé après admin.sql : l'administration répond", async () => {
  const { db, as, one, root } = await setup();
  await root();
  await db.exec("drop table library_reports, library_submissions cascade");
  await db.exec(sql("admin.sql"));
  await db.exec(sql("library.sql"));
  await as(LAT);
  assert.deepEqual((await one("select admin_overview()")).documents, []);
  // Base déjà touchée par le défaut : la table existe sans la colonne, rejouer library.sql la répare.
  await root();
  await db.exec("alter table library_reports drop column handled_at");
  await db.exec(sql("library.sql"));
  await as(LAT);
  assert.deepEqual((await one("select admin_overview()")).documents, []);
});

test("admin.sql s'installe et répond sans la bibliothèque (cas de la production)", async () => {
  const bare = new PGlite();
  await bare.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text, owner_id text, created_at timestamptz not null default now(), unique (bucket_id, name));
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    create schema net;
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql as $$ select 1::bigint $$;
    create schema cron;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(n text, s text, c text) returns bigint language sql as
      $$ insert into cron.job values (n, s, c) on conflict (jobname) do nothing returning 1::bigint $$;`);
  for (const f of ["friends.sql", "collab.sql", "push.sql", "notify.sql", "roles.sql", "devoirs.sql", "admin.sql", "admin.sql"]) {
    await bare.exec(readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/create extension[^;]*;/g, ""));
  }
  const id = "00000000-0000-4000-8000-00000000000a";
  await bare.query("insert into auth.users values ($1, 'a@test.sn', '{}')", [id]);
  await bare.query("select set_admin('a@test.sn')");
  await bare.query("select set_config('test.uid', $1, false)", [id]);
  const { rows } = await bare.query<{ v: { documents: unknown[] } }>("select admin_overview() v");
  assert.deepEqual(rows[0].v.documents, []);
});
