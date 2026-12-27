// Audit de sécurité : on se met à la place d'un attaquant authentifié (ou anonyme) et on tente
// chaque escalade (admin, enseignant, premium, quota, note) et chaque accès aux données d'autrui,
// sur le VRAI schéma de production, avec la RLS active (rôle `authenticated`, non-superuser).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const [PROF, ELEVE, ELEVE2, OUTSIDER, ADMIN] = [id(1), id(2), id(3), id(4), id(5)];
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
    grant usage on schema storage to anon, authenticated, service_role;
    grant select, insert, update, delete on storage.objects to authenticated;
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    create schema net;
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql as $$ select 1::bigint $$;
    create schema cron;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(n text, s text, c text) returns bigint language sql as
      $$ insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = s, command = c returning 1::bigint $$;
    create publication supabase_realtime;`);
  for (const f of ["profiles.sql", "senia.sql", "payments.sql", "friends.sql", "collab.sql", "push.sql",
    "notify.sql", "roles.sql", "notebooks.sql", "messages.sql", "classes.sql", "devoirs.sql", "admin.sql",
    "chat.sql", "library.sql", "direct.sql", "direct.sql"]) await db.exec(sql(f));

  for (const [u, name] of [[PROF, "Mme Sow"], [ELEVE, "Awa"], [ELEVE2, "Bintou"], [OUTSIDER, "Modou"], [ADMIN, "Root"]])
    await db.query(`insert into auth.users values ($1, $2, $3)`, [u, `${u.slice(-2)}@test.sn`, { full_name: name }]);

  const as = (u: string) => db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);
  const anon = () => db.exec(`reset role; set test.uid = ''; set role anon`);
  const root = () => db.exec(`reset role; set test.uid = ''`);
  const one = async (q: string, p: unknown[] = []) => Object.values((await db.query<Record<string, any>>(q, p)).rows[0] ?? {})[0] as any;
  const rows = async (q: string, p: unknown[] = []) => (await db.query<Record<string, any>>(q, p)).rows;
  // Une attaque réussit à être REJETÉE si elle lève une erreur (droit refusé, garde métier).
  const blocked = (q: string, p: unknown[] = []) => assert.rejects(() => db.query(q, p), q);

  // Rôles, admin, enseignant validé, classe, adhésion, devoir, copie remise — l'état normal.
  for (const u of [PROF, ELEVE, ELEVE2, OUTSIDER]) { await as(u); await db.query(`select choose_role('student')`); }
  await root();
  await db.query(`select set_admin('${ADMIN.slice(-2)}@test.sn')`);
  await as(PROF); await db.query(`select ask_teacher()`);
  await root(); await db.query(`select approve_teacher('${PROF.slice(-2)}@test.sn')`);
  await as(PROF);
  const cls = await one(`select teacher_save_class('C1', '3e B', '3e', null)`);
  const code = cls.join_code;
  await as(ELEVE); await db.query(`select join_class($1)`, [code]);
  await as(ELEVE2); await db.query(`select join_class($1)`, [code]);
  await as(PROF);
  const classId = (await rows(`select (jsonb_array_elements(teacher_classes())->>'id')::uuid as id`))[0].id;
  await db.query(`select teacher_decide_join($1, $2, true)`, [classId, ELEVE]);
  await db.query(`select teacher_decide_join($1, $2, true)`, [classId, ELEVE2]);
  const devoir = await one(`select devoir_create($1, 'Pythagore', 'Fais l''exercice', now() + interval '7 days')`, [classId]);
  // L'élève remet une copie (fichier + fonction).
  await as(ELEVE);
  const copyPath = `copies/${devoir}/${ELEVE}/11111111-1111-4111-8111-111111111111.pdf`;
  await db.query(`insert into storage.objects (bucket_id, name) values ('devoirs', $1)`, [copyPath]);
  await db.query(`select devoir_submit($1, $2)`, [devoir, copyPath]);

  return { db, as, anon, root, one, rows, blocked, classId, devoir };
}

test("ADMIN — aucun élève ne se rend administrateur", async () => {
  const { as, anon, one, blocked } = await setup();
  await as(ELEVE);
  assert.equal(await one(`select is_admin()`), false);
  await blocked(`insert into app_admins (user_id) values ('${ELEVE}')`);          // table verrouillée
  await blocked(`select set_admin('${ELEVE.slice(-2)}@test.sn')`);                 // réservé service_role
  await blocked(`select admin_overview()`);                                        // not_admin
  await blocked(`select admin_decide_teacher('${ELEVE}', true)`);                  // not_admin
  await blocked(`select admin_revoke_teacher('${PROF}')`);
  await blocked(`select admin_close_report('${ELEVE}')`);
  await blocked(`select _require_admin()`);
  await blocked(`select * from app_admins`);
  assert.equal(await one(`select is_admin()`), false);
  await anon();
  await blocked(`select admin_overview()`);
  await blocked(`insert into app_admins (user_id) values ('${ELEVE}')`);
});

test("ENSEIGNANT — aucun élève ne se valide prof, ni n'agit comme prof ; demande ≠ validation", async () => {
  const { as, one, blocked } = await setup();
  await as(OUTSIDER);
  await blocked(`insert into teacher_approvals (user_id) values ('${OUTSIDER}')`); // table verrouillée
  await blocked(`select approve_teacher('${OUTSIDER.slice(-2)}@test.sn')`);        // réservé service_role
  await blocked(`select admin_decide_teacher('${OUTSIDER}', true)`);               // not_admin
  // Demander l'accès ne donne aucun droit tant que l'admin n'a pas validé.
  await one(`select ask_teacher()`);
  assert.equal((await one(`select my_account()`)).teacher, "pending");
  await blocked(`select teacher_save_class('X', 'X', null, null)`);                // not_a_teacher
  await blocked(`select teacher_classes()`);                                       // not_a_teacher
  await blocked(`insert into teacher_approvals (user_id) values ('${OUTSIDER}')`);
  assert.equal((await one(`select my_account()`)).teacher, "pending");
});

test("PREMIUM — aucun élève ne se rend premium", async () => {
  const { as, anon, one, blocked } = await setup();
  await as(ELEVE);
  assert.equal(await one(`select plan from profiles where id = '${ELEVE}'`), "free");
  await blocked(`update profiles set plan = 'lifetime' where id = '${ELEVE}'`);    // pas d'UPDATE
  await blocked(`update profiles set premium_until = now() + interval '9 years' where id = '${ELEVE}'`);
  await blocked(`insert into profiles (id, plan) values ('${ELEVE}', 'yearly')`);
  await blocked(`insert into payments (user_id, plan, amount_xof, status) values ('${ELEVE}', 'lifetime', 1, 'paid')`);
  await blocked(`select apply_payment_event('r','t','paid','lifetime',1)`);        // réservé service_role
  await blocked(`update payments set status = 'paid'`);
  assert.equal(await one(`select plan from profiles where id = '${ELEVE}'`), "free");
  await anon();
  await blocked(`update profiles set plan = 'lifetime' where id = '${ELEVE}'`);
});

test("QUOTA SeNia — aucun élève ne rallonge son quota", async () => {
  const { as, one, blocked } = await setup();
  await as(ELEVE);
  await blocked(`insert into senia_usage (user_id, day, count) values ('${ELEVE}', current_date, -100)`);
  await blocked(`update senia_usage set count = 0 where user_id = '${ELEVE}'`);    // pas d'UPDATE
  await blocked(`select consume_senia_message('${ELEVE}')`);                       // réservé service_role
  await blocked(`select refund_senia_message('${ELEVE}')`);                        // réservé service_role
  await blocked(`select senia_daily_limit('${ELEVE}')`);                           // réservé service_role
  // Lire son propre quota est permis ; le forger, non.
  const q = await one(`select used from senia_quota()`);
  assert.equal(typeof q, "number");
});

test("NOTES — aucun élève ne se met une note ni ne verrouille sa copie", async () => {
  const { as, one, blocked, devoir } = await setup();
  await as(ELEVE);
  await blocked(`select devoir_grade('${devoir}', '${ELEVE}', 'v', 20, 'Parfait', null)`); // not_allowed (pas le prof)
  await blocked(`select devoir_return('${devoir}', '${ELEVE}')`);                  // not_allowed
  await blocked(`update devoir_copies set mark = 20 where student_id = '${ELEVE}'`); // table verrouillée
  await blocked(`insert into devoir_copies (devoir_id, student_id, mark) values ('${devoir}', '${ELEVE}', 20)`);
  await blocked(`select * from devoir_copies`);                                    // pas de SELECT direct
  // La copie n'a pas de note tant que le prof n'a pas corrigé.
  const mine = (await one(`select devoirs_list()`));
  assert.ok(JSON.stringify(mine).indexOf('"mark"') === -1 || JSON.stringify(mine).indexOf('"mark":null') !== -1);
});

test("DONNÉES D'AUTRUI — aucun accès aux cahiers, profils, quotas, copies, messages d'un autre", async () => {
  const { db, as, anon, rows, one, blocked, devoir } = await setup();
  // Le prof a un cahier privé.
  await as(PROF);
  await db.query(`select push_notebook('nb-prof', '{"t":"secret"}'::jsonb, false, 1, 1, 1)`).catch(() => {});
  await as(ELEVE);
  assert.equal((await rows(`select * from notebooks where user_id = '${PROF}'`)).length, 0);   // RLS
  assert.equal((await rows(`select * from profiles where id = '${PROF}'`)).length, 0);          // RLS : jamais le plan d'autrui
  assert.equal((await rows(`select * from senia_usage where user_id = '${PROF}'`)).length, 0);  // RLS
  assert.equal((await rows(`select * from payments where user_id = '${PROF}'`)).length, 0);      // RLS : jamais les paiements d'autrui
  await blocked(`select * from devoir_copies where student_id = '${ELEVE2}'`);                   // table verrouillée
  // Fichiers : la copie d'un autre élève n'est pas lisible.
  const otherCopy = `copies/${devoir}/${ELEVE2}/22222222-2222-4222-8222-222222222222.pdf`;
  assert.equal(await one(`select devoir_file_read($1)`, [otherCopy]), false);
  // Image privée d'un autre dans le seau senote-images.
  await db.query(`insert into storage.objects (bucket_id, name) values ('senote-images', '${PROF}/x.png')`).catch(() => {});
  assert.equal((await rows(`select * from storage.objects where bucket_id = 'senote-images' and name = '${PROF}/x.png'`)).length, 0);
  await anon();
  await blocked(`select * from notebooks`);
  await blocked(`select * from profiles`);
});

test("DEVOIR CIBLÉ, MESSAGES et DIRECT — ni les tables, ni les outils internes, ni ce qui est pour un autre", async () => {
  const { as, anon, one, rows, blocked, classId } = await setup();
  await as(PROF);
  const secret = await one(`select devoir_create(p_class => $1, p_title => 'Pour Awa', p_instructions => '', p_due => now() + interval '3 days', p_students => $2::uuid[])`, [classId, `{${ELEVE}}`]);
  await one(`select jokko_class_create('C1', '3e B')`);
  const prive = await one(`select jokko_send_to('C1', '{"title":"Convocation","body":"Viens me voir"}', $1::uuid[])`, [`{${ELEVE}}`]);
  for (const who of [ELEVE2, OUTSIDER]) {
    await as(who);
    for (const t of ["devoir_targets", "jokko_messages", "jokko_account_reads"]) await blocked(`select * from ${t}`);
    await blocked(`insert into devoir_targets values ('${secret}', '${who}')`);
    await blocked(`insert into class_signals (user_id) values ('${who}')`);
    await blocked(`update class_signals set n = 0`);
    for (const f of [`_devoir_people('${secret}')`, `_jokko_members('C1')`, `_jokko_mine('${prive.id}')`, `_jokko_post('C1', '{}', null, null)`, `_class_signal(array['${PROF}']::uuid[])`]) await blocked(`select ${f}`);
    await blocked(`select jokko_send('C1', '{"title":"faux"}')`);
    await blocked(`select jokko_send_to('C1', '{"title":"faux"}', array['${ELEVE}']::uuid[])`);
    await blocked(`select my_class_message('${prive.id}')`);
    await one(`select my_class_message_seen('${prive.id}')`); // sans effet
    assert.doesNotMatch(JSON.stringify(await one(`select my_class_messages()`)), /Convocation/);
    assert.ok((await rows(`select user_id from class_signals`)).every((r) => r.user_id === who));
  }
  await as(ELEVE);
  const [got] = await one(`select my_class_messages()`);
  assert.equal(got.title, "Convocation");
  assert.equal("targetUserIds" in got, false);
  await as(PROF);
  assert.deepEqual((await one(`select jokko_class('C1')`)).communications[0].readBy, []);
  await anon();
  for (const f of ["my_class_messages()", `my_class_message('${prive.id}')`]) await blocked(`select ${f}`);
  await blocked(`select * from class_signals`);
});
