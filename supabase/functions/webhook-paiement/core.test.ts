// Lancer : node --test supabase/functions/webhook-paiement/core.test.ts   (ou `deno test`)
import { test } from "node:test";
import assert from "node:assert/strict";
import { genericAdapter } from "./adapter.ts";
import { ADAPTERS } from "./adapter.ts";
import { handleWebhook, hmacSha256Hex, timingSafeEqual } from "./core.ts";
import type { ApplyResult, Deps } from "./core.ts";

const SECRET = "test-secret";
const body = (o: Record<string, unknown> = {}) =>
  JSON.stringify({ reference: "sn_abc", provider_ref: "tx_1", status: "succeeded", amount: 9900, currency: "XOF", ...o });

const call = async (raw: string, headers: Record<string, string>, deps: Partial<Deps> = {}, method = "POST") => {
  const applied: unknown[] = [];
  const res = await handleWebhook(new Request("https://x.test/", { method, headers, body: method === "POST" ? raw : undefined }), {
    adapter: genericAdapter, providerName: "generic", secret: SECRET, log: () => {},
    apply: (e) => { applied.push(e); return Promise.resolve("applied" as ApplyResult); },
    ...deps,
  });
  return { res, applied, json: await res.json() };
};
const signed = async (raw: string) => ({ "x-signature": await hmacSha256Hex(SECRET, raw) });

test("signature valide : événement transmis à la base", async () => {
  const raw = body();
  const { res, applied } = await call(raw, await signed(raw));
  assert.equal(res.status, 200);
  assert.equal(applied.length, 1);
  assert.deepEqual(applied[0], { ourReference: "sn_abc", providerRef: "tx_1", status: "succeeded", amountXof: 9900, currency: "XOF", provider: "generic" });
});

test("préfixe sha256= toléré", async () => {
  const raw = body();
  const { res } = await call(raw, { "x-signature": "sha256=" + (await hmacSha256Hex(SECRET, raw)) });
  assert.equal(res.status, 200);
});

test("signature fausse, absente ou calculée sur un autre corps : 401 et rien n'est appliqué", async () => {
  const raw = body();
  for (const headers of [{ "x-signature": "00".repeat(32) }, {}, await signed(body({ amount: 1500 }))]) {
    const { res, applied } = await call(raw, headers);
    assert.equal(res.status, 401);
    assert.equal(applied.length, 0);
  }
});

test("mauvais secret : 401", async () => {
  const raw = body();
  const { res } = await call(raw, { "x-signature": await hmacSha256Hex("autre-secret", raw) });
  assert.equal(res.status, 401);
});

test("méthode autre que POST : 405", async () => {
  const { res } = await call("", {}, {}, "GET");
  assert.equal(res.status, 405);
});

test("corps illisible mais bien signé : 400", async () => {
  const raw = "pas du json";
  const { res } = await call(raw, await signed(raw));
  assert.equal(res.status, 400);
});

test("devise autre que XOF ou montant non entier : ignoré, pas appliqué", async () => {
  for (const o of [{ currency: "EUR" }, { amount: 99.5 }, { reference: "" }]) {
    const raw = body(o);
    const { res, applied } = await call(raw, await signed(raw));
    assert.equal(res.status, 200);
    assert.equal(applied.length, 0);
  }
});

test("statut inconnu : ignoré", async () => {
  const raw = body({ status: "pending" });
  const { res, applied } = await call(raw, await signed(raw));
  assert.equal(res.status, 200);
  assert.equal(applied.length, 0);
});

test("erreur base : 500 pour que le fournisseur réessaie", async () => {
  const raw = body();
  const { res } = await call(raw, await signed(raw), { apply: () => Promise.reject(new Error("db down")) });
  assert.equal(res.status, 500);
});

test("résultats métier (montant faux, référence inconnue) : 200, jamais de réessai inutile", async () => {
  for (const r of ["amount_mismatch", "unknown_reference", "already_applied"] as ApplyResult[]) {
    const raw = body();
    const { res, json } = await call(raw, await signed(raw), { apply: () => Promise.resolve(r) });
    assert.equal(res.status, 200);
    assert.equal(json.result, r);
  }
});

test("adapters des fournisseurs réels : fermés tant qu'ils ne sont pas implémentés", async () => {
  for (const name of ["wave", "paydunya", "221pay"]) {
    const raw = body();
    const { res, applied } = await call(raw, await signed(raw), { adapter: ADAPTERS[name] });
    assert.equal(res.status, 401);
    assert.equal(applied.length, 0);
  }
});

test("timingSafeEqual", () => {
  assert.equal(timingSafeEqual("abc", "abc"), true);
  assert.equal(timingSafeEqual("abc", "abd"), false);
  assert.equal(timingSafeEqual("abc", "abcd"), false);
});
