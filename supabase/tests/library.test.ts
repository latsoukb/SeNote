// Publication par les utilisateurs : vrai fichier SQL, Postgres embarqué.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [ME, OTHER, THIRD, FOURTH] = [id(1), id(2), id(3), id(4)];
const pdf = (c: string) => `${c.repeat(8)}-0000-4000-8000-000000000000.pdf`;

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text, owner_id text default nullif(current_setting('test.uid', true), ''), created_at timestamptz not null default now());
    alter table storage.objects enable row level security;
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    grant usage on schema auth, public, storage to anon, authenticated;
    grant select, insert on storage.objects to authenticated;
    grant execute on function auth.uid() to anon, authenticated;`);
  const file = readFileSync(new URL("../library.sql", import.meta.url), "utf8");
  await db.exec(file);
  await db.exec(file); // rejouable
  for (const u of [ME, OTHER, THIRD, FOURTH]) await db.exec(`insert into auth.users values ('${u}')`);
  const as = (u: string) => db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);
  const upload = (path: string) => db.query(`insert into storage.objects (bucket_id, name) values ('library', $1)`, [path]);
  const send = async (path: string) =>
    (await db.query<{ library_submit: string }>(
      `select library_submit('Devoir de maths','bfem','maths',2025,'sujet','mon cours','oeuvre-auteur',$1,1000)`, [path])).rows[0].library_submit;
  const submit = async (path: string) => {
    await upload(path);
    return send(path);
  };
  const visible = async () => (await db.query<{ id: string; status: string }>("select id, status from library_submissions")).rows;
  const publish = async (docId: string) => {
    await db.exec("reset role");
    await db.query("update library_submissions set status='published' where id=$1", [docId]);
  };
  return { db, as, upload, send, submit, visible, publish };
}

test("un document en attente n'est visible que de son auteur ; publié, de tous les connectés", async () => {
  const { db, as, submit, visible, publish } = await setup();
  await as(ME);
  const doc = await submit(pdf("a"));
  assert.equal((await visible())[0].status, "pending");
  await as(OTHER);
  assert.equal((await visible()).length, 0);
  await publish(doc);
  await as(OTHER);
  assert.equal((await visible()).length, 1);
  await db.exec("reset role; set role anon");
  await assert.rejects(visible(), /permission denied/);
});

test("personne n'écrit directement : ni publication forcée, ni fichier d'un autre", async () => {
  const { db, as, upload, send, submit } = await setup();
  await as(ME);
  await submit(pdf("a"));
  await assert.rejects(db.query("update library_submissions set status='published'"), /permission denied/);
  await assert.rejects(upload(`${ME}/b.pdf`), /row-level security/);
  await assert.rejects(send(pdf("c")), /bad_path/); // jamais déposé
  await upload(pdf("d"));
  await as(OTHER);
  await assert.rejects(send(pdf("d")), /bad_path/); // déposé par un autre
});

test("les autres ne voient jamais qui a publié", async () => {
  const { db, as, submit, publish } = await setup();
  await as(ME);
  const doc = await submit(pdf("a"));
  await publish(doc);
  await as(OTHER);
  await assert.rejects(db.query("select user_id from library_submissions"), /permission denied/);
  await assert.rejects(db.query("select * from library_submissions"), /permission denied/);
  assert.equal((await db.query("select * from library_mine()")).rows.length, 0);
  const row = (await db.query("select id, titre, file_path, status from library_submissions")).rows[0];
  assert.ok(!JSON.stringify(row).includes(ME));
  await as(ME);
  assert.deepEqual((await db.query("select * from library_mine()")).rows, [{ library_mine: doc }]);
});

test("le fichier ne se lit par les autres qu'une fois publié", async () => {
  const { db, as, submit, publish } = await setup();
  await as(ME);
  const doc = await submit(pdf("a"));
  assert.equal((await db.query("select name from storage.objects")).rows.length, 1);
  await as(OTHER);
  assert.equal((await db.query("select name from storage.objects")).rows.length, 0);
  await publish(doc);
  await as(OTHER);
  assert.equal((await db.query("select name from storage.objects")).rows.length, 1);
});

test("trois signalements de trois personnes retirent le document en attendant une vérification", async () => {
  const { db, as, submit, visible, publish } = await setup();
  await as(ME);
  const doc = await submit(pdf("a"));
  await publish(doc);
  const report = async (u: string) => {
    await as(u);
    await db.query("select library_report($1,'faux corrigé')", [doc]);
  };
  await report(OTHER);
  await report(OTHER);
  await report(THIRD);
  assert.equal((await visible()).length, 1);
  await report(FOURTH);
  assert.equal((await visible()).length, 0);
  await as(ME);
  assert.equal((await visible())[0].status, "review");
});

test("l'auteur retire son document, pas un autre ; cinq envois par jour", async () => {
  const { db, as, send, submit, visible, publish } = await setup();
  await as(ME);
  const doc = await submit(pdf("a"));
  await publish(doc);
  await as(OTHER);
  await db.query("select library_withdraw($1)", [doc]);
  assert.equal((await visible()).length, 1);
  await as(ME);
  await db.query("select library_withdraw($1)", [doc]);
  assert.equal((await visible())[0].status, "removed");
  for (const f of ["b", "c", "d", "e"]) await submit(pdf(f));
  // Au-delà : le fichier lui-même est refusé, aucun PDF ne reste sans fiche.
  await assert.rejects(submit(pdf("f")), /row-level security/);
  assert.equal((await db.query("select 1 from storage.objects")).rows.length, 5);
  await assert.rejects(send(pdf("e")), /daily_limit|unique/);
  await as(OTHER);
  await submit(pdf("f"));
});

test("essais ratés : dix fichiers par jour au plus, même sans fiche", async () => {
  const { as, upload } = await setup();
  await as(ME);
  for (let i = 0; i < 10; i += 1) await upload(`0000000${i}-0000-4000-8000-000000000000.pdf`);
  await assert.rejects(upload(pdf("a")), /row-level security/);
});
