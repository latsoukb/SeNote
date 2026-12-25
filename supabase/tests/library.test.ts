// Publication par les utilisateurs : vrai fichier SQL, Postgres embarqué.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [ME, OTHER, THIRD, FOURTH] = [id(1), id(2), id(3), id(4)];

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text);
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
  const submit = async (path: string) =>
    (await db.query<{ library_submit: string }>(
      `select library_submit('Devoir de maths','bfem','maths',2025,'sujet','mon cours','oeuvre-auteur',$1,1000)`, [path])).rows[0].library_submit;
  const visible = async () => (await db.query<{ id: string; status: string }>("select id, status from library_submissions")).rows;
  const publish = async (docId: string) => {
    await db.exec("reset role");
    await db.query("update library_submissions set status='published' where id=$1", [docId]);
  };
  return { db, as, submit, visible, publish };
}

test("un document en attente n'est visible que de son auteur ; publié, de tous les connectés", async () => {
  const { db, as, submit, visible, publish } = await setup();
  await as(ME);
  const doc = await submit(`${ME}/a.pdf`);
  assert.equal((await visible())[0].status, "pending");
  await as(OTHER);
  assert.equal((await visible()).length, 0);
  await publish(doc);
  await as(OTHER);
  assert.equal((await visible()).length, 1);
  await db.exec("reset role; set role anon");
  await assert.rejects(visible(), /permission denied/);
});

test("personne n'écrit directement : ni publication forcée, ni fichier chez un autre", async () => {
  const { db, as, submit } = await setup();
  await as(ME);
  await submit(`${ME}/a.pdf`);
  await assert.rejects(db.query("update library_submissions set status='published'"), /permission denied/);
  await assert.rejects(submit(`${OTHER}/a.pdf`), /bad_path/);
  await assert.rejects(submit(`${ME}/../x.pdf`), /bad_path/);
  await db.query(`insert into storage.objects values ('library', $1)`, [`${ME}/b.pdf`]);
  await assert.rejects(db.query(`insert into storage.objects values ('library', $1)`, [`${OTHER}/b.pdf`]), /row-level security/);
});

test("le fichier ne se lit par les autres qu'une fois publié", async () => {
  const { db, as, submit, publish } = await setup();
  await as(ME);
  const doc = await submit(`${ME}/a.pdf`);
  await db.query(`insert into storage.objects values ('library', $1)`, [`${ME}/a.pdf`]);
  await as(OTHER);
  assert.equal((await db.query("select * from storage.objects")).rows.length, 0);
  await publish(doc);
  await as(OTHER);
  assert.equal((await db.query("select * from storage.objects")).rows.length, 1);
});

test("trois signalements de trois personnes retirent le document en attendant une vérification", async () => {
  const { db, as, submit, visible, publish } = await setup();
  await as(ME);
  const doc = await submit(`${ME}/a.pdf`);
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
  const { db, as, submit, visible, publish } = await setup();
  await as(ME);
  const doc = await submit(`${ME}/a.pdf`);
  await publish(doc);
  await as(OTHER);
  await db.query("select library_withdraw($1)", [doc]);
  assert.equal((await visible()).length, 1);
  await as(ME);
  await db.query("select library_withdraw($1)", [doc]);
  assert.equal((await visible())[0].status, "removed");
  for (const f of ["b", "c", "d", "e"]) await submit(`${ME}/${f}.pdf`);
  await assert.rejects(submit(`${ME}/f.pdf`), /daily_limit/);
});
