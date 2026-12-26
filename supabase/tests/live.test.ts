// Droits du canal « cahier partagé » : présence pour tout membre, diffusion en direct pour les seuls rédacteurs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [OWNER, EDITOR, VIEWER, STRANGER] = [id(1), id(2), id(3), id(4)];
const sql = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8").replace(/create extension[^;]*;/g, "");

test("un lecteur ne peut pas diffuser ; un inconnu ne peut rien", async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
    create table storage.objects (bucket_id text, name text);
    alter table storage.objects enable row level security;
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    create schema realtime;
    create table realtime.messages (extension text);
    alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql as $$ select current_setting('test.topic', true) $$;
    grant usage on schema realtime to authenticated;
    grant insert on realtime.messages to authenticated;`);
  for (const f of ["friends.sql", "collab.sql", "collab.sql"]) await db.exec(sql(f));
  for (const u of [OWNER, EDITOR, VIEWER, STRANGER]) await db.exec(`insert into auth.users values ('${u}','x${u}@test.sn')`);
  await db.exec(`set test.uid = '${OWNER}'; set role authenticated`);
  const nb = (await db.query<{ i: string }>(`select collab_create('Maths', null, '{}'::jsonb) i`)).rows[0].i;
  await db.exec(`reset role; insert into collab_members (notebook_id, user_id, role) values ('${nb}','${EDITOR}','editor'), ('${nb}','${VIEWER}','viewer')`);
  const can = async (u: string, extension: string) => {
    await db.exec(`reset role; set test.uid = '${u}'; set test.topic = 'collab:${nb}'; set role authenticated`);
    return db.query(`insert into realtime.messages values ($1)`, [extension]).then(() => true, () => false);
  };
  for (const [u, presence, broadcast] of [[OWNER, true, true], [EDITOR, true, true], [VIEWER, true, false], [STRANGER, false, false]] as const) {
    assert.deepEqual([await can(u, "presence"), await can(u, "broadcast")], [presence, broadcast], u);
  }
});
