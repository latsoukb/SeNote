// Messages JokkoNote → tablettes : le vrai SQL dans un Postgres embarqué, avec les rôles anon et authenticated.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomBytes, scryptSync } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { handleLogin } from "../functions/jokko-login/core.ts";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [PROF, COLLEGUE, ATTENTE, ELEVE] = [id(1), id(2), id(3), id(4)];
const sql = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8").replace(/create extension[^;]*;/g, "");
const TAB = "dev-ab12cd34-0000-4000-8000-000000000001";
const AUTRE_TAB = "dev-ffff0000-0000-4000-8000-000000000002";
const PDF = { type: "pdf", fileName: "cours.pdf", mimeType: "application/pdf", dataUrl: "data:application/pdf;base64,JVBERi0=" };

async function setup() {
  const db = new PGlite();
  // Comme Supabase : tout est accordé par défaut ; c'est au fichier de retirer.
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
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
  for (const f of ["friends.sql", "collab.sql", "push.sql", "notify.sql", "roles.sql", "messages.sql", "messages.sql"]) {
    await db.exec(sql(f));
  }
  for (const [n, u] of [PROF, COLLEGUE, ATTENTE, ELEVE].entries()) {
    await db.query("insert into auth.users values ($1,$2,$3)", [u, `u${n}@test.sn`, { full_name: ["Mme Sow", "M. Ba", "X", "Awa"][n] }]);
    await db.query("insert into account_roles (user_id, role) values ($1,$2)", [u, u === ELEVE ? "student" : "other"]);
    if (u !== ELEVE) await db.query("insert into teacher_asks (user_id) values ($1)", [u]);
  }
  for (const u of [PROF, COLLEGUE]) await db.query("insert into teacher_approvals (user_id) values ($1)", [u]);

  // Appel tel que PostgREST le ferait : rôle anon, ou authenticated avec son compte.
  const call = async (who: string | null, fn: string, args: Record<string, unknown> = {}): Promise<any> => {
    await db.exec(`reset role; set test.uid = '${who || ""}'; set role ${who ? "authenticated" : "anon"}`);
    const keys = Object.keys(args);
    try {
      const { rows } = await db.query<{ v: unknown }>(
        `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(",")}) v`, keys.map((k) => args[k]));
      return rows[0]?.v;
    } finally {
      await db.exec("reset role; set test.uid = ''");
    }
  };
  const service = async (fn: string, args: unknown[]): Promise<any> => {
    await db.exec("set role service_role");
    try {
      const { rows } = await db.query<{ v: unknown }>(`select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(",")}) v`, args);
      return rows[0]?.v;
    } finally {
      await db.exec("reset role");
    }
  };
  return { db, call, service };
}

const withRoom = async () => {
  const t = await setup();
  await t.call(PROF, "jokko_class_create", { p_class: "maths 3e-a!", p_name: "Maths 3e A" });
  await t.call(PROF, "jokko_enroll", { p_class: "MATHS3E-A", p_device: "AB12CD34", p_name: "Awa" });
  return t;
};
const send = (t: Awaited<ReturnType<typeof setup>>, extra: Record<string, unknown> = {}) =>
  t.call(PROF, "jokko_send", { p_class: "MATHS3E-A", p_payload: { type: "pdf", title: "Cours", attachments: [PDF], ...extra } });

test("enseignant et tablette : classe, inscription, envoi, réception, lu", async () => {
  const t = await withRoom();
  const comm = await send(t, { teacherName: "Usurpé", teacherId: "sb-autre", readBy: [{ deviceId: "x" }], deadlineAt: 1800000000000 });
  assert.equal(comm.teacherName, "Mme Sow");
  assert.equal(comm.teacherId, `sb-${PROF}`);
  assert.deepEqual(comm.readBy, []);

  const inbox = await t.call(null, "jokko_inbox", { p_device: TAB });
  assert.equal(inbox.enrolled, true);
  assert.deepEqual(inbox.classIds, ["MATHS3E-A"]);
  assert.equal(inbox.communications.length, 1);
  assert.equal(inbox.communications[0].deadlineAt, 1800000000000);
  assert.deepEqual(inbox.communications[0].attachment, { type: "pdf", fileName: "cours.pdf", mimeType: "application/pdf", hasData: true });
  assert.equal(inbox.communications[0].readBy, undefined, "une tablette ne voit pas qui a lu");

  const full = await t.call(null, "jokko_message", { p_device: TAB, p_class: "MATHS3E-A", p_id: comm.id });
  assert.equal(full.attachments[0].dataUrl, PDF.dataUrl);
  for (const name of ["Awa", "Awa Diop"]) await t.call(null, "jokko_seen", { p_device: TAB, p_class: "maths3e-a", p_id: comm.id, p_name: name });
  const room = await t.call(PROF, "jokko_class", { p_class: "MATHS3E-A" });
  assert.deepEqual(room.communications[0].readBy.map((r: any) => r.displayName), ["Awa Diop"]);
  assert.equal(room.students[0].deviceId, "dev-AB12CD34");
  assert.equal((await t.call(PROF, "jokko_classes_list")).classes[0].studentCount, 1);
});

test("une tablette inconnue, un code trop court ou une autre tablette n'obtiennent rien", async () => {
  const t = await withRoom();
  const comm = await send(t);
  for (const device of [AUTRE_TAB, "dev-AB", "A", "", "dev-AB12CD3"]) {
    assert.equal((await t.call(null, "jokko_inbox", { p_device: device })).communications.length, 0, device);
    await assert.rejects(t.call(null, "jokko_message", { p_device: device, p_class: "MATHS3E-A", p_id: comm.id }), /not_found/);
  }
  await t.call(null, "jokko_seen", { p_device: AUTRE_TAB, p_class: "MATHS3E-A", p_id: comm.id, p_name: "Intrus" });
  assert.equal((await t.call(PROF, "jokko_class", { p_class: "MATHS3E-A" })).communications[0].readBy.length, 0);
});

test("message privé : seule la tablette visée le voit et l'ouvre", async () => {
  const t = await withRoom();
  await t.call(PROF, "jokko_enroll", { p_class: "MATHS3E-A", p_device: "FFFF0000", p_name: "Modou" });
  const comm = await send(t, { targetDeviceIds: ["dev-FFFF0000"] });
  assert.equal((await t.call(null, "jokko_inbox", { p_device: TAB })).communications.length, 0);
  const recu = (await t.call(null, "jokko_inbox", { p_device: AUTRE_TAB })).communications;
  assert.equal(recu.length, 1);
  assert.equal(recu[0].targetDeviceIds, undefined, "la liste des destinataires reste chez le professeur");
  assert.equal((await t.call(null, "jokko_message", { p_device: AUTRE_TAB, p_class: "MATHS3E-A", p_id: comm.id })).targetDeviceIds, undefined);
  assert.deepEqual((await t.call(PROF, "jokko_class", { p_class: "MATHS3E-A" })).communications[0].targetDeviceIds, ["dev-FFFF0000"]);
  await assert.rejects(t.call(null, "jokko_message", { p_device: TAB, p_class: "MATHS3E-A", p_id: comm.id }), /not_found/);
});

test("seul le propriétaire validé agit sur sa classe", async () => {
  const t = await withRoom();
  const comm = await send(t);
  const actions: [string, Record<string, unknown>][] = [
    ["jokko_class", {}], ["jokko_class_rename", { p_name: "Pris" }], ["jokko_class_archive", { p_archive: true }],
    ["jokko_enroll", { p_device: "FFFF0000", p_name: "x" }], ["jokko_unenroll", { p_device: "AB12CD34" }],
    ["jokko_send", { p_payload: { title: "x" } }], ["jokko_message_delete", { p_id: comm.id }],
  ];
  for (const [fn, args] of actions) {
    const full = { p_class: "MATHS3E-A", ...args };
    await assert.rejects(t.call(COLLEGUE, fn, full), /not_owner/, fn);
    await assert.rejects(t.call(ATTENTE, fn, full), /not_teacher/, fn);
    await assert.rejects(t.call(ELEVE, fn, full), /not_teacher/, fn);
    await assert.rejects(t.call(null, fn, full), /no_session/, fn);
    await assert.rejects(t.call(null, fn, { ...full, p_session: "a".repeat(64) }), /no_session/, fn);
  }
  await assert.rejects(t.call(COLLEGUE, "jokko_class_create", { p_class: "MATHS3E-A", p_name: "Copie" }), /exists/);
  assert.equal((await t.call(COLLEGUE, "jokko_classes_list")).classes.length, 0);
  // Validation retirée : plus aucun accès, tout de suite.
  await t.db.query("delete from teacher_approvals where user_id = $1", [PROF]);
  await assert.rejects(t.call(PROF, "jokko_class", { p_class: "MATHS3E-A" }), /not_teacher/);
});

test("aucune table ni fonction interne n'est ouverte à l'application", async () => {
  const t = await withRoom();
  for (const role of ["anon", "authenticated"]) {
    for (const table of ["jokko_rooms", "jokko_devices", "jokko_messages", "jokko_reads", "jokko_accounts", "jokko_sessions", "jokko_login_failures"]) {
      await t.db.exec(`set role ${role}`);
      await assert.rejects(t.db.query(`select * from public.${table}`), /permission denied/, `${role} ${table}`);
      await t.db.exec("reset role");
    }
  }
  for (const [fn, args] of [
    ["jokko_account_for_login", { p_login: "x" }], ["jokko_open_session", { p_account: "x", p_token_hash: "y" }],
    ["jokko_login_failed", { p_login: "x" }], ["jokko_import", { p_classes: "[]" }],
    ["_jokko_for_device", { p_device: TAB, p_class: "X", p_id: "y" }], ["_jokko_teacher", { p_session: "x" }],
  ] as const) {
    for (const who of [null, PROF]) await assert.rejects(t.call(who, fn, args), /permission denied/, fn);
  }
});

test("archiver masque sans effacer ; supprimer un message le garde en base", async () => {
  const t = await withRoom();
  const comm = await send(t);
  await t.call(PROF, "jokko_class_archive", { p_class: "MATHS3E-A", p_archive: true });
  assert.equal((await t.call(null, "jokko_inbox", { p_device: TAB })).enrolled, false);
  await assert.rejects(send(t), /archived/);
  const list = await t.call(PROF, "jokko_classes_list");
  assert.equal(list.archived[0].id, "MATHS3E-A");
  assert.ok(list.archived[0].archivedAt > 0);
  await t.call(PROF, "jokko_class_archive", { p_class: "MATHS3E-A", p_archive: false });
  assert.equal((await t.call(null, "jokko_inbox", { p_device: TAB })).communications.length, 1);

  await t.call(PROF, "jokko_message_delete", { p_class: "MATHS3E-A", p_id: comm.id });
  assert.equal((await t.call(null, "jokko_inbox", { p_device: TAB })).communications.length, 0);
  await assert.rejects(t.call(PROF, "jokko_message_delete", { p_class: "MATHS3E-A", p_id: comm.id }), /not_found/);
  assert.equal((await t.db.query<{ n: number }>("select count(*)::int n from jokko_messages")).rows[0].n, 1);

  await t.db.query("delete from auth.users where id = $1", [PROF]);
  assert.equal((await t.db.query<{ n: number }>("select count(*)::int n from jokko_rooms where archived_at is not null")).rows[0].n, 1);
  assert.equal((await t.db.query<{ n: number }>("select count(*)::int n from jokko_messages")).rows[0].n, 1);
});

test("fichiers : seuls PDF et images en base64, dix au plus ; gros fichier de 10 Mo accepté", async () => {
  const t = await withRoom();
  for (const bad of [{ ...PDF, dataUrl: "javascript:alert(1)" }, { ...PDF, dataUrl: "data:text/html;base64,PGI+" }, { type: "pdf" }]) {
    await assert.rejects(send(t, { attachments: [bad] }), /invalid/);
  }
  await assert.rejects(send(t, { attachments: Array(11).fill(PDF) }), /invalid/);
  const big = { ...PDF, dataUrl: `data:application/pdf;base64,${"A".repeat(13_400_000)}` };
  const comm = await send(t, { attachments: [big] });
  await t.call(null, "jokko_inbox", { p_device: TAB });
  const full = await t.call(null, "jokko_message", { p_device: TAB, p_class: "MATHS3E-A", p_id: comm.id });
  assert.equal(full.attachments[0].dataUrl.length, big.dataUrl.length);
});

test("reprise de l'ancien serveur : classes, tablettes, messages, lectures, comptes ; rejouable", async () => {
  const t = await setup();
  const salt = randomBytes(16).toString("hex");
  const accounts = [{ id: "t-abc", login: "Diallo", display_name: "M. Diallo", password_hash: scryptSync("secret-123", salt, 64).toString("hex"), salt }];
  const classes = [{
    classId: "ANCIENNE", name: "Ancienne", teacherId: "t-abc",
    students: [{ deviceId: "dev-AB12CD34", displayName: "Awa", enrolledAt: 1 }],
    communications: [{ id: "comm-1", createdAt: 2, type: "pdf", title: "Vieux cours", teacherName: "M. Diallo", attachment: PDF,
      readBy: [{ deviceId: TAB, displayName: "Awa", seenAt: 3 }], targetDeviceIds: null }],
  }];
  const run = () => t.db.query<{ v: any }>("select jokko_import($1, $2) v", [JSON.stringify(classes), JSON.stringify(accounts)]);
  assert.deepEqual((await run()).rows[0].v, { classes: 1, messages: 1, accounts: 1 });
  assert.deepEqual((await run()).rows[0].v, { classes: 0, messages: 0, accounts: 0 });
  const inbox = await t.call(null, "jokko_inbox", { p_device: TAB });
  assert.equal(inbox.communications[0].title, "Vieux cours");
  assert.equal(inbox.communications[0].id, "comm-1");

  // Ancien compte : même mot de passe qu'avant, jeton de 24 h, ses seules classes.
  const login = (body: unknown) => handleLogin(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), {
    find: (l) => t.service("jokko_account_for_login", [l]),
    failed: (l) => t.service("jokko_login_failed", [l]),
    open: (a, h) => t.service("jokko_open_session", [a, h]),
    log: () => {},
  });
  assert.equal((await login({ login: "diallo", password: "faux" })).status, 401);
  assert.equal((await login({ login: "inconnu", password: "faux" })).status, 401);
  assert.equal((await login({})).status, 400);
  const ok = await login({ login: " DIALLO ", password: "secret-123" });
  assert.equal(ok.status, 200);
  const { token, teacher } = await ok.json();
  assert.equal(teacher.displayName, "M. Diallo");
  assert.equal((await t.call(null, "jokko_class", { p_class: "ANCIENNE", p_session: token })).communications[0].readBy.length, 1);
  const sent = await t.call(null, "jokko_send", { p_class: "ANCIENNE", p_payload: { title: "Suite" }, p_session: token });
  assert.equal(sent.teacherName, "M. Diallo");
  await t.db.exec("update jokko_sessions set expires_at = now() - interval '1 minute'");
  await assert.rejects(t.call(null, "jokko_classes_list", { p_session: token }), /no_session/);

  for (let i = 0; i < 10; i += 1) await login({ login: "diallo", password: "faux" });
  assert.equal((await login({ login: "diallo", password: "secret-123" })).status, 429);
});

test("connaître le code ne suffit pas : l'inscription est liée à la tablette", async () => {
  const t = await withRoom();
  const comm = await send(t);
  // Même code, identifiant différent : ce qu'un camarade ou un curieux peut fabriquer.
  const faux = "dev-ab12cd34-ffff-4fff-8fff-ffffffffffff";
  for (const device of ["dev-AB12CD34", "dev-ab12cd34"]) {
    assert.equal((await t.call(null, "jokko_inbox", { p_device: device })).enrolled, false, device);
  }
  assert.equal((await t.call(null, "jokko_inbox", { p_device: TAB })).communications.length, 1);
  assert.equal((await t.call(null, "jokko_inbox", { p_device: faux })).enrolled, false);
  await assert.rejects(t.call(null, "jokko_message", { p_device: faux, p_class: "MATHS3E-A", p_id: comm.id }), /not_found/);
  await t.call(null, "jokko_seen", { p_device: TAB, p_class: "MATHS3E-A", p_id: comm.id, p_name: "Awa" });
  // Le professeur ne reçoit jamais l'identifiant complet.
  assert.doesNotMatch(JSON.stringify(await t.call(PROF, "jokko_class", { p_class: "MATHS3E-A" })), /ab12cd34-0000/i);

  // Une autre classe inscrit le même code : seule la tablette déjà liée y entre.
  await t.call(COLLEGUE, "jokko_class_create", { p_class: "SVT", p_name: "SVT" });
  await t.call(COLLEGUE, "jokko_enroll", { p_class: "SVT", p_device: "AB12CD34", p_name: "Awa" });
  assert.equal((await t.call(null, "jokko_inbox", { p_device: faux })).enrolled, false);
  assert.deepEqual((await t.call(null, "jokko_inbox", { p_device: TAB })).classIds.sort(), ["MATHS3E-A", "SVT"]);

  // Liée par erreur à une autre : le professeur réinscrit le code, la bonne tablette reprend.
  await t.call(PROF, "jokko_class_create", { p_class: "ERREUR", p_name: "E" });
  await t.call(PROF, "jokko_enroll", { p_class: "ERREUR", p_device: "EEEE1111", p_name: "x" });
  const premier = "dev-eeee1111-1111-4111-8111-111111111111";
  const bon = "dev-eeee1111-2222-4222-8222-222222222222";
  assert.equal((await t.call(null, "jokko_inbox", { p_device: premier })).enrolled, true);
  assert.equal((await t.call(null, "jokko_inbox", { p_device: bon })).enrolled, false);
  await t.call(PROF, "jokko_enroll", { p_class: "ERREUR", p_device: "EEEE1111", p_name: "x" });
  assert.equal((await t.call(null, "jokko_inbox", { p_device: bon })).enrolled, true);
  assert.equal((await t.call(null, "jokko_inbox", { p_device: premier })).enrolled, false);
});

test("élèves connectés : toute la classe, un ou plusieurs ; lu, pièces jointes, retrait, classe archivée", async () => {
  const t = await setup();
  const AUTRE = id(5);
  await t.db.query("insert into auth.users values ($1,'u5@test.sn',$2)", [AUTRE, { full_name: "Modou" }]);
  await t.db.query("insert into account_roles (user_id, role) values ($1,'student')", [AUTRE]);
  const klass = await t.call(PROF, "teacher_save_class", { p_sync_id: "MATHS", p_name: "Maths 3e", p_level: "3e", p_series: null });
  await t.call(PROF, "jokko_class_create", { p_class: "MATHS", p_name: "Maths 3e" });
  await t.call(PROF, "jokko_enroll", { p_class: "MATHS", p_device: "AB12CD34", p_name: "Tablette" });
  const [{ id: uuid }] = await t.call(PROF, "teacher_classes");
  assert.deepEqual(await t.call(ELEVE, "my_class_messages"), []);
  for (const u of [ELEVE, AUTRE]) await t.call(u, "join_class", { p_code: klass.join_code });
  const say = (title: string, users?: string[]) => t.call(PROF, users ? "jokko_send_to" : "jokko_send",
    { p_class: "MATHS", p_payload: { title, body: "b", attachments: [PDF] }, ...(users ? { p_users: users } : {}) });
  const titles = async (u: string) => (await t.call(u, "my_class_messages")).map((m: any) => m.title).sort();
  const all = await say("Tous");
  assert.deepEqual(await titles(ELEVE), []); // demande en attente : rien
  await t.call(PROF, "teacher_decide_join", { p_class: uuid, p_user: ELEVE, p_accept: true });
  await t.call(PROF, "teacher_decide_join", { p_class: uuid, p_user: AUTRE, p_accept: true });
  assert.deepEqual(await titles(ELEVE), ["Tous"]);

  const one = await say("Un", [ELEVE]);
  await say("Deux", [ELEVE, AUTRE]);
  await t.call(PROF, "jokko_send", { p_class: "MATHS", p_payload: { title: "Tablette", targetDeviceIds: ["AB12CD34"] } });
  assert.deepEqual(await titles(ELEVE), ["Deux", "Tous", "Un"]);
  assert.deepEqual(await titles(AUTRE), ["Deux", "Tous"]);
  // Un message personnel ne part pas vers les tablettes de la classe.
  assert.deepEqual((await t.call(null, "jokko_inbox", { p_device: TAB })).communications.map((m: any) => m.title).sort(), ["Tablette", "Tous"]);
  await assert.rejects(t.call(null, "jokko_message", { p_device: TAB, p_class: "MATHS", p_id: one.id }), /not_found/);
  for (const bad of [[], [PROF], [COLLEGUE], [ELEVE, ATTENTE]]) await assert.rejects(say("x", bad), /bad_students/);

  const list = await t.call(ELEVE, "my_class_messages");
  assert.doesNotMatch(JSON.stringify(list), /targetUserIds|base64/);
  assert.equal(list.find((m: any) => m.title === "Un").personal, true);
  assert.equal((await t.call(ELEVE, "my_class_message", { p_id: one.id })).attachments[0].dataUrl, PDF.dataUrl);
  await assert.rejects(t.call(AUTRE, "my_class_message", { p_id: one.id }), /not_found/);
  await t.call(ELEVE, "my_class_message_seen", { p_id: all.id });
  await t.call(ELEVE, "my_class_message_seen", { p_id: all.id });
  assert.equal((await t.call(ELEVE, "my_class_messages")).find((m: any) => m.id === all.id).seen, true);
  assert.deepEqual((await t.call(PROF, "jokko_class", { p_class: "MATHS" })).communications.find((m: any) => m.id === all.id).readBy.map((r: any) => r.displayName), ["Awa"]);

  await t.call(PROF, "jokko_message_delete", { p_class: "MATHS", p_id: all.id });
  assert.deepEqual(await titles(AUTRE), ["Deux"]);
  await t.call(PROF, "teacher_remove_member", { p_class: uuid, p_user: AUTRE });
  assert.deepEqual(await titles(AUTRE), []);
  await t.call(PROF, "teacher_delete_class", { p_sync_id: "MATHS" });
  assert.deepEqual(await titles(ELEVE), []);
});

test("même code pris par un autre enseignant : ses messages n'arrivent pas à ma classe", async () => {
  const t = await setup();
  const klass = await t.call(PROF, "teacher_save_class", { p_sync_id: "SVT", p_name: "SVT", p_level: null, p_series: null });
  await t.call(ELEVE, "join_class", { p_code: klass.join_code });
  const [{ id: uuid }] = await t.call(PROF, "teacher_classes");
  await t.call(PROF, "teacher_decide_join", { p_class: uuid, p_user: ELEVE, p_accept: true });
  await t.call(COLLEGUE, "jokko_class_create", { p_class: "SVT", p_name: "Autre" });
  await t.call(COLLEGUE, "jokko_send", { p_class: "SVT", p_payload: { title: "Intrus" } });
  assert.deepEqual(await t.call(ELEVE, "my_class_messages"), []);
});
