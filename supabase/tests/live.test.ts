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

test("une ancienne règle d'accès sans droit d'exécution ne bloque plus les canaux ; canaux perso privés", async () => {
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
    insert into realtime.messages values ('broadcast');
    alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql as $$ select current_setting('test.topic', true) $$;
    grant usage on schema realtime to authenticated;
    grant select, insert on realtime.messages to authenticated;
    -- Comme en production.
    create function public._collab_channel_ok(p_topic text, p_write boolean) returns boolean language sql security definer as $$ select false $$;
    revoke all on function public._collab_channel_ok(text, boolean) from public;
    create policy "collab_channel_read" on realtime.messages for select to authenticated using (public._collab_channel_ok(realtime.topic(), false));`);
  const reads = async (u: string, topic: string) => {
    await db.exec(`reset role; set test.uid = '${u}'; set test.topic = '${topic}'; set role authenticated`);
    return db.query(`select * from realtime.messages`).then((r) => r.rows.length > 0, (e) => e.message);
  };
  await db.exec(`insert into auth.users values ('${OWNER}','a@test.sn'), ('${STRANGER}','b@test.sn')`);
  for (const f of ["friends.sql", "collab.sql"]) await db.exec(sql(f).replace(/  if to_regprocedure[\s\S]*?\n  end if;\n/, ""));
  await db.exec(`set test.uid = '${OWNER}'; set role authenticated`);
  const nb = (await db.query<{ i: string }>(`select collab_create('Maths', null, '{}'::jsonb) i`)).rows[0].i;
  assert.match(String(await reads(OWNER, `collab:${nb}`)), /permission denied/);
  await db.exec(`reset role`);
  await db.exec(sql("collab.sql"));
  assert.equal(await reads(OWNER, `collab:${nb}`), true);
  assert.equal(await reads(STRANGER, `collab:${nb}`), false);
  for (const topic of [`collab-feed:${OWNER}`, `friends:${OWNER}`]) {
    assert.equal(await reads(OWNER, topic), true, topic);
    assert.equal(await reads(STRANGER, topic), false, topic);
  }
});
