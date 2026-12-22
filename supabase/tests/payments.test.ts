// Lancer : cd supabase/tests && npm install && npm test
// Vrais fichiers SQL dans un Postgres embarqué, vraies fonctions de paiement, faux GeniusPay.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { environmentOf, geniusPayClient } from "../functions/_shared/geniuspay.ts";
import type { Environment, GeniusPayment } from "../functions/_shared/geniuspay.ts";
import type { PaymentRow } from "../functions/_shared/reconcile.ts";
import { handleCreatePayment } from "../functions/create-payment/core.ts";
import type { Deps as CreateDeps } from "../functions/create-payment/core.ts";
import { handleVerifyPayment } from "../functions/verify-payment/core.ts";
import { handleWebhook, hmacSha256Hex } from "../functions/webhook-paiement/core.ts";

const SECRET = "whsec_test";
const ALICE = "00000000-0000-4000-8000-00000000000a";
const BOB = "00000000-0000-4000-8000-00000000000b";
const USERS: Record<string, { id: string; email: string }> = {
  "jeton-alice": { id: ALICE, email: "alice@test.sn" },
  "jeton-bob": { id: BOB, email: "bob@test.sn" },
};
const sql = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

async function setup(environment: Environment = "sandbox") {
  const db = new PGlite();
  // Le strict nécessaire de Supabase : rôles, auth.users, auth.uid().
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;`);
  await db.exec(sql("profiles.sql"));
  await db.exec(sql("payments.sql"));
  await db.exec(sql("geniuspay.sql"));
  await db.exec(sql("geniuspay.sql")); // rejouable
  await db.exec(`insert into auth.users values ('${ALICE}','alice@test.sn'), ('${BOB}','bob@test.sn')`);

  const one = async <T>(q: string, p: unknown[] = []) => (await db.query<T>(q, p)).rows[0] ?? null;
  /** Requête faite par une fonction : avec les seuls droits de service_role. */
  const srv = <T>(q: string, p: unknown[] = []) => db.transaction(async (tx) => {
    await tx.exec("set local role service_role");
    return (await tx.query<T>(q, p)).rows[0] ?? null;
  });
  const gateway = new Map<string, GeniusPayment>();
  const sent: Record<string, unknown>[] = [];
  const logs: string[] = [];
  const log = (m: string) => logs.push(m);
  const state = { down: false };

  const getPayment = async (ref: string) => {
    if (state.down) throw new Error("GeniusPay 503");
    const p = gateway.get(ref);
    if (!p) throw new Error("GeniusPay 404 TRANSACTION_NOT_FOUND");
    return structuredClone(p);
  };
  const findPayment = (column: "reference" | "provider_ref", value: string) =>
    srv<PaymentRow>(`select reference, user_id, plan, amount_xof, status, provider_ref
                     from payments where provider = 'geniuspay' and ${column} = $1`, [value]);
  const apply = async (row: PaymentRow, status: string) =>
    (await srv<{ r: any }>(`select apply_payment_event($1,'geniuspay',$2,$3,$4) as r`,
      [row.reference, row.provider_ref, status, row.amount_xof]))!.r;
  const setProviderStatus = async (ref: string, s: string) => {
    await srv(`update payments set provider_status = $2 where reference = $1`, [ref, s]);
  };
  const getUser = async (t: string) => USERS[t] ?? null;

  const createDeps: CreateDeps = {
    environment, appUrl: "https://senote.test/", testEmails: ["alice@test.sn", "bob@test.sn"], getUser, log,
    isLifetime: async (id) => (await srv<{ plan: string }>(`select plan from profiles where id=$1`, [id]))?.plan === "lifetime",
    countRecentPending: async (id) => (await srv<{ n: number }>(
      `select count(*)::int n from payments where user_id=$1 and status='pending' and created_at > now() - interval '1 hour'`, [id]))!.n,
    insertPayment: async (r) => (await srv<{ reference: string }>(
      `insert into payments (user_id,user_email,plan,amount_xof,environment,provider)
       values ($1,$2,$3,$4,$5,'geniuspay') returning reference`,
      [r.user_id, r.user_email, r.plan, r.amount_xof, r.environment]))!.reference,
    setProviderRef: async (ref, p) => { await srv(`update payments set provider_ref=$2 where reference=$1`, [ref, p]); },
    markFailed: async (ref) => { await srv(`update payments set status='failed' where reference=$1 and status='pending'`, [ref]); },
    createPayment: async (body) => {
      if (state.down) throw new Error("GeniusPay 503");
      sent.push(body);
      const reference = `MTX-${sent.length}`;
      const p = {
        reference, amount: body.amount as number, currency: "XOF", status: "pending", environment,
        metadata: body.metadata as Record<string, unknown>, checkout_url: `https://pay.test/${reference}`,
      };
      gateway.set(reference, p);
      return p;
    },
  };

  const post = (body: unknown, token?: string) => new Request("https://f.test/", {
    method: "POST", body: JSON.stringify(body),
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  const create = async (body: unknown, token: string | undefined = "jeton-alice", deps: Partial<CreateDeps> = {}) => {
    const res = await handleCreatePayment(post(body, token), { ...createDeps, ...deps });
    return { status: res.status, body: await res.json() };
  };
  const verify = async (reference: string, token: string | undefined = "jeton-alice") => {
    const res = await handleVerifyPayment(post({ reference }, token), {
      environment, getUser, findPayment, apply, setProviderStatus, getPayment, log,
    });
    return { status: res.status, body: await res.json() };
  };

  /** Notification signée comme le décrit la doc GeniusPay. */
  const hook = async (reference: string, o: {
    event?: string; secret?: string; age?: number; data?: Record<string, unknown>;
    environment?: string; tamper?: boolean; headers?: Record<string, string>;
  } = {}) => {
    const row = await one<any>(`select * from payments where reference=$1`, [reference]);
    const raw = JSON.stringify({
      id: "evt-1", event: o.event ?? "payment.success", environment: o.environment ?? environment,
      data: {
        reference: row?.provider_ref ?? "MTX-?", amount: row?.amount_xof, currency: "XOF", status: "completed",
        metadata: { reference, user_id: row?.user_id, plan: row?.plan }, ...o.data,
      },
    });
    const ts = String(Math.floor(Date.now() / 1000) - (o.age ?? 0));
    const signature = await hmacSha256Hex(o.secret ?? SECRET, `${ts}.${raw}`);
    const res = await handleWebhook(new Request("https://f.test/", {
      method: "POST", body: o.tamper ? raw.replace("completed", "Completed") : raw,
      headers: o.headers ?? { "x-webhook-signature": signature, "x-webhook-timestamp": ts },
    }), { environment, secret: SECRET, findPayment, apply, setProviderStatus, getPayment, log });
    return { status: res.status, body: await res.json() };
  };

  /** Change le statut chez le faux GeniusPay. */
  const settle = async (reference: string, patch: Partial<GeniusPayment>) => {
    const row = await one<{ provider_ref: string }>(`select provider_ref from payments where reference=$1`, [reference]);
    Object.assign(gateway.get(row!.provider_ref)!, patch);
  };
  const buy = async (plan: string, token = "jeton-alice") => {
    const r = await create({ plan }, token);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.reference as string;
  };
  const paid = async (plan: string) => {
    const ref = await buy(plan);
    await settle(ref, { status: "completed" });
    assert.equal((await hook(ref)).body.result, "confirmed");
    return ref;
  };
  const profile = (id = ALICE) => one<{ plan: string; premium_until: Date | null }>(
    `select plan, premium_until from profiles where id=$1`, [id]);
  const payment = (ref: string) => one<any>(`select * from payments where reference=$1`, [ref]);
  const count = async () => (await one<{ n: number }>(`select count(*)::int n from payments`))!.n;

  return { db, create, verify, hook, settle, buy, paid, profile, payment, count, sent, gateway, state, logs };
}

/** Écart en jours entre maintenant et la fin du Premium. */
const days = (d: Date | null) => Math.round((d!.getTime() - Date.now()) / 86_400_000);
const isFree = async (t: Awaited<ReturnType<typeof setup>>) => assert.equal((await t.profile())!.plan, "free");

// ── Création ────────────────────────────────────────────────────────────────

test("non connecté (sans jeton ou jeton faux) : 401, rien n'est créé", async () => {
  const t = await setup();
  assert.equal((await t.create({ plan: "monthly" }, "")).status, 401);
  assert.equal((await t.create({ plan: "monthly" }, "jeton-inconnu")).status, 401);
  assert.equal(await t.count(), 0);
  assert.equal(t.sent.length, 0);
});

test("plan invalide : 400, rien n'est créé", async () => {
  const t = await setup();
  for (const plan of ["premium", "free", "", "toString", "__proto__", null, 1500, ["monthly"], undefined]) {
    assert.equal((await t.create({ plan })).status, 400, String(plan));
  }
  assert.equal(await t.count(), 0);
});

test("montant falsifié par le client : ignoré, le tarif du serveur part chez GeniusPay", async () => {
  const t = await setup();
  const r = await t.create({ plan: "lifetime", amount: 200, amount_xof: 200, metadata: { user_id: BOB, plan: "monthly" } });
  assert.equal(r.status, 200);
  assert.equal(t.sent[0].amount, 20000);
  assert.deepEqual(t.sent[0].metadata, { user_id: ALICE, plan: "lifetime", reference: r.body.reference });
  assert.equal(t.sent[0].payment_method, undefined);
  assert.equal((await t.payment(r.body.reference)).amount_xof, 20000);
  assert.match(t.sent[0].success_url as string, /^https:\/\/senote\.test\/premium\?paiement=sn_.*&retour=ok$/);
});

test("la base refuse elle aussi un montant qui ne correspond pas au plan", async () => {
  const t = await setup();
  await assert.rejects(t.db.query(`insert into payments (user_id,plan,amount_xof,provider) values ('${ALICE}','lifetime',200,'geniuspay')`));
});

test("sandbox : un compte hors liste de test ne peut pas payer", async () => {
  const t = await setup();
  const r = await t.create({ plan: "monthly" }, "jeton-bob", { testEmails: ["alice@test.sn"] });
  assert.equal(r.status, 403);
  assert.equal(await t.count(), 0);
});

test("clés : live refusées sans feu vert, clés absentes ou mélangées refusées", () => {
  const live = { apiKey: "pk_live_x", apiSecret: "sk_live_x" };
  assert.equal(environmentOf({ apiKey: "pk_sandbox_x", apiSecret: "sk_sandbox_x" }, false), "sandbox");
  assert.equal(environmentOf(live, false), null);
  assert.equal(environmentOf(live, true), "live");
  assert.equal(environmentOf({ apiKey: "pk_sandbox_x", apiSecret: "sk_live_x" }, true), null);
  assert.equal(environmentOf({ apiKey: "", apiSecret: "" }, true), null);
});

test("préfixes réels du tableau de bord (sk_sandbox_ / ss_sandbox_) : sandbox, avec ou sans ALLOW_LIVE", () => {
  const keys = { apiKey: "sk_sandbox_x", apiSecret: "ss_sandbox_y" };
  assert.equal(environmentOf(keys, false), "sandbox");
  assert.equal(environmentOf(keys, true), "sandbox");
});

test("préfixes réels : clés inversées, mélangées ou live refusées", () => {
  const env = (apiKey: string, apiSecret: string, allow = false) => environmentOf({ apiKey, apiSecret }, allow);
  assert.equal(env("ss_sandbox_y", "sk_sandbox_x"), null); // inversées
  assert.equal(env("sk_sandbox_x", "sk_sandbox_x"), null); // deux fois la publique
  assert.equal(env("pk_sandbox_x", "ss_sandbox_y"), null);
  assert.equal(env("sk_sandbox_x", "ss_live_y", true), null);
  assert.equal(env("sk_live_x", "ss_sandbox_y", true), null);
  assert.equal(env("sk_live_x", "ss_live_y"), null);
  assert.equal(env("pk_live_x", "sk_live_y"), null);
});

test("client GeniusPay : bons en-têtes, et aucune clé dans le message d'erreur", async () => {
  let seen: any;
  const client = geniusPayClient({ apiKey: "pk_sandbox_K", apiSecret: "sk_sandbox_S" }, (async (url: string, init: any) => {
    seen = { url, headers: init.headers };
    return new Response(JSON.stringify({ success: false, error: { code: "INVALID_API_KEY" } }), { status: 401 });
  }) as typeof fetch);
  await assert.rejects(client.getPayment("MTX-1"), (e: Error) => e.message === "GeniusPay 401 INVALID_API_KEY");
  assert.equal(seen.url, "https://geniuspay.ci/api/v1/merchant/payments/MTX-1");
  assert.equal(seen.headers["x-api-key"], "pk_sandbox_K");
  assert.equal(seen.headers["x-api-secret"], "sk_sandbox_S");
});

test("GeniusPay en panne ou réponse live en sandbox : 502, ligne marquée échouée", async () => {
  const t = await setup();
  t.state.down = true;
  assert.equal((await t.create({ plan: "monthly" })).status, 502);
  t.state.down = false;
  const r = await t.create({ plan: "monthly" }, "jeton-alice", {
    createPayment: async () => ({ reference: "MTX-L", environment: "live", checkout_url: "https://pay.test/x" }),
  });
  assert.equal(r.status, 502);
  assert.deepEqual((await t.db.query(`select distinct status from payments`)).rows, [{ status: "failed" }]);
});

test("trop de tentatives en attente : 429", async () => {
  const t = await setup();
  for (let i = 0; i < 10; i++) await t.buy("monthly");
  assert.equal((await t.create({ plan: "monthly" })).status, 429);
});

// ── Signature et rejeu ──────────────────────────────────────────────────────

test("signature invalide (mauvais secret, corps modifié, en-têtes absents) : 401, aucun Premium", async () => {
  const t = await setup();
  const ref = await t.buy("monthly");
  await t.settle(ref, { status: "completed" });
  assert.equal((await t.hook(ref, { secret: "autre" })).status, 401);
  assert.equal((await t.hook(ref, { tamper: true })).status, 401);
  assert.equal((await t.hook(ref, { headers: {} })).status, 401);
  assert.equal((await t.hook(ref, { headers: { "x-webhook-signature": "00".repeat(32), "x-webhook-timestamp": "1" } })).status, 401);
  await isFree(t);
});

test("rejeu tardif (horodatage de plus de 5 minutes) : 401", async () => {
  const t = await setup();
  const ref = await t.buy("monthly");
  await t.settle(ref, { status: "completed" });
  assert.equal((await t.hook(ref, { age: 301 })).status, 401);
  assert.equal((await t.hook(ref, { age: -301 })).status, 401);
  await isFree(t);
});

test("rejeu immédiat : la durée n'est prolongée qu'une fois", async () => {
  const t = await setup();
  const ref = await t.paid("monthly");
  const first = (await t.profile())!.premium_until!.getTime();
  assert.equal((await t.hook(ref)).body.result, "confirmed");
  assert.equal((await t.verify(ref)).body.state, "confirmed");
  assert.equal((await t.profile())!.premium_until!.getTime(), first);
});

test("webhooks simultanés : une seule prolongation", async () => {
  const t = await setup();
  const ref = await t.buy("monthly");
  await t.settle(ref, { status: "completed" });
  await Promise.all([t.hook(ref), t.hook(ref), t.verify(ref)]);
  assert.ok(days((await t.profile())!.premium_until) <= 31);
});

// ── Confirmation ────────────────────────────────────────────────────────────

test("webhook « success » mais paiement encore en attente chez GeniusPay : aucun Premium", async () => {
  const t = await setup();
  const ref = await t.buy("lifetime");
  assert.equal((await t.hook(ref)).body.result, "pending");
  await t.settle(ref, { status: "processing" });
  assert.equal((await t.hook(ref)).body.result, "pending");
  await isFree(t);
});

test("montant falsifié dans la notification ou chez GeniusPay : aucun Premium", async () => {
  const t = await setup();
  const ref = await t.buy("lifetime");
  await t.settle(ref, { status: "completed" });
  assert.equal((await t.hook(ref, { data: { amount: 200 } })).body.result, "mismatch");
  await t.settle(ref, { amount: 200 });
  assert.equal((await t.hook(ref)).body.result, "mismatch");
  assert.equal((await t.verify(ref)).body.state, "mismatch");
  await isFree(t);
});

test("plan ou compte différent dans les metadata : aucun Premium", async () => {
  const t = await setup();
  const ref = await t.buy("monthly");
  await t.settle(ref, { status: "completed" });
  for (const patch of [{ plan: "lifetime" }, { user_id: BOB }]) {
    const r = await t.hook(ref, { data: { metadata: { reference: ref, user_id: ALICE, plan: "monthly", ...patch } } });
    assert.equal(r.body.result, "mismatch");
  }
  await isFree(t);
});

test("montant décimal (10000.00) comme dans la doc : accepté", async () => {
  const t = await setup();
  const ref = await t.buy("yearly");
  await t.settle(ref, { status: "completed", amount: "9900.00" });
  assert.equal((await t.hook(ref, { data: { amount: "9900.00" } })).body.result, "confirmed");
});

test("mauvais environnement : un événement live est ignoré en sandbox", async () => {
  const t = await setup();
  const ref = await t.buy("monthly");
  await t.settle(ref, { status: "completed" });
  assert.equal((await t.hook(ref, { environment: "live" })).body.result, "wrong_environment");
  await isFree(t);
});

test("notification sans environnement (comme le vrai GeniusPay) : vérifiée chez GeniusPay puis appliquée", async () => {
  const t = await setup();
  const ref = await t.buy("monthly");
  await t.settle(ref, { status: "completed" });
  assert.equal((await t.hook(ref, { environment: "" })).body.result, "confirmed");
  assert.equal((await t.profile())!.plan, "monthly");
});

test("sans environnement dans la notification, une transaction d'un autre environnement reste refusée", async () => {
  const t = await setup("live");
  const ref = await t.buy("lifetime");
  await t.settle(ref, { status: "completed", environment: "sandbox" });
  assert.equal((await t.hook(ref, { environment: "" })).body.result, "mismatch");
  await isFree(t);
});

test("un paiement sandbox ne vaut rien une fois la fonction en live", async () => {
  const t = await setup("live");
  const ref = await t.buy("lifetime");
  await t.settle(ref, { status: "completed", environment: "sandbox" });
  assert.equal((await t.hook(ref)).body.result, "mismatch");
  await isFree(t);
});

test("référence inconnue et événement de test : 200, rien", async () => {
  const t = await setup();
  assert.equal((await t.hook("sn_inconnu")).body.result, "unknown_reference");
  assert.equal((await t.hook("sn_inconnu", { event: "webhook.test" })).body.result, "ignored");
});

test("référence GeniusPay seule (sans metadata) : retrouvée", async () => {
  const t = await setup();
  const ref = await t.buy("monthly");
  await t.settle(ref, { status: "completed" });
  assert.equal((await t.hook(ref, { data: { metadata: {} } })).body.result, "confirmed");
});

test("GeniusPay injoignable au moment de vérifier : 500, puis activation au réessai", async () => {
  const t = await setup();
  const ref = await t.buy("monthly");
  await t.settle(ref, { status: "completed" });
  t.state.down = true;
  assert.equal((await t.hook(ref)).status, 500);
  assert.equal((await t.verify(ref)).status, 502);
  await isFree(t);
  t.state.down = false;
  assert.equal((await t.hook(ref)).body.result, "confirmed");
});

// ── Échec, annulation, remboursement ────────────────────────────────────────

for (const status of ["failed", "cancelled", "expired"]) {
  test(`${status} : consigné dans payments, aucun Premium`, async () => {
    const t = await setup();
    const ref = await t.buy("monthly");
    await t.settle(ref, { status });
    assert.equal((await t.hook(ref, { event: `payment.${status}` })).body.result, "failed");
    const p = await t.payment(ref);
    assert.equal(p.status, "failed");
    assert.equal(p.provider_status, status);
    assert.equal((await t.verify(ref)).body.state, "failed");
    await isFree(t);
  });
}

test("échec puis réussite sur la même page de paiement : Premium activé", async () => {
  const t = await setup();
  const ref = await t.buy("monthly");
  await t.settle(ref, { status: "failed" });
  await t.hook(ref, { event: "payment.failed" });
  await t.settle(ref, { status: "completed" });
  assert.equal((await t.hook(ref)).body.result, "confirmed");
});

test("remboursement : consigné, Premium conservé, puis aucun nouvel octroi", async () => {
  const t = await setup();
  const ref = await t.paid("yearly");
  const before = await t.profile();
  await t.settle(ref, { status: "refunded" });
  assert.equal((await t.hook(ref, { event: "payment.refunded" })).body.result, "refunded");
  const p = await t.payment(ref);
  assert.equal(p.status, "refunded");
  assert.equal(p.provider_status, "refunded");
  assert.deepEqual(await t.profile(), before);
  await t.settle(ref, { status: "completed" });
  assert.equal((await t.hook(ref)).body.result, "refunded");
  assert.deepEqual(await t.profile(), before);
});

// ── Durées ──────────────────────────────────────────────────────────────────

test("mensuel : +1 mois ; annuel : +12 mois", async () => {
  const month = await setup();
  await month.paid("monthly");
  const m = days((await month.profile())!.premium_until);
  assert.ok(m >= 28 && m <= 31, String(m));
  const year = await setup();
  await year.paid("yearly");
  const y = days((await year.profile())!.premium_until);
  assert.ok(y >= 365 && y <= 366, String(y));
});

test("renouvellement : prolonge depuis premium_until, pas depuis aujourd'hui", async () => {
  const t = await setup();
  await t.db.query(`update profiles set plan='monthly', premium_until='2099-01-15T12:00:00Z' where id=$1`, [ALICE]);
  await t.paid("monthly");
  assert.equal((await t.profile())!.premium_until!.toISOString(), "2099-02-15T12:00:00.000Z");
  await t.paid("yearly");
  assert.equal((await t.profile())!.premium_until!.toISOString(), "2100-02-15T12:00:00.000Z");
});

test("renouvellement d'un abonnement expiré : repart d'aujourd'hui", async () => {
  const t = await setup();
  await t.db.query(`update profiles set plan='yearly', premium_until='2020-01-01' where id=$1`, [ALICE]);
  await t.paid("monthly");
  const p = (await t.profile())!;
  assert.equal(p.plan, "monthly");
  assert.ok(days(p.premium_until) >= 28);
});

test("à vie : lifetime sans expiration, ni rachat ni rétrogradation", async () => {
  const t = await setup();
  const monthly = await t.buy("monthly"); // ouvert avant l'achat à vie, payé après
  await t.paid("lifetime");
  assert.deepEqual(await t.profile(), { plan: "lifetime", premium_until: null });
  assert.equal((await t.create({ plan: "lifetime" })).status, 409);
  await t.settle(monthly, { status: "completed" });
  await t.hook(monthly);
  assert.deepEqual(await t.profile(), { plan: "lifetime", premium_until: null });
});

// ── Retour dans l'app et droits ─────────────────────────────────────────────

test("retour dans l'app sans webhook : la vérification serveur active Premium", async () => {
  const t = await setup();
  const ref = await t.buy("monthly");
  assert.equal((await t.verify(ref)).body.state, "pending");
  await t.settle(ref, { status: "completed" });
  assert.deepEqual((await t.verify(ref)).body, { state: "confirmed", plan: "monthly" });
  assert.equal((await t.profile())!.plan, "monthly");
});

test("vérification : non connecté, autre compte ou référence farfelue", async () => {
  const t = await setup();
  const ref = await t.buy("monthly");
  await t.settle(ref, { status: "completed" });
  assert.equal((await t.verify(ref, "")).status, 401);
  assert.equal((await t.verify(ref, "jeton-bob")).status, 404);
  assert.equal((await t.verify("' or 1=1")).status, 400);
  await isFree(t);
});

test("rôle serveur : lit les profils, mais ne peut ni les modifier ni effacer un paiement", async () => {
  const t = await setup();
  await t.db.exec(`set role service_role`);
  await t.db.query(`select plan from profiles`);
  for (const q of [`update profiles set plan='lifetime'`, `delete from payments`]) {
    await assert.rejects(t.db.query(q), /permission denied/, q);
  }
});

test("RLS : un compte lit ses paiements seulement, et ne peut rien écrire", async () => {
  const t = await setup();
  await t.buy("monthly");
  await t.db.exec(`set role authenticated; set test.uid = '${BOB}'`);
  assert.equal((await t.db.query(`select * from payments`)).rows.length, 0);
  for (const q of [
    `update profiles set plan='lifetime' where id='${BOB}'`,
    `update payments set status='succeeded'`,
    `insert into payments (user_id,plan,amount_xof,provider) values ('${BOB}','monthly',1500,'geniuspay')`,
    `select apply_payment_event('x','geniuspay','y','succeeded',1500)`,
  ]) await assert.rejects(t.db.query(q), /permission denied/, q);
});
