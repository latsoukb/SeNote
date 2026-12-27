// Messagerie : les vrais fichiers SQL dans un Postgres embarqué, avec la RLS appliquée.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [AWA, MODOU, FATOU, INTRUS, PROF] = [id(1), id(2), id(3), id(4), id(5)];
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
    create table storage.objects (bucket_id text, name text, created_at timestamptz not null default now(), unique (bucket_id, name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select, insert, delete on storage.objects to authenticated;
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    create schema net;
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql as $$ select 1::bigint $$;
    create schema cron;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(n text, s text, c text) returns bigint language sql as
      $$ insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = s returning 1::bigint $$;
    create publication supabase_realtime;`);
  for (const f of ["friends.sql", "collab.sql", "push.sql", "notify.sql", "roles.sql", "devoirs.sql", "chat.sql", "chat.sql"]) {
    await db.exec(sql(f));
  }
  for (const [u, name] of [[AWA, "Awa Diop"], [MODOU, "Modou Fall"], [FATOU, "Fatou Sy"], [INTRUS, "Intrus"], [PROF, "Mme Sow"]]) {
    await db.exec(`insert into auth.users values ('${u}', '${u.slice(-1)}@test.sn', '{"full_name":"${name}"}')`);
  }
  const as = (u: string) => db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);
  const root = () => db.exec("reset role; set test.uid = ''");
  const q = async <T = any>(s: string, p: unknown[] = []) => (await db.query<T>(s, p)).rows;
  const one = async (s: string, p: unknown[] = []) => Object.values((await q<any>(s, p))[0] ?? {})[0] as any;
  const fails = (s: string, re: RegExp) => assert.rejects(db.query(s), re, s);
  for (const [u, name] of [[AWA, "Awa Diop"], [MODOU, "Modou Fall"], [FATOU, "Fatou Sy"], [INTRUS, "Intrus"]]) {
    await as(u);
    await q(`select ensure_my_profile($1)`, [name]);
  }
  const befriend = async (a: string, b: string) => {
    await as(a);
    await q(`select send_request('${b}')`);
    await as(b);
    await q(`select send_request('${a}')`);
  };
  await befriend(AWA, MODOU);
  await befriend(AWA, FATOU);
  return { db, as, root, q, one, fails, befriend };
}

test("nom choisi : gardé à la reconnexion, visible des amis, sans e-mail ni caractères invisibles", async () => {
  const { as, q, one, fails } = await setup();
  await as(AWA);
  assert.equal(await one(`select my_display_name()`), null);
  assert.equal(await one(`select set_display_name($1)`, ["  Awa\u202E   la  Lionne\u200B "]), "Awa la Lionne");
  await q(`select ensure_my_profile('Awa Diop')`);
  await as(MODOU);
  const names = (await q(`select display_name from list_friends()`)).map((r) => r.display_name);
  assert.deepEqual(names, ["Awa la Lionne"]);
  await as(AWA);
  await fails(`select set_display_name('a')`, /invalid_name/);
  await fails(`select set_display_name('awa@test.sn')`, /invalid_name/);
  await fails(`select set_display_name('\u200B\u200B\u200B')`, /invalid_name/);
  await fails(`update display_names set name = 'x'`, /permission denied/);
  for (const n of ["Deux", "Trois", "Quatre", "Cinq"]) await q(`select set_display_name('${n}')`);
  await fails(`select set_display_name('Six')`, /rate_limited/);
  await as(INTRUS);
  await q(`select ensure_my_profile('intrus@test.sn')`);
  assert.equal(await one(`select display_name from public_profiles where id = '${INTRUS}'`), "Utilisateur");
});

test("nom choisi à l'école : classe et copies suivent, sans créer de profil trouvable", async () => {
  const { as, root, q, one } = await setup();
  await as(PROF);
  await q(`select set_display_name('Madame Sow')`);
  await root();
  assert.equal(await one(`select count(*)::int from public_profiles where id = '${PROF}'`), 0);
  await as(PROF);
  await q(`select choose_role('teacher')`);
  await root();
  await q(`select approve_teacher('5@test.sn')`);
  await as(PROF);
  const code = (await one(`select teacher_save_class('CLS', '3e A', '3e', null)`)).join_code;
  await as(AWA);
  await q(`select set_display_name('Awa D.')`);
  await q(`select choose_role('student')`);
  await q(`select join_class('${code}')`);
  await as(PROF);
  for (const k of await one(`select teacher_classes()`)) for (const r of k.requests) await one(`select teacher_decide_join('${k.id}', '${r.user_id}', true)`);
  assert.equal((await one(`select teacher_classes()`))[0].members[0].name, "Awa D.");
  await as(AWA);
  await q(`select set_display_name('Awa Diop 3e A')`);
  await as(PROF);
  assert.equal((await one(`select teacher_classes()`))[0].members[0].name, "Awa Diop 3e A");
});

test("message à un ami : un seul même renvoyé, distribué puis lu, personne d'autre ne lit", async () => {
  const { as, q, one, fails } = await setup();
  const c = id(9);
  await as(AWA);
  const first = await one(`select (send_chat('${MODOU}', 'Nanga def ?', '${c}')).id`);
  assert.equal(await one(`select (send_chat('${MODOU}', 'Nanga def ?', '${c}')).id`), first);
  await fails(`select send_chat('${INTRUS}', 'yo', '${id(8)}')`, /not_allowed/);
  await as(MODOU);
  await q(`select mark_delivered()`);
  await as(AWA);
  let [m] = await q(`select delivered_at, read_at from messages`);
  assert.ok(m.delivered_at && !m.read_at);
  await as(MODOU);
  await q(`select mark_read('${AWA}')`);
  await as(AWA);
  [m] = await q(`select read_at from messages`);
  assert.ok(m.read_at);
  await as(INTRUS);
  assert.equal((await q(`select * from messages`)).length, 0);
  assert.equal((await q(`select * from search_messages('Nanga')`)).length, 0);
  await as(MODOU);
  assert.equal((await q(`select * from search_messages('nanga')`)).length, 1);
  assert.equal((await q(`select * from search_messages('%%')`)).length, 0);
});

test("présence : amis seulement, et réciproque", async () => {
  const { as, q } = await setup();
  await as(MODOU);
  await q(`select ping_presence()`);
  await as(AWA);
  assert.deepEqual((await q(`select user_id, online from friends_presence()`)).map((r) => [r.user_id, r.online]), [[MODOU, true]]);
  await as(INTRUS);
  assert.equal((await q(`select * from friends_presence()`)).length, 0);
  await as(MODOU);
  await q(`select ping_presence(true)`);
  await as(AWA);
  assert.equal((await q(`select online from friends_presence()`))[0].online, false);
  await q(`select set_presence_visible(false)`);
  assert.equal((await q(`select * from friends_presence()`)).length, 0);
});

test("groupe : créé avec ses amis, fermé aux autres, responsable seul maître, historique non transmis", async () => {
  const { as, root, q, one, fails, befriend } = await setup();
  await as(AWA);
  await fails(`select create_group('Maths', array['${INTRUS}']::uuid[])`, /not_allowed/);
  await fails(`select create_group('   ', array['${MODOU}']::uuid[])`, /invalid_name/);
  assert.equal((await q(`select * from list_groups()`)).length, 0);
  const g = await one(`select create_group('Maths 3e', array['${MODOU}']::uuid[])`);
  await new Promise((r) => setTimeout(r, 5)); // l'horloge du Postgres embarqué compte en millisecondes
  await q(`select send_group_message('${g}', 'Avant Fatou', '${id(9)}')`);
  await q(`select send_group_message('${g}', 'Avant Fatou', '${id(9)}')`);
  assert.equal((await q(`select * from chat_group_messages`)).length, 1);

  await as(INTRUS);
  for (const t of ["chat_groups", "chat_group_members", "chat_group_messages"]) assert.equal((await q(`select * from ${t}`)).length, 0, t);
  assert.equal((await q(`select * from group_members('${g}')`)).length, 0);
  await fails(`select send_group_message('${g}', 'salut', null)`, /not_in_group/);
  await fails(`select add_group_members('${g}', array['${INTRUS}']::uuid[])`, /not_allowed/);
  await fails(`insert into chat_group_members (group_id, user_id) values ('${g}', '${INTRUS}')`, /permission denied/);
  await fails(`select _add_members('${g}', array['${INTRUS}']::uuid[])`, /permission denied/);

  await as(MODOU);
  assert.equal((await q(`select * from list_groups()`))[0].unread, 1);
  await q(`select mark_group_read('${g}')`);
  assert.equal((await q(`select * from list_groups()`))[0].unread, 0);
  await fails(`select rename_group('${g}', 'Pirate')`, /not_allowed/);
  await fails(`select remove_group_member('${g}', '${AWA}')`, /not_allowed/);

  await as(AWA);
  await q(`select add_group_members('${g}', array['${FATOU}']::uuid[])`);
  await as(FATOU);
  assert.equal((await q(`select * from chat_group_messages`)).length, 0);
  assert.equal((await q(`select * from search_messages('Avant')`)).length, 0);
  assert.equal((await q(`select * from list_groups()`))[0].last_body, null);
  // Fatou et Modou ne sont pas amis : ils se voient dans le groupe, sans e-mail ni code d'ami.
  assert.deepEqual((await q(`select display_name from group_members('${g}')`)).map((r) => r.display_name), ["Awa Diop", "Fatou Sy", "Modou Fall"]);

  await as(AWA);
  await q(`select remove_group_member('${g}', '${FATOU}')`);
  await as(FATOU);
  assert.equal((await q(`select * from chat_group_messages`)).length, 0);
  await fails(`select send_group_message('${g}', 'encore', null)`, /not_in_group/);

  await as(AWA);
  await q(`select leave_group('${g}')`);
  await as(MODOU);
  assert.equal((await q(`select is_owner from list_groups()`))[0].is_owner, true);
  await q(`select leave_group('${g}')`);
  await root();
  assert.equal(await one(`select count(*)::int from chat_groups`), 0);
  assert.equal(await one(`select count(*)::int from chat_group_messages`), 0);
});

test("groupe : une notification par membre abonné, au nom de l'expéditeur", async () => {
  const { as, root, q, one } = await setup();
  await as(MODOU);
  await q(`select save_push_subscription('https://fcm.googleapis.com/fcm/send/m', '${"B".repeat(87)}', '${"a".repeat(22)}')`);
  await as(AWA);
  const g = await one(`select create_group('Maths', array['${MODOU}','${FATOU}']::uuid[])`);
  await q(`select send_group_message('${g}', 'Devoir lundi', null)`);
  await root();
  const rows = await q(`select user_id, type, title, body, url from push_outbox where type = 'group'`);
  assert.deepEqual(rows, [{ user_id: MODOU, type: "group", title: "Maths", body: "Awa Diop : Devoir lundi", url: `view=friends&group=${g}` }]);
});

const FILE = (u: string, n: number, ext = "jpg") => `${u}/00000000-0000-4000-9000-00000000000${n}.${ext}`;

test("photo et vocal : dépôt dans son dossier, lus par les deux, refusés aux autres", async () => {
  const { as, q, one, fails } = await setup();
  await as(AWA);
  const photo = FILE(AWA, 1);
  await fails(`select send_chat('${MODOU}', '', '${id(7)}', '{"kind":"image","path":"${photo}"}')`, /file_missing/);
  await q(`insert into storage.objects (bucket_id, name) values ('chat-media', '${photo}')`);
  await fails(`insert into storage.objects (bucket_id, name) values ('chat-media', '${FILE(MODOU, 1)}')`, /row-level security/);
  await fails(`insert into storage.objects (bucket_id, name) values ('chat-media', '${AWA}/virus.exe')`, /row-level security/);
  await fails(`select send_chat('${MODOU}', '', '${id(7)}', '{"kind":"voice","path":"${photo}"}')`, /file_missing/);
  await fails(`select send_chat('${MODOU}', '', '${id(7)}', '{"kind":"deleted","path":"${photo}"}')`, /invalid_message/);
  const [m] = await q(`select * from send_chat('${MODOU}', '', '${id(7)}', '{"kind":"image","path":"${photo}","w":800,"h":99999}')`);
  assert.deepEqual([m.body, m.kind, m.media_w, m.media_h], ["Photo", "image", 800, 4000]);
  assert.equal((await q(`select * from send_chat('${MODOU}', '', '${id(7)}', '{"kind":"image","path":"${photo}"}')`))[0].id, m.id, "renvoi sans doublon");
  const voice = FILE(AWA, 2, "webm");
  await q(`insert into storage.objects (bucket_id, name) values ('chat-media', '${voice}')`);
  const [v] = await q(`select * from send_chat('${MODOU}', 'ignoré', '${id(8)}', '{"kind":"voice","path":"${voice}","seconds":12.4}')`);
  assert.deepEqual([v.body, v.media_seconds], ["Message vocal", 12]);
  await as(MODOU);
  assert.equal(await one(`select count(*)::int from storage.objects`), 2);
  assert.equal(await one(`select last_body from list_conversations()`), "Message vocal");
  await fails(`select send_chat('${AWA}', '', '${id(9)}', '{"kind":"image","path":"${photo}"}')`, /file_missing/);
  for (const u of [FATOU, INTRUS]) {
    await as(u);
    assert.equal(await one(`select count(*)::int from storage.objects`), 0);
  }
});

test("réponse : seulement à un message de la même discussion ; ancienne application acceptée", async () => {
  const { as, q } = await setup();
  await as(AWA);
  const [a] = await q(`select * from send_chat('${MODOU}', 'Bonjour', '${id(1)}')`);
  assert.equal(a.kind, "text");
  await as(MODOU);
  const reply = async (to: string, target: string, c: number) =>
    (await q(`select reply_to from send_chat('${to}', 'Oui', '${id(c)}', '{"reply_to":"${target}"}')`))[0].reply_to;
  assert.equal(await reply(AWA, a.id, 2), a.id);
  await as(FATOU);
  assert.equal(await reply(AWA, a.id, 3), null);
});

test("suppression : par l'auteur seul, texte et fichier disparaissent pour tous", async () => {
  const { as, root, q, one, fails } = await setup();
  await as(AWA);
  const g = await one(`select create_group('Devoirs', array['${MODOU}']::uuid[])`);
  const photo = FILE(AWA, 3);
  await q(`insert into storage.objects (bucket_id, name) values ('chat-media', '${photo}')`);
  const [m] = await q(`select * from send_group_message('${g}', 'Mon secret', '${id(4)}', '{"kind":"image","path":"${photo}"}')`);
  const [d] = await q(`select * from send_chat('${MODOU}', 'Autre secret', '${id(5)}')`);
  await as(MODOU);
  assert.equal(await one(`select count(*)::int from storage.objects`), 1);
  await fails(`select delete_chat_message('${m.id}', true)`, /not_allowed/);
  await fails(`select delete_chat_message('${d.id}', false)`, /not_allowed/);
  await as(AWA);
  assert.equal(await one(`select delete_chat_message('${m.id}', true)`), photo);
  assert.equal(await one(`select delete_chat_message('${d.id}', false)`), null);
  await as(MODOU);
  assert.equal(await one(`select count(*)::int from storage.objects`), 0);
  assert.equal(await one(`select body from chat_group_messages`), "Message supprimé");
  assert.equal(await one(`select count(*)::int from search_messages('secret')`), 0);
  assert.equal(await one(`select count(*)::int from search_messages('supprimé')`), 0);
  await root();
  assert.ok(await one(`select pushed_at from messages where id = '${d.id}'`), "aucune notification après suppression");
});

test("groupe : un nouveau membre ne voit pas les photos d'avant ; ménage des fichiers", async () => {
  const { as, root, q, one } = await setup();
  await as(AWA);
  const g = await one(`select create_group('Devoirs', array['${MODOU}']::uuid[])`);
  for (const n of [1, 2, 3]) await q(`insert into storage.objects (bucket_id, name) values ('chat-media', '${FILE(AWA, n)}')`);
  await q(`select send_group_message('${g}', '', '${id(4)}', '{"kind":"image","path":"${FILE(AWA, 1)}"}')`);
  await q(`select send_group_message('${g}', '', '${id(5)}', '{"kind":"image","path":"${FILE(AWA, 2)}"}')`);
  await new Promise((r) => setTimeout(r, 5)); // l'horloge du Postgres embarqué compte en millisecondes
  await q(`select add_group_members('${g}', array['${FATOU}']::uuid[])`);
  await as(FATOU);
  assert.equal(await one(`select count(*)::int from storage.objects`), 0);
  await root();
  await q(`update storage.objects set created_at = now() - interval '2 days' where name in ('${FILE(AWA, 1)}', '${FILE(AWA, 3)}')`);
  await q(`update storage.objects set created_at = now() - interval '91 days' where name = '${FILE(AWA, 2)}'`);
  await as(AWA);
  assert.deepEqual((await q(`select * from chat_media_to_clean() as n order by n`)).map((r) => r.n), [FILE(AWA, 2), FILE(AWA, 3)]);
  await as(MODOU);
  assert.equal((await q(`select * from chat_media_to_clean()`)).length, 0);
});
