// Devoirs : les vrais fichiers SQL dans un Postgres embarqué, avec les politiques de stockage appliquées.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [PROF, AWA, MODOU, PROF2, INTRUS] = [id(1), id(2), id(3), id(4), id(5)];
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
    create table storage.objects (bucket_id text, name text, unique (bucket_id, name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    create schema net;
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql as $$ select 1::bigint $$;
    create schema cron;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(n text, s text, c text) returns bigint language sql as
      $$ insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = s, command = c returning 1::bigint $$;`);
  for (const f of ["friends.sql", "collab.sql", "push.sql", "notify.sql", "roles.sql", "devoirs.sql", "devoirs.sql"]) await db.exec(sql(f));
  for (const [u, name] of [[PROF, "Mme Sow"], [AWA, "Awa"], [MODOU, "Modou"], [PROF2, "M. Ba"], [INTRUS, "Intrus"]]) {
    await db.exec(`insert into auth.users values ('${u}', '${u.slice(-1)}@test.sn', '{"full_name":"${name}"}')`);
  }
  const as = (u: string) => db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);
  const root = () => db.exec("reset role; set test.uid = ''");
  const one = async (q: string, p: unknown[] = []) => Object.values((await db.query<Record<string, any>>(q, p)).rows[0] ?? {})[0] as any;
  const fails = (q: string, re: RegExp) => assert.rejects(db.query(q), re, q);
  const put = (name: string) => db.query(`insert into storage.objects values ('devoirs', '${name}')`);
  const sees = async (name: string) => (await db.query(`select 1 from storage.objects where bucket_id = 'devoirs' and name = '${name}'`)).rows.length === 1;
  const removes = async (name: string) => (await db.query(`delete from storage.objects where name = '${name}' returning 1`)).rows.length === 1;

  const teacher = async (u: string, sync: string) => {
    await as(u);
    await one(`select choose_role('teacher')`);
    await root();
    await db.query(`select approve_teacher('${u.slice(-1)}@test.sn')`);
    await as(u);
    return one(`select teacher_save_class('${sync}', 'Classe ${sync}', '3e', null)`);
  };
  const a = await teacher(PROF, "CLS-A");
  const b = await teacher(PROF2, "CLS-B");
  for (const [u, code] of [[AWA, a.join_code], [MODOU, a.join_code], [INTRUS, b.join_code]]) {
    await as(u);
    await one(`select choose_role('student')`);
    await one(`select join_class('${code}')`);
  }
  for (const u of [PROF, PROF2]) {
    await as(u);
    for (const k of await one(`select teacher_classes()`)) for (const r of k.requests) await one(`select teacher_decide_join('${k.id}', '${r.user_id}', true)`);
  }
  await as(PROF);
  const classA = (await one("select teacher_classes()"))[0].id;

  const assign = async (over: { due?: string; path?: string } = {}) => {
    await as(PROF);
    const path = over.path ?? `sujets/${PROF}/${file(1)}`;
    if (!(await sees(path))) await put(path);
    return one(`select devoir_create('${classA}', 'Thalès', 'Exercices 1 à 3', now() + interval '${over.due ?? "3 days"}', '${path}', 'sujet.pdf')`) as Promise<string>;
  };
  const copyPath = (d: string, u: string, n = 2) => `copies/${d}/${u}/${file(n)}`;
  const submit = async (d: string, u: string, n = 2) => {
    await as(u);
    await put(copyPath(d, u, n));
    return one(`select devoir_submit('${d}', '${copyPath(d, u, n)}')`);
  };
  const pastDue = async (d: string) => { await root(); await db.exec(`update devoirs set due_at = now() - interval '1 minute' where id = '${d}';
    update devoir_copies set submitted_at = now() - interval '1 hour' where devoir_id = '${d}'`); };
  return { db, as, root, one, fails, put, sees, removes, classA, assign, submit, copyPath, pastDue };
}

test("seul un enseignant validé crée un devoir, dans SA classe", async () => {
  const { as, one, fails, put, classA, assign } = await setup();
  await as(AWA);
  await fails(`select devoir_create('${classA}', 'x', '', now() + interval '1 day')`, /not_a_teacher/);
  await assert.rejects(put(`sujets/${AWA}/${file(9)}`), /row-level security/);
  await as(PROF2);
  await fails(`select devoir_create('${classA}', 'x', '', now() + interval '1 day')`, /class_not_found/);
  await as(PROF);
  await fails(`select devoir_create('${classA}', ' ', '', now() + interval '1 day')`, /title_missing/);
  await fails(`select devoir_create('${classA}', 'x', '', now() - interval '1 minute')`, /due_in_past/);
  await fails(`select devoir_create('${classA}', 'x', '', now() + interval '1 day', 'sujets/${PROF2}/${file(1)}')`, /bad_path/);
  const d = await assign();
  const list = await one("select devoirs_list()");
  assert.deepEqual([list.teaching.length, list.teaching[0].members, list.teaching[0].submitted, list.teaching[0].id], [1, 2, 0, d]);
  assert.equal(list.learning.length, 0);
});

test("les tables sont fermées à l'application", async () => {
  const { as, fails } = await setup();
  for (const u of [AWA, PROF]) {
    await as(u);
    for (const q of [`select * from devoirs`, `select * from devoir_copies`, `update devoir_copies set mark = 20`,
      `delete from devoirs`, `select _devoir_tick()`, `select _devoir_notify('${AWA}', 'a', 'b', 'c')`]) {
      await fails(q, /permission denied/);
    }
  }
});

test("la classe voit le devoir et le sujet ; les autres ne voient rien", async () => {
  const { as, one, sees, assign } = await setup();
  const d = await assign();
  const sujet = `sujets/${PROF}/${file(1)}`;
  for (const u of [AWA, MODOU]) {
    await as(u);
    const list = await one("select devoirs_list()");
    assert.deepEqual([list.learning[0].id, list.learning[0].copy, list.teaching.length], [d, null, 0]);
    assert.ok(await sees(sujet));
  }
  for (const u of [INTRUS, PROF2]) {
    await as(u);
    const list = await one("select devoirs_list()");
    assert.equal(list.learning.length + list.teaching.length, 0);
    assert.equal(await sees(sujet), false);
  }
});

test("remise : horodatée par le serveur, une copie par élève, privée", async () => {
  const { as, one, fails, put, sees, removes, assign, submit, copyPath } = await setup();
  const d = await assign();
  assert.equal((await submit(d, AWA)).late, false);
  assert.ok(await sees(copyPath(d, AWA)));
  assert.equal(await removes(copyPath(d, AWA)), false, "un élève n'efface pas sa copie");

  await as(MODOU);
  assert.equal(await sees(copyPath(d, AWA)), false, "un élève ne voit pas la copie d'un autre");
  await assert.rejects(put(copyPath(d, AWA, 7)), /row-level security/);
  await fails(`select devoir_submit('${d}', '${copyPath(d, AWA)}')`, /bad_path/);
  await fails(`select devoir_copies_of('${d}')`, /not_allowed/);
  await fails(`select devoir_grade('${d}', '${MODOU}', 'x', 20, '')`, /not_allowed/);
  await fails(`select devoir_return('${d}')`, /not_allowed/);
  await fails(`select devoir_delete('${d}')`, /not_allowed/);
  await fails(`select devoir_files('${d}')`, /not_allowed/);
  await fails(`select devoir_update('${d}', 'x', '', now() + interval '9 days')`, /not_allowed/);

  for (const u of [INTRUS, PROF2]) {
    await as(u);
    assert.equal(await sees(copyPath(d, AWA)), false);
    await assert.rejects(put(copyPath(d, u, 7)), /row-level security/);
    await fails(`select devoir_copies_of('${d}')`, /not_allowed/);
  }
  // Remplacer avant la date limite : la dernière remise compte.
  await submit(d, AWA, 3);
  await as(PROF);
  const copies = await one(`select devoir_copies_of('${d}')`);
  assert.deepEqual(copies.map((c: any) => [c.name, c.file_path]), [["Awa", copyPath(d, AWA, 3)], ["Modou", null]]);
});

test("retard : la remise passe mais est signalée ; une copie déjà remise ne se remplace plus", async () => {
  const { as, one, fails, put, assign, submit, copyPath, pastDue } = await setup();
  const d = await assign();
  await submit(d, AWA);
  await pastDue(d);
  assert.equal((await submit(d, MODOU)).late, true);
  await as(AWA);
  await put(copyPath(d, AWA, 8));
  await fails(`select devoir_submit('${d}', '${copyPath(d, AWA, 8)}')`, /too_late_to_replace/);
  await as(PROF);
  const list = await one("select devoirs_list()");
  assert.deepEqual([list.teaching[0].submitted, list.teaching[0].late], [2, 1]);
  // Une date repoussée retire la mention de retard.
  await one(`select devoir_update('${d}', 'Thalès', '', now() + interval '2 days')`);
  assert.equal((await one("select devoirs_list()")).teaching[0].late, 0);
});

test("correction : rien n'est visible avant le renvoi, puis chacun reçoit la sienne", async () => {
  const { db, as, one, fails, put, sees, assign, submit, copyPath } = await setup();
  const d = await assign();
  await submit(d, AWA);
  await submit(d, MODOU);
  const corrige = (u: string) => `corriges/${d}/${u}/${file(4)}`;
  await as(AWA);
  await assert.rejects(put(corrige(AWA)), /row-level security/);

  await as(PROF);
  assert.ok(await sees(copyPath(d, AWA)));
  await put(corrige(AWA));
  await fails(`select devoir_grade('${d}', '${AWA}', 'autre', 15, '')`, /copy_changed/);
  await fails(`select devoir_grade('${d}', '${AWA}', '${copyPath(d, AWA)}', 21, '')`, /bad_mark/);
  await fails(`select devoir_grade('${d}', '${AWA}', '${copyPath(d, AWA)}', 15, '', '${corrige(MODOU)}')`, /bad_path/);
  await one(`select devoir_grade('${d}', '${AWA}', '${copyPath(d, AWA)}', 15.5, 'Bien', '${corrige(AWA)}')`);

  await as(AWA);
  let mine = (await one("select devoirs_list()")).learning[0].copy;
  assert.deepEqual([mine.mark, mine.comment, mine.corrected_path, mine.locked], [null, null, null, true]);
  assert.equal(await sees(corrige(AWA)), false, "pas avant le renvoi");
  await put(copyPath(d, AWA, 8));
  await fails(`select devoir_submit('${d}', '${copyPath(d, AWA, 8)}')`, /copy_locked/);

  await as(PROF);
  assert.equal(await one(`select devoir_return('${d}')`), 1, "seule la copie notée part");
  assert.equal(await one(`select devoir_return('${d}')`), 0);
  await as(AWA);
  mine = (await one("select devoirs_list()")).learning[0].copy;
  assert.deepEqual([mine.mark, mine.comment, mine.corrected_path], [15.5, "Bien", corrige(AWA)]);
  assert.ok(await sees(corrige(AWA)));
  await as(MODOU);
  mine = (await one("select devoirs_list()")).learning[0].copy;
  assert.equal(mine.returned_at, null);
  assert.equal(await sees(corrige(AWA)), false);
  void db;
});

test("un enseignant dont la validation est retirée perd tout accès", async () => {
  const { db, as, root, one, fails, sees, assign, submit, copyPath } = await setup();
  const d = await assign();
  await submit(d, AWA);
  await root();
  await db.query(`select revoke_teacher('1@test.sn')`);
  await as(PROF);
  assert.equal(await sees(copyPath(d, AWA)), false);
  await fails(`select devoir_copies_of('${d}')`, /not_allowed/);
  assert.equal((await one("select devoirs_list()")).teaching.length, 0);
});

test("notifications : classe à la création, enseignant à la remise, élève au renvoi, rappel la veille", async () => {
  const { db, as, root, one, assign, submit, copyPath } = await setup();
  for (const u of [PROF, AWA, MODOU]) {
    await as(u);
    await one(`select save_push_subscription('https://fcm.googleapis.com/fcm/send/${u.slice(-1)}', '${"B".repeat(87)}', '${"a".repeat(22)}')`);
  }
  const outbox = async () => {
    await root();
    const rows = (await db.query<any>(`select user_id, title, url from push_outbox order by title, user_id`)).rows;
    await db.exec("delete from push_outbox");
    return rows.map((r) => [r.user_id, r.title, r.url]);
  };
  const d = await assign({ due: "20 hours" });
  assert.deepEqual(await outbox(), [[AWA, "Nouveau devoir · Classe CLS-A", `view=devoirs&devoir=${d}`], [MODOU, "Nouveau devoir · Classe CLS-A", `view=devoirs&devoir=${d}`]]);
  await submit(d, AWA);
  assert.deepEqual(await outbox(), [[PROF, "Copie remise", "view=devoirs"]]);
  await root();
  await db.exec(`update devoirs set created_at = now() - interval '2 hours'`);
  await db.exec("select _devoir_tick(); select _devoir_tick()");
  assert.deepEqual(await outbox(), [[MODOU, "Devoir à rendre bientôt", `view=devoirs&devoir=${d}`]], "une fois, à qui n'a rien remis");
  await as(PROF);
  await one(`select devoir_grade('${d}', '${AWA}', '${copyPath(d, AWA)}', 12, '')`);
  await one(`select devoir_return('${d}', '${AWA}')`);
  assert.deepEqual(await outbox(), [[AWA, "Copie corrigée", `view=devoirs&devoir=${d}`]]);
});

test("supprimer un devoir l’archive : fichiers, copies et notes restent", async () => {
  const { as, root, one, removes, assign, submit, copyPath, db } = await setup();
  const d = await assign();
  await submit(d, AWA);
  await as(PROF);
  assert.deepEqual(await one(`select devoir_files('${d}')`), []);
  for (const f of [copyPath(d, AWA), `sujets/${PROF}/${file(1)}`]) assert.equal(await removes(f), false, f);
  await one(`select devoir_delete('${d}')`);
  await root();
  assert.equal((await db.query("select 1 from devoir_copies")).rows.length, 1);
});

test("supprimer une classe l’archive : rien n’est effacé, et elle se restaure", async () => {
  const t = await setup();
  const d = await t.assign();
  await t.submit(d, AWA);
  await t.as(PROF);
  await t.db.query(`select devoir_grade('${d}', '${AWA}', '${t.copyPath(d, AWA)}', 14, 'Bien')`);
  await t.db.query(`select devoir_return('${d}', '${AWA}')`);
  const code = (await t.one("select teacher_classes()"))[0].join_code;

  await t.db.query(`select teacher_delete_class('CLS-A')`);
  await t.db.query(`select teacher_delete_class('CLS-A')`);
  assert.deepEqual(await t.one("select teacher_classes()"), []);
  const archived = (await t.one("select devoirs_list()")).teaching;
  assert.equal(archived.length, 1);
  assert.equal(archived[0].archived, true);
  assert.equal((await t.one(`select devoir_copies_of('${d}')`)).find((c: any) => c.student_id === AWA).mark, 14);
  await t.fails(`select teacher_save_class('CLS-A', 'Autre', '3e', null)`, /class_archived/);
  await t.fails(`select devoir_create('${t.classA}', 'Nouveau', '', now() + interval '1 day')`, /class_not_found/);
  await t.fails(`select devoir_update('${d}', 'Thalès', '', now() + interval '9 days')`, /class_archived/);

  await t.as(AWA);
  const mine = (await t.one("select devoirs_list()")).learning[0];
  assert.equal(mine.archived, true);
  assert.equal(mine.copy.mark, 14);
  assert.ok(await t.sees(t.copyPath(d, AWA)));
  assert.equal((await t.one("select my_account()")).class, null);
  await t.fails(`select join_class('${code}')`, /class_not_found/);
  await t.as(MODOU);
  await assert.rejects(t.put(t.copyPath(d, MODOU)), /row-level security/);
  await t.fails(`select devoir_submit('${d}', '${t.copyPath(d, MODOU)}')`, /class_archived/);

  // Même une suppression écrite à la main est refusée.
  await t.root();
  await t.fails(`delete from school_classes where id = '${t.classA}'`, /foreign key/);

  await t.as(PROF);
  await t.db.query(`select teacher_restore_class('CLS-A')`);
  assert.equal((await t.one("select teacher_classes()"))[0].members.length, 2);
  assert.equal((await t.one("select teacher_classes()"))[0].join_code, code);
  await t.submit(d, MODOU);
});

test("restaurer la classe d’un autre enseignant ne fait rien ; élève refusé", async () => {
  const t = await setup();
  await t.as(PROF);
  await t.db.query(`select teacher_delete_class('CLS-A')`);
  await t.as(PROF2);
  await t.db.query(`select teacher_restore_class('CLS-A')`);
  await t.as(PROF);
  assert.deepEqual(await t.one("select teacher_classes()"), []);
  await t.as(AWA);
  await t.fails(`select teacher_restore_class('CLS-A')`, /not_a_teacher/);
});

test("demande en attente ou refusée : aucun devoir, aucun sujet, aucune remise", async () => {
  const t = await setup();
  const { as, one, fails } = t;
  const d = await t.assign();
  await as(PROF);
  const code = (await one("select teacher_classes()"))[0].join_code;
  const sujet = `sujets/${PROF}/${file(1)}`;
  await as(INTRUS);
  await one(`select join_class('${code}')`);
  for (const decision of [null, false]) {
    if (decision === false) {
      await as(PROF);
      await one(`select teacher_decide_join('${t.classA}', '${INTRUS}', false)`);
      await as(INTRUS);
    }
    assert.deepEqual((await one("select devoirs_list()")).learning, []);
    assert.equal(await t.sees(sujet), false);
    await assert.rejects(t.put(t.copyPath(d, INTRUS)), /row-level security/);
    await fails(`select devoir_submit('${d}', '${t.copyPath(d, INTRUS)}')`, /not_allowed/);
  }
});

test("destinataires : un ou plusieurs élèves choisis ; les autres ne voient rien et ne sont pas prévenus", async () => {
  const { db, as, root, one, fails, put, sees, classA, copyPath } = await setup();
  const give = async (students: string | null, title = "Rattrapage") => {
    await as(PROF);
    const path = `sujets/${PROF}/${file(7)}`;
    if (!(await sees(path))) await put(path);
    return one(`select devoir_create(p_class => '${classA}', p_title => '${title}', p_instructions => '', p_due => now() + interval '2 days',
      p_path => '${path}', p_students => ${students === null ? "null" : `array[${students}]::uuid[]`})`) as Promise<string>;
  };
  await root();
  for (const u of [AWA, MODOU]) await db.exec(`insert into push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://fcm.googleapis.com/${u}', '${u}', '${"A".repeat(87)}', '${"A".repeat(22)}') on conflict do nothing`);
  const d = await give(`'${AWA}', '${AWA}'`);
  await root();
  assert.deepEqual((await db.query<any>("select user_id from push_outbox where tag = $1", [`devoir:${d}`])).rows.map((r) => r.user_id), [AWA]);
  assert.deepEqual((await db.query<any>("select user_id from devoir_targets")).rows, [{ user_id: AWA }]);

  await as(PROF);
  const [mine] = (await one("select devoirs_list()")).teaching;
  assert.equal(mine.members, 1);
  assert.deepEqual(mine.targets, ["Awa"]);
  assert.deepEqual((await one(`select devoir_copies_of('${d}')`)).map((c: any) => c.name), ["Awa"]);

  await as(MODOU);
  assert.deepEqual((await one("select devoirs_list()")).learning, []);
  assert.equal(await sees(`sujets/${PROF}/${file(7)}`), false);
  await assert.rejects(put(copyPath(d, MODOU)), /row-level security/);
  await fails(`select devoir_submit('${d}', '${copyPath(d, MODOU)}')`, /not_allowed/);

  await as(AWA);
  const [got] = (await one("select devoirs_list()")).learning;
  assert.equal(got.id, d);
  assert.equal("targets" in got, false); // les noms des autres ne sont pas donnés
  assert.equal(await sees(`sujets/${PROF}/${file(7)}`), true);
  await put(copyPath(d, AWA));
  await one(`select devoir_submit('${d}', '${copyPath(d, AWA)}')`);

  // Plusieurs, puis toute la classe.
  const two = await give(`'${AWA}', '${MODOU}'`, "Groupe");
  const all = await give(null, "Tous");
  await as(MODOU);
  assert.deepEqual((await one("select devoirs_list()")).learning.map((x: any) => x.id).sort(), [two, all].sort());
  await as(PROF);
  const teaching = (await one("select devoirs_list()")).teaching;
  assert.equal(teaching.find((x: any) => x.id === two).members, 2);
  assert.equal(teaching.find((x: any) => x.id === all).targets, null);

  // Refus : liste vide, élève d'une autre classe, soi-même. Jamais « toute la classe » à la place.
  await assert.rejects(give(""), /bad_students/);
  await assert.rejects(give(`'${INTRUS}'`), /bad_students/);
  await assert.rejects(give(`'${AWA}', '${INTRUS}'`), /bad_students/);
  await assert.rejects(give(`'${PROF}'`), /bad_students/);
});

test("destinataires : le seul élève choisi supprime son compte, le devoir ne s'ouvre pas à la classe ; rappel ciblé", async () => {
  const { db, as, root, one, classA } = await setup();
  await as(PROF);
  const d = await one(`select devoir_create(p_class => '${classA}', p_title => 'Seul', p_instructions => '', p_due => now() + interval '5 hours', p_students => array['${AWA}']::uuid[])`);
  await root();
  for (const u of [AWA, MODOU]) await db.exec(`insert into push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://fcm.googleapis.com/${u}', '${u}', '${"A".repeat(87)}', '${"A".repeat(22)}') on conflict do nothing`);
  await db.exec("delete from push_outbox; update devoirs set created_at = now() - interval '2 hours'; select _devoir_tick()");
  assert.deepEqual((await db.query<any>("select user_id from push_outbox")).rows.map((r) => r.user_id), [AWA]);
  await db.exec(`delete from auth.users where id = '${AWA}'`);
  await as(MODOU);
  assert.deepEqual((await one("select devoirs_list()")).learning, []);
  await as(PROF);
  assert.equal((await one("select devoirs_list()")).teaching.find((x: any) => x.id === d).members, 0);
});

test("application d'avant (sans destinataires) : l'appel à sept paramètres marche toujours", async () => {
  const { one, as, classA } = await setup();
  await as(PROF);
  assert.ok(await one(`select devoir_create(p_class => '${classA}', p_title => 'Ancien', p_instructions => '', p_due => now() + interval '2 days', p_path => null, p_file_name => null, p_max => 20)`));
});
