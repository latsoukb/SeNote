// Offres : passage mensuel → annuel, couronnes entre amis. Vrais fichiers SQL, Postgres embarqué.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [ME, FRIEND, STRANGER, BLOCKED] = [id(1), id(2), id(3), id(4)];
const sql = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    -- Doublures des fonctions de friends.sql (le script complet exige Storage et Realtime).
    create table friends (a uuid, b uuid, blocked boolean);
    create function public._are_friends(x uuid, y uuid) returns boolean language sql as
      $$ select exists (select 1 from public.friends where (a=x and b=y) or (a=y and b=x)) $$;
    create function public._is_blocked(x uuid, y uuid) returns boolean language sql as
      $$ select exists (select 1 from public.friends where blocked and ((a=x and b=y) or (a=y and b=x))) $$;`);
  for (const f of ["profiles.sql", "payments.sql", "premium-tiers.sql", "premium-tiers.sql"]) await db.exec(sql(f));
  for (const u of [ME, FRIEND, STRANGER, BLOCKED]) await db.exec(`insert into auth.users values ('${u}','x@test.sn')`);
  const set = (u: string, plan: string, days: number | null) =>
    db.query(`insert into profiles (id, plan, premium_until) values ($1,$2, now() + make_interval(days => $3))
              on conflict (id) do update set plan = $2, premium_until = now() + make_interval(days => $3)`, [u, plan, days]);
  const one = async <T>(q: string, p: unknown[] = []) => (await db.query<T>(q, p)).rows[0];
  return { db, set, one };
}

test("un mensuel actif qui paie l'annuel devient annuel ; un annuel n'est pas rétrogradé", async () => {
  const { set, one } = await setup();
  const buy = async (plan: string, amount: number) => {
    const { reference } = await one<{ reference: string }>(
      `insert into payments (user_id,plan,amount_xof,provider) values ($1,$2,$3,'geniuspay') returning reference`, [ME, plan, amount]);
    await one(`select apply_payment_event($1,'geniuspay',$1,'succeeded',$2)`, [reference, amount]);
    return one<{ plan: string; days: number }>(
      `select plan, extract(day from premium_until - now())::int days from profiles where id=$1`, [ME]);
  };
  await set(ME, "monthly", 10);
  const up = await buy("yearly", 9900);
  assert.equal(up.plan, "yearly");
  assert.ok(up.days > 370);
  assert.equal((await buy("monthly", 1500)).plan, "yearly");
});

test("couronnes : moi et mes amis actifs seulement", async () => {
  const { db, set, one } = await setup();
  await db.exec(`insert into friends values ('${ME}','${FRIEND}',false), ('${ME}','${BLOCKED}',true)`);
  await set(ME, "monthly", 5);
  await set(FRIEND, "lifetime", null);
  await set(STRANGER, "yearly", 5);
  await set(BLOCKED, "yearly", 5);
  await db.exec(`set test.uid = '${ME}'; set role authenticated`);
  const rows = (await db.query<{ user_id: string; tier: string }>(`select * from friend_tiers() order by user_id`)).rows;
  assert.deepEqual(rows, [{ user_id: ME, tier: "monthly" }, { user_id: FRIEND, tier: "lifetime" }]);
  await db.exec("reset role");
  await set(FRIEND, "yearly", -1);
  await db.exec("set role authenticated");
  assert.equal((await db.query(`select * from friend_tiers()`)).rows.length, 1);
  await db.exec("reset role; set role anon");
  await assert.rejects(one(`select * from friend_tiers()`), /permission denied/);
});
