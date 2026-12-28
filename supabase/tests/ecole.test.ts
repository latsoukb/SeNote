// École : accès de l'administration, enseignants acceptés, horaires, rattachement, journal. Le vrai SQL dans un Postgres embarqué.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [LAT, PROF, AWA, MODOU, PIRATE, DIR, DIR2] = [1, 2, 3, 4, 5, 6, 7].map(id);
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
    grant usage on schema storage to authenticated, anon;
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    create schema net;
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql as $$ select 1::bigint $$;
    create schema cron;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(n text, s text, c text) returns bigint language sql as
      $$ insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = s, command = c returning 1::bigint $$;`);
  const files = ["profiles.sql", "payments.sql", "friends.sql", "collab.sql", "push.sql", "notify.sql", "roles.sql", "messages.sql", "classes.sql", "devoirs.sql", "admin.sql", "direct.sql", "ecole.sql"];
  for (const f of [...files, "roles.sql", "classes.sql", "admin.sql", "direct.sql", "ecole.sql"]) await db.exec(sql(f));
  for (const [u, name] of [[LAT, "Lat"], [PROF, "Mme Sow"], [AWA, "Awa"], [MODOU, "Modou"], [PIRATE, "Pirate"], [DIR, "M. Fall"], [DIR2, "Mme Ba"]]) {
    await db.query(`insert into auth.users values ($1, $2, $3)`, [u, `${u.slice(-1)}@test.sn`, { full_name: name }]);
  }
  await db.query(`select set_admin('1@test.sn')`);
  const as = (u: string) => db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);
  const root = () => db.exec("reset role; set test.uid = ''");
  const one = async (q: string, p: any[] = []) => Object.values((await db.query<Record<string, any>>(q, p)).rows[0] ?? {})[0] as any;
  const fails = (q: string, re: RegExp) => assert.rejects(db.query(q), re, q);
  return { db, as, root, one, fails };
}

const L = (day: number, start: string, end: string, subject = "Maths") => ({ day, start, end, subject, room: "B2" });

/** Une école validée, une classe 3e B avec horaire, un prof rattaché, Awa acceptée. */
async function school() {
  const t = await setup();
  const { as, one } = t;
  await as(DIR);
  await one(`select ask_school_admin('  Lycée   Blaise Diagne ', 'Dakar')`);
  await as(LAT);
  await one(`select admin_decide_school('${DIR}', true, 'Lycée Blaise Diagne', 'Dakar', null)`);
  await as(DIR);
  const group = await one(`select school_save_group(null, '3e B', $1)`, [JSON.stringify([L(1, "08:00", "10:00"), L(1, "10:15", "12:00", "SVT"), L(3, "09:00", "11:00")])]);
  await as(PROF);
  await one(`select ask_teacher()`);
  await as(LAT);
  await one(`select admin_decide_teacher('${PROF}', true)`);
  await as(PROF);
  const klass = await one(`select jokko_class_new('Lycée Blaise Diagne', 'Maths', '3e B', '3e')`);
  const place = (await one(`select teacher_schools()`)).schools[0];
  assert.deepEqual([place.status, place.groups], ["none", []], "avant l'accord : ni accès, ni noms des classes");
  assert.equal(await one(`select teacher_join_school('${place.id}')`), "pending");
  await as(DIR);
  await one(`select school_decide_teacher('${PROF}', true)`);
  await as(PROF);
  await one(`select teacher_link_class('${klass.code}', '${group}')`);
  await as(AWA);
  await one(`select choose_role('student')`);
  await one(`select join_class('${klass.code}')`);
  await t.root();
  const uuid = await one(`select id from school_classes`);
  return { ...t, group, code: klass.code, uuid, schoolId: await one(`select id from schools`) };
}
const accept = async (t: any) => { await t.as(PROF); await t.one(`select teacher_decide_join('${t.uuid}', '${AWA}', true)`); };

test("administration : demande, validation, refus, retrait, et rien sans validation", async () => {
  const { as, one, fails, root } = await setup();
  await as(DIR);
  assert.equal((await one(`select my_school_access()`)).status, "none");
  await fails(`select school_desk()`, /not_a_school_admin/);
  await fails(`select ask_school_admin(' ', 'Dakar')`, /school_missing/);
  assert.equal((await one(`select ask_school_admin('Lycée A', 'Dakar')`)).status, "pending");
  await fails(`select school_desk()`, /not_a_school_admin/);
  await fails(`select admin_decide_school('${DIR}', true, 'Lycée A', 'Dakar', null)`, /not_admin/);
  await as(LAT);
  assert.equal((await one(`select my_school_access()`)).requests, 1);
  assert.equal((await one(`select admin_schools()`)).requests[0].name, "M. Fall");
  await one(`select admin_decide_school('${DIR}', true, 'Lycée A', 'Dakar', null)`);
  await fails(`select admin_decide_school('${DIR}', true, 'Lycée A', 'Dakar', null)`, /request_gone/);
  await as(DIR);
  assert.equal((await one(`select school_desk()`)).name, "Lycée A");
  assert.equal((await one(`select ask_school_admin('Autre école', '')`)).school, "Lycée A", "une administration validée ne change pas d'école seule");
  // Même nom, même ville : la même école, pas un double.
  await as(DIR2);
  await one(`select ask_school_admin('lycée a', 'dakar')`);
  await as(LAT);
  const read = (await one(`select admin_schools()`)).requests[0];
  assert.ok(read.joins);
  // L'accord porte sur ce qui a été lu : école jointe non dite, ou demande changée entre la lecture et le clic.
  await fails(`select admin_decide_school('${DIR2}', true, 'lycée a', 'dakar', null)`, /request_changed/);
  await as(DIR2);
  await one(`select ask_school_admin('Lycée Z', 'Dakar')`);
  await as(LAT);
  await fails(`select admin_decide_school('${DIR2}', true, 'lycée a', 'dakar', '${read.joins}')`, /request_changed/);
  await as(DIR2);
  await one(`select ask_school_admin('lycée a', 'dakar')`);
  await as(LAT);
  await one(`select admin_decide_school('${DIR2}', true, 'lycée a', 'dakar', '${read.joins}')`);
  await root();
  assert.equal(Number(await one(`select count(*) from schools`)), 1);
  await as(LAT);
  await one(`select admin_revoke_school('${DIR}')`);
  await as(DIR);
  await fails(`select school_desk()`, /not_a_school_admin/);
  assert.equal((await one(`select ask_school_admin('Lycée A', 'Dakar')`)).status, "rejected", "pas de nouvelle demande dans l'heure");
});

test("horaire : enregistré d'un bloc, chevauchements et heures fausses refusés sans rien perdre", async () => {
  const t = await school();
  const { as, one, fails, group } = t;
  await as(DIR);
  const save = (lessons: any, name = "3e B") => `select school_save_group('${group}', '${name}', '${JSON.stringify(lessons)}')`;
  const before = JSON.stringify((await one(`select school_desk()`)).groups[0].lessons);
  await fails(save([L(1, "08:00", "10:00"), L(1, "09:59", "11:00")]), /lessons_overlap/);
  await fails(save([L(1, "10:00", "08:00")]), /bad_lesson/);
  await fails(save([L(8, "08:00", "10:00")]), /bad_lesson/);
  await fails(save([L(1, "25:00", "26:00")]), /bad_lesson/);
  await fails(save([L(1, "08:00", "10:00", "")]), /bad_lesson/);
  await fails(save({}), /invalid/);
  await fails(save([], "  "), /group_missing/);
  await fails(`select school_save_group(null, '3E b', '[]')`, /group_exists/);
  assert.equal(JSON.stringify((await one(`select school_desk()`)).groups[0].lessons), before);
  await one(save([L(1, "08:00", "10:00"), L(1, "10:00", "11:00")])); // bout à bout : permis
  assert.equal((await one(`select school_desk()`)).groups[0].lessons.length, 2);
});

test("élève : l'horaire n'arrive qu'après l'accord du professeur, et suit chaque changement", async () => {
  const t = await school();
  const { as, one, root, uuid, code, group } = t;
  await as(AWA);
  assert.deepEqual((await one(`select my_timetable()`)).groups, [], "demande en attente : rien");
  await accept(t);
  await as(AWA);
  const mine = await one(`select my_timetable()`);
  assert.equal(mine.account, AWA);
  assert.ok(Math.abs(mine.now - Date.now()) < 60_000);
  assert.deepEqual(mine.groups[0].lessons[1], { day: 1, start: "10:15", end: "12:00", subject: "SVT", room: "B2" });
  assert.equal(mine.groups[0].tz, "Africa/Dakar");
  await as(MODOU);
  assert.deepEqual((await one(`select my_timetable()`)).groups, []);

  const n = async () => { await root(); return Number(await one(`select n from class_signals where user_id = '${AWA}'`)); };
  let last = await n();
  const moved = async (label: string) => { const now = await n(); assert.ok(now > last, label); last = now; };
  await as(DIR);
  await one(`select school_save_group('${group}', '3e B', '[]')`);
  await moved("horaire changé");
  await as(DIR);
  const closure = await one(`select school_add_closure(current_date, current_date + 3, 'Tabaski')`);
  await moved("jours sans cours");
  await as(AWA);
  assert.equal((await one(`select my_timetable()`)).groups[0].closures[0].label, "Tabaski");
  await as(DIR);
  await one(`select school_remove_closure('${closure}')`);
  await moved("jour rétabli");
  await as(PROF);
  await one(`select teacher_link_class('${code}', null)`);
  await moved("classe détachée");
  await one(`select 1`);
  await as(AWA);
  assert.deepEqual((await one(`select my_timetable()`)).groups, []);
  await as(PROF);
  await one(`select teacher_link_class('${code}', '${group}')`);
  await one(`select teacher_remove_member('${uuid}', '${AWA}')`);
  await as(AWA);
  assert.deepEqual((await one(`select my_timetable()`)).groups, [], "retirée par le professeur");
});

test("cloisonnement : une école ne touche pas l'autre, un élève ou un pirate ne touche à rien", async () => {
  const t = await school();
  const { db, as, one, fails, root, group, uuid, code } = t;
  await as(DIR2);
  await one(`select ask_school_admin('Autre lycée', 'Thiès')`);
  await as(LAT);
  await one(`select admin_decide_school('${DIR2}', true, 'Autre lycée', 'Thiès', null)`);
  await as(DIR);
  const closure = await one(`select school_add_closure(current_date, current_date, 'x')`);
  await as(DIR2);
  await fails(`select school_save_group('${group}', 'piraté', '[]')`, /group_not_found/);
  await fails(`select school_archive_group('${group}')`, /group_not_found/);
  await one(`select school_remove_closure('${closure}')`);
  await one(`select school_detach_class('${uuid}')`);
  await root();
  assert.equal(Number(await one(`select count(*) from school_closures`)), 1);
  assert.equal(await one(`select group_id from school_classes`), group);
  for (const u of [AWA, PIRATE]) {
    await as(u);
    for (const q of [`school_desk()`, `school_save_group(null, 'x', '[]')`, `school_add_closure(current_date, current_date, '')`, `school_decide_teacher('${PROF}', true)`, `school_detach_class('${uuid}')`, `school_reattach_class('${uuid}')`]) await fails(`select ${q}`, /not_a_school_admin/);
    for (const q of [`admin_schools()`, `admin_free_school('${group}', 'motif')`, `admin_grant_lifetime('5@test.sn')`]) await fails(`select ${q}`, /not_admin/);
    await fails(`select teacher_link_class('${code}', null)`, /not_a_teacher/);
    await fails(`select teacher_schools()`, /not_a_teacher/);
    await fails(`select teacher_join_school('${group}')`, /not_a_teacher/);
    for (const table of ["schools", "school_admins", "school_groups", "school_lessons", "school_closures", "school_teachers", "school_log"]) {
      await fails(`select * from ${table}`, /permission denied/);
    }
    await fails(`update profiles set plan = 'lifetime'`, /permission denied/);
    await fails(`select _class_signal(array['${AWA}']::uuid[])`, /permission denied/);
  }
  await db.exec("reset role; set test.uid = ''; set role anon");
  for (const q of [`my_timetable()`, `teacher_schools()`, `my_school_access()`, `school_desk()`]) await fails(`select ${q}`, /permission denied/);
  // L'administration d'une école ne donne ni droits d'enseignant, ni noms d'élèves.
  await as(DIR);
  await fails(`select teacher_classes()`, /not_a_teacher/);
  assert.doesNotMatch(JSON.stringify(await one(`select school_desk()`)), /Awa|3@test/);
});

test("Premium offert par l'administrateur, à un compte existant seulement", async () => {
  const { as, one, fails, root } = await setup();
  await as(LAT);
  assert.equal(await one(`select admin_grant_lifetime(' 3@TEST.sn ')`), "Awa");
  await fails(`select admin_grant_lifetime('inconnu@test.sn')`, /account_unknown/);
  await fails(`select admin_grant_lifetime(null)`, /account_unknown/);
  await root();
  assert.equal(await one(`select plan from profiles where id = '${AWA}'`), "lifetime");
});

/** Un deuxième enseignant validé par SeNote, sans lien avec l'école. */
const second = async (t: any) => {
  await t.as(MODOU); await t.one(`select ask_teacher()`);
  await t.as(LAT); await t.one(`select admin_decide_teacher('${MODOU}', true)`);
  await t.as(MODOU);
  return (await t.one(`select jokko_class_new('Lycée Blaise Diagne', 'Physique', '3e B', '3e')`)).code as string;
};
const groupsOf = async (t: any, u: string) => { await t.as(u); return (await t.one(`select my_timetable()`)).groups.length; };

test("enseignant non accepté : ne relie rien, ne voit pas les classes, ses élèves ne sont pas bloqués", async () => {
  const t = await school();
  const { as, one, fails, root, group, schoolId } = t;
  const code = await second(t);
  await fails(`select teacher_link_class('${code}', '${group}')`, /group_not_found/);
  assert.equal(await one(`select teacher_join_school('${schoolId}')`), "pending");
  assert.equal(await one(`select teacher_join_school('${schoolId}')`), "pending", "redemandé : une seule demande");
  await fails(`select teacher_link_class('${code}', '${group}')`, /group_not_found/);
  assert.deepEqual((await one(`select teacher_schools()`)).schools[0].groups, []);
  await fails(`select teacher_join_school('${group}')`, /school_not_found/);
  // Même si un lien existait en base, l'horaire ne descend pas sans l'accord.
  await as(PIRATE); await one(`select choose_role('student')`); await one(`select join_class('${code}')`);
  await root();
  const uuid = await one(`select id from school_classes where sync_id = '${code}'`);
  await one(`update school_classes set group_id = '${group}' where id = '${uuid}'`);
  await as(MODOU); await one(`select teacher_decide_join('${uuid}', '${PIRATE}', true)`);
  assert.equal(await groupsOf(t, PIRATE), 0);
  await as(DIR); await one(`select school_decide_teacher('${MODOU}', true)`);
  assert.equal(await groupsOf(t, PIRATE), 1);
});

test("refusé ou retiré : l'horaire s'arrête aussitôt pour ses élèves, il ne revient pas seul, l'école peut le reprendre", async () => {
  const t = await school();
  const { as, one, fails, root, group, code, schoolId } = t;
  await accept(t);
  assert.equal(await groupsOf(t, AWA), 1);
  await root();
  const before = Number(await one(`select n from class_signals where user_id = '${AWA}'`));
  await as(DIR); await one(`select school_decide_teacher('${PROF}', false)`);
  await root();
  assert.ok(Number(await one(`select n from class_signals where user_id = '${AWA}'`)) > before, "tablettes prévenues");
  assert.equal(await groupsOf(t, AWA), 0);
  await as(PROF);
  assert.equal(await one(`select teacher_join_school('${schoolId}')`), "rejected", "redemander ne change rien");
  await fails(`select teacher_link_class('${code}', '${group}')`, /group_not_found/);
  const fresh = (await one(`select jokko_class_new('Lycée', 'Histoire', '3e B', '3e')`)).code;
  await fails(`select teacher_link_class('${fresh}', '${group}')`, /group_not_found/);
  assert.equal((await one(`select teacher_classes()`)).length ?? 1, 2, "ses classes et ses élèves restent");
  await as(DIR);
  const row = (await one(`select school_desk()`)).teachers[0];
  assert.deepEqual([row.status, row.classes], ["rejected", 0]);
  await one(`select school_decide_teacher('${PROF}', true)`);
  await as(PROF); await one(`select teacher_link_class('${code}', '${group}')`);
  assert.equal(await groupsOf(t, AWA), 1);
  // SeNote lui retire son accès d'enseignant : l'accord de l'école ne suffit plus.
  await as(LAT); await one(`select admin_revoke_teacher('${PROF}')`);
  assert.equal(await groupsOf(t, AWA), 0);
  await as(DIR); await fails(`select school_decide_teacher('${PROF}', true)`, /teacher_gone/);
  await fails(`select school_decide_teacher('${AWA}', true)`, /teacher_gone/);
  await fails(`select school_decide_teacher('${PROF}', null)`, /invalid/);
});

test("classe détachée : seule l'école la rattache ; les autres classes de l'enseignant continuent", async () => {
  const t = await school();
  const { as, one, fails, group, code, uuid } = t;
  await accept(t);
  await as(DIR); await one(`select school_detach_class('${uuid}')`);
  assert.equal(await groupsOf(t, AWA), 0);
  await as(PROF);
  await fails(`select teacher_link_class('${code}', '${group}')`, /class_detached/);
  const other = (await one(`select jokko_class_new('Lycée', 'SVT', '3e B', '3e')`)).code;
  await one(`select teacher_link_class('${other}', '${group}')`);
  await as(DIR);
  assert.equal((await one(`select school_desk()`)).groups[0].detached[0].id, uuid);
  await one(`select school_reattach_class('${uuid}')`);
  await fails(`select school_reattach_class('${uuid}')`, /class_not_found/);
  assert.equal(await groupsOf(t, AWA), 1);
});

test("deux écoles : aucune ne décide, ne voit ni ne libère chez l'autre", async () => {
  const t = await school();
  const { as, one, fails, root, group, uuid } = t;
  await as(DIR2); await one(`select ask_school_admin('Autre lycée', 'Thiès')`);
  await as(LAT); await one(`select admin_decide_school('${DIR2}', true, 'Autre lycée', 'Thiès', null)`);
  await as(DIR2);
  await fails(`select school_decide_teacher('${PROF}', false)`, /teacher_gone/);
  await fails(`select school_reattach_class('${uuid}')`, /class_not_found/);
  await fails(`select school_add_closure(current_date, current_date, 'piège', '${group}')`, /group_not_found/);
  const desk = JSON.stringify(await one(`select school_desk()`));
  assert.doesNotMatch(desk, /Sow|3e B|Blaise/);
  // Accepté dans la seconde école, l'enseignant ne gagne rien dans la première, et inversement.
  const mine = await one(`select school_save_group(null, '2nde', '[]')`);
  await as(PROF); await fails(`select teacher_link_class('${t.code}', '${mine}')`, /group_not_found/);
  await root(); assert.equal(await one(`select group_id from school_classes`), group);
});

test("examen, férié, erreur d'horaire : une classe ou toute l'école libérée, journée absurde refusée", async () => {
  const t = await school();
  const { as, one, fails, group } = t;
  await accept(t);
  await as(DIR);
  const other = await one(`select school_save_group(null, '4e A', $1)`, [JSON.stringify([L(1, "08:00", "10:00")])]);
  await one(`select school_add_closure(current_date, current_date, 'Examen blanc', '${other}')`);
  await as(AWA);
  assert.deepEqual((await one(`select my_timetable()`)).groups[0].closures, [], "l'examen de la 4e A ne libère pas la 3e B");
  await as(DIR);
  await one(`select school_add_closure(current_date, current_date, 'Examen', '${group}')`);
  await one(`select school_add_closure(current_date + 1, current_date + 1, 'Magal')`);
  await as(AWA);
  assert.deepEqual((await one(`select my_timetable()`)).groups[0].closures.map((c: any) => c.label), ["Examen", "Magal"]);
  await as(DIR);
  await fails(`select school_save_group('${group}', '3e B', '${JSON.stringify([L(1, "08:00", "23:59")])}')`, /day_too_long/);
  await fails(`select school_save_group('${group}', '3e B', '${JSON.stringify([L(1, "06:00", "07:00"), L(1, "21:00", "22:00")])}')`, /day_too_long/);
  assert.equal((await one(`select school_desk()`)).groups.find((g: any) => g.id === group).lessons.length, 3, "l'horaire d'avant reste");
  const names = (await one(`select school_desk()`)).closures.map((c: any) => c.group_name ?? null);
  assert.deepEqual(names, ["4e A", "3e B", null]);
});

test("urgence : SeNote libère une école avec un motif ; le journal garde tout et personne ne l'efface", async () => {
  const t = await school();
  const { as, one, fails, schoolId } = t;
  await accept(t);
  await as(LAT);
  await fails(`select admin_free_school('${schoolId}', '')`, /reason_missing/);
  await fails(`select admin_free_school('${LAT}', 'Inondation')`, /school_not_found/);
  await one(`select admin_free_school('${schoolId}', 'Inondation')`);
  await as(AWA);
  assert.equal((await one(`select my_timetable()`)).groups[0].closures[0].label, "Inondation");
  await as(DIR);
  const desk = await one(`select school_desk()`);
  assert.deepEqual([desk.log[0].action, desk.log[0].by], ["freed", "SeNote"]);
  assert.match(desk.log[0].detail, /Toute l’école · \d\d\/\d\d\/\d{4} · Inondation/);
  assert.deepEqual(desk.log.map((l: any) => l.action), ["freed", "teacher_in", "group_new"]);
  await one(`select school_remove_closure('${desk.closures[0].id}')`);
  assert.equal((await one(`select school_desk()`)).log[0].action, "unfreed");
  await fails(`delete from school_log`, /permission denied/);
  await fails(`select _school_log('${schoolId}', 'faux', '')`, /permission denied/);
  await fails(`select _teaches_at('${PROF}', '${schoolId}')`, /permission denied/);
});
