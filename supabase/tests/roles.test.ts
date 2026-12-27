// Rôles, validation des enseignants et classes : le vrai roles.sql dans un Postgres embarqué.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [PROF, ELEVE, AUTRE, PROF2] = [id(1), id(2), id(3), id(4)];
const sql = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated;`);
  await db.exec(sql("roles.sql"));
  await db.exec(sql("roles.sql")); // rejouable
  for (const [u, name] of [[PROF, "Mme Sow"], [ELEVE, "Awa"], [AUTRE, "Modou"], [PROF2, "M. Ba"]]) {
    await db.exec(`insert into auth.users values ('${u}', '${u.slice(-1)}@test.sn', '{"full_name":"${name}"}')`);
  }
  const as = (u: string) => db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);
  const admin = () => db.exec("reset role; set test.uid = ''");
  const one = async (q: string, p: unknown[] = []) => Object.values((await db.query<Record<string, any>>(q, p)).rows[0] ?? {})[0] as any;
  const fails = (q: string, re: RegExp) => assert.rejects(db.query(q), re, q);
  const approve = async (u: string) => { await admin(); await db.query(`select approve_teacher('${u.slice(-1)}@test.sn')`); };
  return { db, as, admin, one, fails, approve };
}

test("inscription : chaque rôle, un seul premier choix", async () => {
  const { as, one, fails } = await setup();
  for (const [u, role, teacher] of [[PROF, "teacher", "pending"], [ELEVE, "student", "none"], [AUTRE, "other", "none"]]) {
    await as(u);
    assert.equal((await one("select my_account()")).role, null);
    const a = await one(`select choose_role('${role}')`);
    // Un vieux client qui envoie encore « enseignant » : rôle « autre », et une demande d'accès.
    assert.deepEqual([a.role, a.teacher, a.class, a.user_id], [role === "teacher" ? "other" : role, teacher, null, u]);
    await fails(`select choose_role('other')`, /role_already_chosen/);
  }
  await as(PROF2);
  await fails(`select choose_role('admin')`, /invalid_role/);
  await fails(`select choose_role(null)`, /invalid_role/);
});

test("l'accès enseignant se demande à part et ne dépend pas du rôle SeNote", async () => {
  const { as, one, fails, approve } = await setup();
  await as(ELEVE);
  await one(`select choose_role('student')`);
  await fails(`select change_role('other', 'teacher')`, /role_changed_elsewhere/);
  await fails(`select change_role('student', 'student')`, /role_changed_elsewhere/);
  const asked = await one(`select ask_teacher()`);
  assert.deepEqual([asked.teacher, asked.role], ["pending", "student"]);
  assert.equal((await one(`select change_role('student', 'teacher')`)).teacher, "pending"); // vieux client
  await fails(`select * from teacher_asks`, /permission denied/);
  await fails(`select teacher_classes()`, /not_a_teacher/);
  await approve(ELEVE);
  await as(ELEVE);
  assert.equal((await one("select my_account()")).teacher, "approved");
  // Changer de rôle dans SeNote ne ferme pas JokkoNote.
  assert.equal((await one(`select change_role('student', 'other')`)).teacher, "approved");
  assert.deepEqual(await one(`select teacher_classes()`), []);
});

test("comptes d'avant 2.26 : le rôle « enseignant » devient une demande, la validation est gardée", async () => {
  const { db, as, admin, one } = await setup();
  await admin();
  await db.exec(`alter table account_roles drop constraint account_roles_role_check;
    insert into account_roles (user_id, role) values ('${PROF}', 'teacher'), ('${PROF2}', 'teacher'), ('${ELEVE}', 'student');
    insert into teacher_approvals (user_id) values ('${PROF}')`);
  await db.exec(sql("roles.sql"));
  await db.exec(sql("roles.sql"));
  for (const [u, role, teacher] of [[PROF, "other", "approved"], [PROF2, "other", "pending"], [ELEVE, "student", "none"]]) {
    await as(u);
    const a = await one("select my_account()");
    assert.deepEqual([a.role, a.teacher], [role, teacher]);
  }
});

test("un élève ou un enseignant non validé n'obtient aucun droit d'enseignant", async () => {
  const { db, as, admin, one, fails, approve } = await setup();
  await as(PROF);
  await one(`select choose_role('teacher')`);
  await approve(PROF);
  await as(PROF);
  const cls = await one(`select teacher_save_class('CLS-A', '3e A', '3e', null)`);
  assert.match(cls.join_code, /^[A-HJ-NP-Z2-9]{8}$/);

  await as(ELEVE);
  await one(`select choose_role('student')`);
  for (const role of ["student", "teacher"]) {
    if (role === "teacher") await one(`select change_role('student', 'teacher')`);
    await fails(`select teacher_classes()`, /not_a_teacher/);
    await fails(`select teacher_save_class('CLS-A', 'x', 'ci', null)`, /not_a_teacher/);
    await fails(`select teacher_delete_class('CLS-A')`, /not_a_teacher/);
    await fails(`select teacher_remove_member('${id(9)}', '${ELEVE}')`, /not_a_teacher/);
  }
  // Ni par les tables, ni par les fonctions d'administration.
  for (const q of [
    `insert into teacher_approvals (user_id) values ('${ELEVE}')`,
    `update account_roles set role = 'teacher'`,
    `update school_classes set teacher_id = '${ELEVE}'`,
    `insert into school_class_members values (gen_random_uuid(), '${ELEVE}', 'x')`,
    `select * from school_classes`,
    `select approve_teacher('2@test.sn')`,
    `select teacher_requests()`,
    `select senia_context('${ELEVE}')`,
    `select _is_teacher('${ELEVE}')`,
  ]) await fails(q, /permission denied/);
  await db.exec("reset role; set role anon");
  for (const q of [`select my_account()`, `select choose_role('teacher')`, `select join_class('${cls.join_code}')`]) {
    await fails(q, /permission denied/);
  }

  // Un autre enseignant validé ne touche pas à la classe d'un collègue, même avec le même identifiant.
  await as(PROF2);
  await one(`select choose_role('teacher')`);
  await approve(PROF2);
  await as(PROF2);
  const other = await one(`select teacher_save_class('CLS-A', 'Autre', 'cp', null)`);
  assert.notEqual(other.join_code, cls.join_code);
  await one(`select teacher_delete_class('CLS-A')`);
  await admin();
  assert.equal(await one(`select count(*)::int from school_classes where teacher_id = '${PROF}' and name = '3e A'`), 1);
});

test("adhésion : en attente jusqu'à la décision ; l'enseignant lit le nom et l'adresse, puis accepte ou refuse", async () => {
  const { db, as, admin, one, fails, approve } = await setup();
  await as(PROF);
  await one(`select choose_role('teacher')`);
  await approve(PROF);
  await as(PROF2);
  await one(`select choose_role('teacher')`);
  await approve(PROF2);
  await as(PROF);
  const cls = await one(`select teacher_save_class('CLS-J', '3e J', '3e', null)`);
  await fails(`select join_class('${cls.join_code}')`, /own_class/);
  await as(ELEVE);
  await one(`select choose_role('student')`);
  await one(`select join_class('${cls.join_code}')`);
  await one(`select join_class('${cls.join_code}')`); // deux fois : une seule demande
  await fails(`select * from school_join_requests`, /permission denied/);
  await fails(`select teacher_classes()`, /not_a_teacher/);

  await as(PROF);
  const [klass] = await one(`select teacher_classes()`);
  assert.deepEqual(klass.members, []);
  assert.deepEqual([klass.requests.length, klass.requests[0].name, klass.requests[0].email], [1, "Awa", "2@test.sn"]);
  // Ni l'élève ni un collègue ne décident.
  await as(ELEVE);
  await fails(`select teacher_decide_join('${klass.id}', '${ELEVE}', true)`, /not_a_teacher/);
  await as(PROF2);
  await fails(`select teacher_decide_join('${klass.id}', '${ELEVE}', true)`, /class_not_found/);

  await as(PROF);
  await one(`select teacher_decide_join('${klass.id}', '${ELEVE}', false)`);
  await fails(`select teacher_decide_join('${klass.id}', '${ELEVE}', true)`, /request_not_found/);
  await as(ELEVE);
  let me = await one("select my_account()");
  assert.deepEqual([me.classes, me.join_requests], [[], [{ name: "3e J", status: "rejected" }]]);
  me = await one(`select join_class('${cls.join_code}')`); // on peut redemander
  assert.equal(me.join_requests[0].status, "pending");
  await as(PROF);
  await one(`select teacher_decide_join('${klass.id}', '${ELEVE}', true)`);
  await as(ELEVE);
  me = await one("select my_account()");
  assert.deepEqual([me.classes, me.join_requests], [["3e J"], []]);
  // Retiré : il faut redemander.
  await as(PROF);
  await one(`select teacher_remove_member('${klass.id}', '${ELEVE}')`);
  await as(ELEVE);
  me = await one(`select join_class('${cls.join_code}')`);
  assert.deepEqual([me.classes, me.join_requests[0].status], [[], "pending"]);
  await admin();
  await db.close();
});

test("classe : le niveau de l'enseignant s'impose à l'élève, seul l'enseignant le retire", async () => {
  const { db, as, admin, one, fails, approve } = await setup();
  await as(PROF);
  await one(`select choose_role('teacher')`);
  await approve(PROF);
  await as(PROF);
  const cls = await one(`select teacher_save_class('CLS-T', 'Terminale S', 'tle', 'S2')`);

  await as(ELEVE);
  await fails(`select join_class('${cls.join_code}')`, /role_missing/);
  await one(`select choose_role('student')`);
  await fails(`select join_class('AAAAAAAA')`, /class_not_found/);
  const asked = await one(`select join_class(' ${cls.join_code.toLowerCase()} ')`);
  // Demander n'est pas entrer : ni classe, ni niveau.
  assert.deepEqual([asked.class, asked.classes, asked.join_requests], [null, [], [{ name: "Terminale S", status: "pending" }]]);
  await as(PROF);
  for (const k of await one(`select teacher_classes()`)) for (const r of k.requests) await one(`select teacher_decide_join('${k.id}', '${r.user_id}', true)`);
  await as(ELEVE);
  const joined = await one("select my_account()");
  assert.deepEqual(joined.join_requests, []);
  assert.deepEqual(joined.class, { name: "Terminale S", level: "tle", series: "S2" });
  // Changer de rôle ne libère pas le niveau.
  assert.equal((await one(`select change_role('student', 'other')`)).class.level, "tle");
  await admin();
  assert.deepEqual(await one(`select senia_context('${ELEVE}')`), { level: "tle", series: "S2" });
  assert.equal(await one(`select senia_context('${AUTRE}')`), null);

  await as(PROF);
  await one(`select teacher_save_class('CLS-T', 'Terminale S', '6e', 'S2')`);
  const [mine] = await one(`select teacher_classes()`);
  assert.deepEqual([mine.level, mine.series, mine.join_code, mine.members], ["6e", null, cls.join_code, [{ user_id: ELEVE, name: "Awa" }]]);
  await fails(`select teacher_save_class('CLS-T', 'x', '7e', null)`, /violates check/);
  await one(`select teacher_remove_member('${mine.id}', '${ELEVE}')`);
  await as(ELEVE);
  assert.equal((await one("select my_account()")).class, null);
  await db.close();
});
