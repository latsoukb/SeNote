// Classes JokkoNote : code unique donné par le serveur, anciennes classes intactes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [PROF, COLLEGUE, ELEVE] = [id(1), id(2), id(3)];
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
    create table storage.objects (bucket_id text, name text, owner_id text, unique (bucket_id, name));
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    create schema net;
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql as $$ select 1::bigint $$;
    create schema cron;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(n text, s text, c text) returns bigint language sql as
      $$ insert into cron.job values (n, s, c) on conflict (jobname) do nothing returning 1::bigint $$;`);
  for (const f of ["friends.sql", "collab.sql", "push.sql", "notify.sql", "roles.sql", "messages.sql"]) await db.exec(sql(f));
  for (const u of [PROF, COLLEGUE, ELEVE]) await db.exec(`insert into auth.users values ('${u}', '${u.slice(-1)}@test.sn', null)`);
  const as = (u: string) => db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);
  const root = () => db.exec("reset role; set test.uid = ''");
  const one = async (q: string) => Object.values((await db.query<any>(q)).rows[0] ?? {})[0] as any;
  const fails = (q: string, re: RegExp) => assert.rejects(db.query(q), re, q);
  for (const u of [PROF, COLLEGUE]) {
    await as(u);
    await one(`select choose_role('teacher')`);
    await root();
    await db.query(`select approve_teacher('${u.slice(-1)}@test.sn')`);
  }
  // Une classe d'avant, créée avec un code tapé par le professeur.
  await as(PROF);
  await one(`select jokko_class_create('ANCIENNE-3E', 'Ancienne 3e')`);
  const old = await one(`select teacher_save_class('ANCIENNE-3E', 'Ancienne 3e', '3e', null)`);
  await db.exec("reset role");
  await db.exec(sql("classes.sql"));
  await db.exec(sql("classes.sql"));
  const create = (school = "Lycée Lamine Guèye", subject = "Mathématiques", klass = "3e A") =>
    one(`select jokko_class_new('${school}', '${subject}', '${klass}', '3e', null)`);
  return { db, as, root, one, fails, old, create };
}

test("code lisible donné par le serveur, le même pour les élèves (avec ou sans tirets) et la messagerie", async () => {
  const { as, one, create } = await setup();
  await as(PROF);
  const c = await create();
  assert.match(c.code, /^MATH-3EA-[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(c.name, "Mathématiques 3e A");
  assert.equal((await one(`select jokko_class('${c.code}')`)).name, "Mathématiques 3e A");
  await as(ELEVE);
  await one(`select choose_role('student')`);
  const me = await one(`select join_class('${c.code.toLowerCase().replace(/-/g, " ")}')`);
  assert.deepEqual(me.join_requests, [{ name: "Mathématiques 3e A", status: "pending" }]);
  await as(PROF);
  for (const k of await one(`select teacher_classes()`)) for (const r of k.requests) await one(`select teacher_decide_join('${k.id}', '${r.user_id}', true)`);
  await as(ELEVE);
  assert.deepEqual((await one(`select my_account()`)).classes, ["Mathématiques 3e A"]);
  await as(PROF);
  const d = await one(`select teacher_class_details()`);
  assert.deepEqual(d, [{ sync_id: c.code, school: "Lycée Lamine Guèye", subject: "Mathématiques", class_label: "3e A" }]);
});

test("collision : nouveau tirage ; jamais deux fois le même code entre professeurs et écoles", async () => {
  const { db, as, root, one, create } = await setup();
  await root();
  await db.exec(`create sequence tirage`);
  await db.exec(`create or replace function public._random_suffix() returns text language sql volatile as
    $$ select case when nextval('public.tirage') <= 2 then 'AAAAAA' else 'BBBBBB' end $$;
    grant usage on sequence tirage to authenticated;`);
  await as(PROF);
  assert.equal((await create()).code, "MATH-3EA-AAAAAA");
  await as(COLLEGUE);
  assert.equal((await create("CEM de Thiès")).code, "MATH-3EA-BBBBBB");
  await root();
  assert.equal(await one(`select count(distinct join_code)::int = count(*)::int from school_classes`), true);
});

test("cent classes identiques : cent codes différents", async () => {
  const { as, one, create, root } = await setup();
  const codes = new Set<string>();
  for (const u of [PROF, COLLEGUE]) {
    await as(u);
    for (let i = 0; i < 39; i++) codes.add((await create()).code);
  }
  assert.equal(codes.size, 78);
  await root();
  assert.equal(await one(`select count(*)::int from school_classes`), 79);
});

test("anciennes classes intactes ; champs obligatoires ; réservé aux enseignants validés", async () => {
  const { as, root, one, fails, old, create } = await setup();
  await as(PROF);
  const [kept] = await one(`select teacher_classes()`);
  assert.equal(kept.sync_id, "ANCIENNE-3E");
  assert.equal(kept.join_code, old.join_code);
  await fails(`select jokko_class_new('', 'Maths', '3e')`, /invalid/);
  await fails(`select jokko_class_new('CEM', 'M', '3e')`, /invalid/);
  await fails(`select jokko_class_new('CEM', 'Maths', '  ')`, /invalid/);
  await as(ELEVE);
  await fails(`select jokko_class_new('CEM', 'Maths', '3e A')`, /not_teacher/);
  await fails(`select _class_code_taken('X')`, /permission denied/);
  await root();
  await as(PROF);
  for (let i = 0; i < 39; i++) await create();
  await fails(`select jokko_class_new('CEM', 'Maths', '3e A')`, /rate_limited/);
});
