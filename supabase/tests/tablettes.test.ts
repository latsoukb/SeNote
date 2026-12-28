// Tablettes : preuve de la puce, un droit par tablette, QR, remise à zéro, garantie, fraude.
// Les certificats d'`attestation/` viennent de vrais appareils (dépôt android/keyattestation de Google).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash, createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { p256, p384 } from "@noble/curves/nist.js";
import { verifyDevice } from "../functions/tablet/attest.ts";
import type { Policy } from "../functions/tablet/attest.ts";
import { handleTablet, OFFLINE_MS } from "../functions/tablet/core.ts";
import { APP_SIGNATURE, ROOTS } from "../functions/tablet/trust.ts";

const curves = { p256, p384 };

/* ── Vrais appareils ── */
const GOOGLE_APP = "103938ee4537e59e8ee792f654504fb8346fc6b346d0bbc4415fc339fcfc8ec1";
const real = (name: string) => [...readFileSync(new URL(`./attestation/${name}.pem`, import.meta.url), "utf8").matchAll(/-----BEGIN CERTIFICATE-----([^-]+)-----END/g)].map((m) => m[1].replace(/\s+/g, ""));
const google = (over: Partial<Policy> = {}): Policy => ({ curves, roots: ROOTS, revoked: new Set(), packageName: "com.google.android.attestation", signature: GOOGLE_APP, now: Date.UTC(2025, 10, 20), ...over });
const refused = (p: Promise<unknown>, why: RegExp) => assert.rejects(p, (e: Error) => { assert.match(e.message, why); return true; });
const PIXEL9 = "d688d763-6118-4ca6-94b2-e6cd9ed7e4e4";

test("vrais appareils : un Pixel 9 Pro passe tous les contrôles de Google, tout le reste est refusé pour la bonne raison", async () => {
  const chain = real("caiman_sdk36_TEE_EC_RKP");
  // « courbe » est le tout dernier contrôle : racine, certificats, puce, démarrage et application sont passés.
  // Ces exemples de Google ont une clé P-256 ; SeNote demande P-384 à la puce.
  await refused(verifyDevice(PIXEL9, chain, null, google()), /^courbe$/);
  await refused(verifyDevice("autre défi", chain, null, google()), /défi/);
  await refused(verifyDevice(PIXEL9, chain, null, google({ packageName: "com.senote.tablet" })), /autre application/);
  await refused(verifyDevice(PIXEL9, chain, null, google({ signature: "0".repeat(64) })), /non signée par SeNote/);
  await refused(verifyDevice(PIXEL9, chain, null, google({ roots: ROOTS.slice(0, 0) })), /racine inconnue/);
  await refused(verifyDevice(PIXEL9, chain.slice(1), null, google()), /attestation|défi/);
  await refused(verifyDevice(PIXEL9, [chain[0], ...chain.slice(2)], null, google()), /signature|autorité/);
  // Un seul octet changé dans la clé : la signature de Google ne correspond plus.
  const bent = Buffer.from(chain[0], "base64"); bent[bent.length >> 1] ^= 1;
  await refused(verifyDevice(PIXEL9, [bent.toString("base64"), ...chain.slice(1)], null, google()), /./);
});

test("vrais appareils : nouvelle racine 2026 et Sony reconnus ; appareils déverrouillés refusés", async () => {
  const at = { now: Date.UTC(2026, 1, 15) };
  const y2026 = await verifyDevice("146aaf16-7814-4e44-acdb-e5d652a7b602", real("frankel_sdk37_TEE_EC_2026"), null, google(at)).then(() => "ok", (e) => e.message);
  assert.equal(y2026, "courbe");
  // Le Sony vient d'une autre application : la chaîne et la puce passent, l'application non.
  await refused(verifyDevice("x", real("sony-xperia10-iii_sdk33_TEE_EC"), null, google()), /défi/);
  for (const name of ["akita_sdk34_TEE_EC_NONE", "blueline_sdk28_TEE_EC_NONE", "akita_sdk34_TEE_RSA_BASE_IMEI"]) {
    await refused(verifyDevice("challenge", real(name), null, google({ packageName: "com.google.wireless.android.security.attestationverifier.collector" })), /déverrouillé/);
  }
});

test("la signature attendue de SeNote est remplie", () => assert.equal(APP_SIGNATURE, readFileSync(new URL("../../frontend/android/signature-sha256.txt", import.meta.url), "utf8").trim()));

/* ── Fausse puce : mêmes certificats, avec une racine de test ── */
const len = (n: number) => (n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255]);
const der = (tag: number[], ...parts: Uint8Array[]) => { const b = Buffer.concat(parts); return Buffer.concat([Buffer.from([...tag, ...len(b.length)]), b]); };
const seq = (...p: Uint8Array[]) => der([0x30], ...p);
const set = (...p: Uint8Array[]) => der([0x31], ...p);
const oct = (b: Uint8Array | string) => der([4], Buffer.from(b as any));
const num = (n: number) => der([2], Buffer.from([n]));
const en = (n: number) => der([10], Buffer.from([n]));
const oid = (h: string) => der([6], Buffer.from(h, "hex"));
const tagged = (n: number, inner: Uint8Array) => der(n < 31 ? [0xa0 | n] : [0xbf, 0x80 | (n >> 7), n & 127], inner);
const bool = (v: boolean) => der([1], Buffer.from([v ? 255 : 0]));
const name = (s: string) => seq(set(seq(oid("550403"), der([12], Buffer.from(s)))));
const spkiOf = (k: KeyObject) => k.export({ type: "spki", format: "der" }) as Buffer;
let serials = 1;
const cert = (subject: string, key: KeyObject, issuer: string, signer: KeyObject, { ca = false, attestation = null as Buffer | null, serial = ++serials } = {}) => {
  const alg = seq(oid("2a8648ce3d040302"));
  const ext = [...(ca ? [seq(oid("551d13"), bool(true), oct(seq(bool(true))))] : []), ...(attestation ? [seq(oid("2b06010401d679020111"), oct(attestation))] : [])];
  const tbs = seq(tagged(0, num(2)), der([2], Buffer.from([serial])), alg, name(issuer), seq(der([23], Buffer.from("200101000000Z")), der([23], Buffer.from("490101000000Z"))), name(subject), spkiOf(key), ...(ext.length ? [tagged(3, seq(...ext))] : []));
  return seq(tbs, alg, der([3], Buffer.from([0]), createSign("sha256").update(tbs).sign(signer)));
};
const pair = () => generateKeyPairSync("ec", { namedCurve: "P-256" });
const chipKey = () => generateKeyPairSync("ec", { namedCurve: "P-384" });
const ROOT = pair(); const FACTORY = pair();
const rootCert = cert("racine", ROOT.publicKey, "racine", ROOT.privateKey, { ca: true });
const factoryCert = cert("usine", FACTORY.publicKey, "racine", ROOT.privateKey, { ca: true, serial: 77 });
const pem = (b: Buffer) => `-----BEGIN CERTIFICATE-----\n${b.toString("base64")}\n-----END CERTIFICATE-----`;
const SENOTE = "ab".repeat(32);
const policy = (over: Partial<Policy> = {}): Policy => ({ curves, roots: [pem(rootCert)], revoked: new Set(), packageName: "com.senote.tablet", signature: SENOTE, ...over });

const describeKey = (challenge: Uint8Array | string, o: any = {}) => {
  const app = seq(set(seq(oct(o.app ?? "com.senote.tablet"), num(1))), set(oct(Buffer.from(o.signature ?? SENOTE, "hex"))));
  const level = o.level ?? 1;
  const hard = [tagged(702, num(o.origin ?? 0)), tagged(704, seq(oct(Buffer.alloc(32)), bool(o.locked ?? true), en(o.boot ?? 0), oct(Buffer.alloc(32)))),
    ...(o.serial ? [tagged(713, oct(o.serial))] : []), ...(o.model ? [tagged(717, oct(o.model))] : [])];
  return seq(num(100), en(level), num(100), en(level), oct(challenge as any), oct(""), seq(tagged(709, oct(app))), seq(...hard));
};
/** Une tablette : une puce, un numéro de série gravé. `reset()` efface la clé, pas le numéro. */
const tablet = (serial: string | null, model = "SeNote Tab 10", over: any = {}) => {
  let key = chipKey();
  const chainFor = (k: KeyObject, attestation: Buffer) => [cert("clé", k, "usine", FACTORY.privateKey, { attestation }), factoryCert, rootCert].map((c) => c.toString("base64"));
  return {
    reset: () => { key = chipKey(); },
    get keyId() { return createHash("sha256").update(spkiOf(key.publicKey)).digest("hex"); },
    attest: (nonce: string) => ({
      chain: chainFor(key.publicKey, describeKey(nonce, over)),
      idChain: serial === null ? null : chainFor(pair().publicKey, describeKey(createHash("sha256").update(nonce).update(spkiOf(key.publicKey)).digest(), { app: "AndroidSystem", serial, model, ...over })),
    }),
    sign: (nonce: string) => createSign("sha384").update(`senote-tablet-proof:${nonce}`).sign(key.privateKey).toString("base64"),
  };
};
type Tablet = ReturnType<typeof tablet>;

test("fausses preuves : puce logicielle, Android modifié, clé importée, APK resigné, certificat révoqué, attestation empruntée", async () => {
  const check = (t: Tablet, over = {}, nonce = "n") => { const a = t.attest(nonce); return verifyDevice("n", a.chain, a.idChain, policy(over)); };
  const good = await check(tablet("SN1"));
  assert.equal(good.serial, "SN1");
  assert.equal(good.model, "SeNote Tab 10");
  await refused(check(tablet("SN1", "x", { level: 0 })), /hors de la puce/);
  await refused(check(tablet("SN1", "x", { locked: false })), /déverrouillé/);
  await refused(check(tablet("SN1", "x", { boot: 1 })), /modifié/);
  await refused(check(tablet("SN1", "x", { boot: 2 })), /modifié/);
  await refused(check(tablet("SN1", "x", { origin: 2 })), /importée/);
  await refused(check(tablet(null, "x", { signature: "cd".repeat(32) })), /non signée/);
  await refused(check(tablet(null, "x", { app: "com.pirate.tablet" })), /autre application/);
  await refused(check(tablet("SN1"), { revoked: new Set([(77).toString(16)]) }), /révoqué/);
  await refused(check(tablet("SN1"), {}, "vieux"), /défi/);
  // Le numéro de série d'une autre tablette collé à sa propre clé.
  const [a, b] = [tablet("SN1").attest("n"), tablet("VOLÉ").attest("n")];
  await refused(verifyDevice("n", a.chain, b.idChain, policy()), /défi du numéro/);
  // Une clé attestée qui se prend pour une autorité et « atteste » une autre clé.
  const own = pair(); const fake = pair();
  const mine = cert("moi", own.publicKey, "usine", FACTORY.privateKey, { attestation: describeKey("n"), ca: true });
  const forged = cert("faux", fake.publicKey, "moi", own.privateKey, { attestation: describeKey("n") });
  await refused(verifyDevice("n", [forged, mine, factoryCert, rootCert].map((c) => c.toString("base64")), null, policy()), /attestation en trop/);
  const mid = pair();
  const plain = cert("moi", own.publicKey, "usine", FACTORY.privateKey); // pas une autorité : ne peut pas en créer une
  const chip = cert("puce", mid.publicKey, "moi", own.privateKey);
  await refused(verifyDevice("n", [cert("faux", fake.publicKey, "puce", mid.privateKey, { attestation: describeKey("n") }), chip, plain, factoryCert, rootCert].map((c) => c.toString("base64")), null, policy()), /autorité/);
  await refused(verifyDevice("n", ["", "x"], null, policy()), /./);
  await refused(verifyDevice("n", null as any, null, policy()), /chaîne/);
});

/* ── La fonction et la vraie base ensemble ── */
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [LAT, AWA] = [1, 2].map(id);
const sql = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/create extension[^;]*;/g, "");

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create table auth.identities (user_id uuid, provider text, provider_id text);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated;
    create table public.app_admins (user_id uuid primary key);
    create table public.profiles (id uuid primary key, plan text not null default 'free', premium_until timestamptz);
    create function public.is_admin() returns boolean language sql stable security definer as $$ select exists (select 1 from public.app_admins where user_id = auth.uid()) $$;
    create function public._require_admin() returns void language plpgsql security definer as $$ begin if not public.is_admin() then raise exception 'not_admin'; end if; end $$;
    create function public._tidy(p text, n integer) returns text language sql immutable as $$ select left(btrim(regexp_replace(coalesce(p, ''), '\\s+', ' ', 'g')), n) $$;
    -- Les anciennes tables, vides comme en production : elles doivent partir.
    create table public.tablet_batches (id uuid primary key, token text); create table public.tablets (device_hash text primary key);`);
  await db.exec(sql("tablettes.sql"));
  await db.query(`insert into auth.users values ($1, 'lat@test.sn', '{}'), ($2, 'awa@test.sn', '{}')`, [LAT, AWA]);
  await db.query(`insert into public.app_admins (user_id) values ($1)`, [LAT]);
  await db.query(`insert into auth.identities values ($1, 'google', '123456789012345678901'), ($2, 'google', '999999999999999999999')`, [LAT, AWA]);
  await db.query(`insert into profiles (id) values ($1)`, [AWA]);
  await db.query(`select set_rescue_admin(' LAT@test.sn ')`);
  const as = (u: string) => db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);
  const one = async (q: string, p: any[] = []) => Object.values((await db.query<any>(q, p)).rows[0] ?? {})[0] as any;
  const lat = async (q: string, p: any[] = []) => { await as(LAT); return one(q, p); };
  const service = async (q: string, p: any[]) => { await db.exec("reset role; set test.uid = ''; set role service_role"); return one(q, p); };
  const clock = { now: Date.now() };
  const deps = {
    secret: "secret", curves, log: () => {}, now: () => clock.now, policy: () => Promise.resolve(policy()),
    register: (r: any) => service(`select tablet_register($1,$2,$3,$4,$5,$6)`, [r.token, r.keyId, r.publicKey, r.serialHash, r.serialEnd, r.model]),
    key: (k: string) => service(`select tablet_key($1)`, [k]), seen: (k: string, n: number) => service(`select tablet_seen($1,$2)`, [k, n]), rescue: () => service(`select tablet_rescue()`, []), free: async (k: string) => Number(await service(`select tablet_free($1)`, [k])),
  };
  const call = async (body: unknown, method = "POST") => { const r = await handleTablet(new Request("https://x.test", { method, body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined }), deps); return { status: r.status, ...(r.status === 204 ? {} : await r.json()) }; };
  const nonce = async () => { clock.now += 5; return (await call({ action: "challenge" })).nonce as string; };
  const register = async (t: Tablet, token: string) => { const n = await nonce(); return call({ action: "register", nonce: n, token, ...t.attest(n) }); };
  const prove = async (t: Tablet) => { const n = await nonce(); return call({ action: "prove", nonce: n, keyId: t.keyId, signature: t.sign(n) }); };
  const batch = async (quantity = 3, model = "", serials: string[] = []) => { const b = await lat(`select admin_new_tablets('Lot Dakar', $1, $2, $3)`, [quantity, model, serials]); return { id: b, rights: async () => (await lat(`select admin_tablet_batch('${b}')`)) as any[] }; };
  return { db, as, one, lat, clock, call, nonce, register, prove, batch };
}

test("tablette SeNote : activée une fois, Premium prouvé à chaque ouverture, 60 jours sans Internet", async () => {
  const { register, prove, batch, clock } = await setup();
  const b = await batch();
  const [r1, r2] = await b.rights();
  assert.match(r1.token, /^[0-9a-f]{64}$/); assert.notEqual(r1.token, r2.token);
  const t = tablet("SN-1");
  const a = await register(t, r1.token);
  assert.equal(a.state, "active"); assert.equal(a.until, clock.now + OFFLINE_MS);
  assert.deepEqual(a.rescue, ["123456789012345678901"], "compte de secours : l'administrateur seulement");
  assert.equal((await prove(t)).state, "active");
  assert.equal((await register(t, r1.token)).state, "active", "réponse perdue : redemandée sans dégât");
  const row = (await b.rights())[0];
  assert.deepEqual([row.state, row.model, row.serial_end, row.refused], ["active", "SeNote Tab 10", "SN-1", 0]);
});

test("QR volé, photographié ou copié : jamais deux tablettes", async () => {
  const { register, prove, batch, lat } = await setup();
  const b = await batch(2);
  const [r1, r2] = await b.rights();
  assert.equal((await register(tablet("SN-1"), r1.token)).state, "active");
  const copy = tablet("SN-2");
  assert.equal((await register(copy, r1.token)).state, "used");
  assert.equal((await register(tablet(null), r1.token)).state, "used");
  assert.equal((await prove(copy)).state, "unknown");
  assert.equal((await b.rights())[0].refused, 2, "Lat voit les essais");
  assert.equal((await register(copy, "f".repeat(64))).state, "invalid");
  assert.equal((await register(copy, "pas-un-code")).state, "invalid");
  assert.equal((await register(tablet("SN-9", "x", { level: 0 }), r2.token)).state, "not_genuine");
  assert.equal((await b.rights())[1].state, "new", "un faux appareil ne brûle pas le QR");
  await lat(`select admin_revoke_batch('${b.id}')`);
  assert.equal((await register(copy, r2.token)).state, "revoked");
  assert.equal((await b.rights())[1].token, null);
});

test("deux activations au même instant avec le même QR : une seule passe", async () => {
  const { register, batch } = await setup();
  const [r] = await (await batch(1)).rights();
  const states = (await Promise.all([1, 2, 3, 4].map((n) => register(tablet(`P-${n}`), r.token).catch(() => ({ state: "erreur" }))))).map((x) => x.state).sort();
  assert.equal(states.filter((s) => s === "active").length, 1, String(states));
});

test("appareil concurrent, iPad, site : jamais de Premium de tablette, même avec le compte et les données copiées", async () => {
  const { register, prove, batch, call, nonce, db, one } = await setup();
  const [r1, r2] = await (await batch(2, "SeNote Tab 10")).rights();
  const mine = tablet("SN-1");
  await register(mine, r1.token);
  assert.equal((await register(tablet("TAB-X", "Galaxy Tab A9"), r2.token)).state, "wrong_model");
  // iPad ou site : pas de puce Android, seulement l'identifiant copié de la clé.
  const n = await nonce();
  assert.equal((await call({ action: "prove", nonce: n, keyId: mine.keyId, signature: tablet("x").sign(n) })).state, "not_genuine");
  assert.equal((await call({ action: "prove", nonce: n, keyId: mine.keyId, signature: "" })).state, "not_genuine");
  assert.equal((await call({ action: "register", nonce: n, token: r2.token, chain: [], idChain: null })).state, "not_genuine");
  // La preuve de la tablette, interceptée puis rejouée.
  const n2 = await nonce(); const proof = { action: "prove", nonce: n2, keyId: mine.keyId, signature: mine.sign(n2) };
  assert.equal((await call(proof)).state, "active");
  assert.equal((await call(proof)).state, "replayed");
  assert.equal((await prove(mine)).state, "active");
  await db.exec("reset role");
  assert.equal(await one(`select plan from profiles where id = '${AWA}'`), "free", "le compte ne reçoit rien");
});

test("défis : inventés, vieux ou modifiés refusés ; corps étranges refusés sans panne", async () => {
  const { call, nonce, clock, batch } = await setup();
  const [r] = await (await batch(1)).rights();
  const t = tablet("SN-1");
  const n = await nonce();
  const go = (x: string) => call({ action: "register", nonce: x, token: r.token, ...t.attest(x) });
  assert.equal((await go(n.slice(0, -1) + (n.endsWith("0") ? "1" : "0"))).error, "bad_nonce");
  assert.equal((await go(`${Date.now()}.${"a".repeat(24)}.${"b".repeat(40)}`)).error, "bad_nonce");
  clock.now += 5 * 60_000 + 1;
  assert.equal((await go(n)).error, "bad_nonce");
  for (const b of ["", "null", "[]", "3", "{", `{"action":"x"}`, `{"action":"prove"}`]) assert.equal((await call(b)).status, 400, b);
  assert.equal((await call({ action: "prove", nonce: await nonce(), keyId: 5, signature: 3 })).status, 400);
  assert.equal((await call("x".repeat(80_001))).status, 413);
  assert.equal((await call(null, "GET")).status, 405);
  assert.equal((await call(null, "OPTIONS")).status, 204);
});

test("remise à zéro : la même tablette retrouve son droit avec son QR ou un autre ; sans numéro attesté, Lat décide", async () => {
  const { register, prove, batch, lat } = await setup();
  const b = await batch(4);
  const [r1, r2, r3] = await b.rights();
  const t = tablet("SN-1");
  await register(t, r1.token);
  const before = t.keyId;
  t.reset();
  assert.notEqual(t.keyId, before);
  assert.equal((await prove(t)).state, "unknown", "avant de rescanner");
  assert.equal((await register(t, r1.token)).state, "active");
  assert.equal((await prove(t)).state, "active");
  t.reset();
  assert.equal((await register(t, r2.token)).state, "active");
  assert.deepEqual((await b.rights()).slice(0, 2).map((r) => r.state), ["active", "new"], "l'autre QR n'est pas consommé");
  assert.equal((await b.rights())[0].log.filter((l: any) => l.action === "reset").length, 2);
  // Tablette dont la puce n'atteste pas le numéro : le QR est perdu après une remise à zéro, un remplacement l'active.
  const old = tablet(null);
  await register(old, r3.token); old.reset();
  assert.equal((await register(old, r3.token)).state, "used");
  const fresh = await lat(`select admin_replace_tablet('${r3.id}')`);
  assert.equal((await register(old, (await b.rights()).find((r) => r.id === fresh).token)).state, "active");
});

test("casse et garantie : l'ancienne perd le Premium, la nouvelle l'a, jamais les deux", async () => {
  const { register, prove, batch, lat, as, db } = await setup();
  const b = await batch(1, "SeNote Tab 10", ["sn-1"]);
  const [r] = await b.rights();
  const broken = tablet("SN-1");
  assert.equal((await register(tablet("SN-7"), r.token)).state, "wrong_serial", "pas une tablette vendue par SeNote");
  assert.equal((await register(broken, r.token)).state, "active");
  const newId = await lat(`select admin_replace_tablet('${r.id}')`);
  assert.equal((await prove(broken)).state, "revoked");
  await lat(`select admin_revoke_batch('${b.id}')`); // le remplacement survit à l'arrêt du lot
  const next = (await b.rights()).find((x) => x.id === newId);
  assert.deepEqual([next.number, next.replaces, next.state], [2, 1, "new"]);
  broken.reset();
  assert.equal((await register(broken, next.token)).state, "revoked", "réparée en douce : pas deux Premium pour un achat");
  const spare = tablet("SN-NEUF", "SeNote Tab 11");
  assert.equal((await register(spare, next.token)).state, "active");
  await as(LAT);
  await assert.rejects(db.query(`select admin_restore_tablet('${r.id}')`), /tablet_replaced/);
  await assert.rejects(db.query(`select admin_replace_tablet('${r.id}')`), /tablet_replaced/);
  assert.equal((await prove(spare)).state, "active");
});

test("rachat : chaque tablette SeNote a son propre droit, le même compte peut en avoir deux", async () => {
  const { register, prove, batch } = await setup();
  const [r1] = await (await batch(1)).rights(); const [r2] = await (await batch(1)).rights();
  const [first, second] = [tablet("SN-1"), tablet("SN-2")];
  await register(first, r1.token); await register(second, r2.token);
  assert.deepEqual([(await prove(first)).state, (await prove(second)).state], ["active", "active"]);
});

test("révocation : immédiate en ligne, survit à une remise à zéro et à un autre QR ; réversible par Lat", async () => {
  const { register, prove, batch, lat, as, db } = await setup();
  const b = await batch(2);
  const [r1, r2] = await b.rights();
  const t = tablet("SN-1");
  await register(t, r1.token);
  await lat(`select admin_revoke_tablet('${r1.id}')`);
  assert.deepEqual(await prove(t).then((x) => [x.state, x.until, x.rescue]), ["revoked", undefined, undefined]);
  t.reset();
  assert.equal((await register(t, r1.token)).state, "revoked");
  assert.equal((await register(t, r2.token)).state, "revoked");
  await lat(`select admin_restore_tablet('${r1.id}')`);
  assert.equal((await register(t, r1.token)).state, "active");
  assert.equal((await prove(t)).state, "active");
  // Remplacée par erreur, remplaçante jamais activée : retour en arrière, le QR neuf meurt.
  const n = await lat(`select admin_replace_tablet('${r1.id}')`);
  const token = (await b.rights()).find((r) => r.id === n).token;
  await lat(`select admin_restore_tablet('${r1.id}')`);
  assert.equal((await prove(t)).state, "active");
  assert.equal((await register(tablet("SN-3"), token)).state, "revoked");
  await as(LAT);
  await assert.rejects(db.query(`select admin_revoke_tablet('${id(9)}')`), /tablet_unknown/);
  await assert.rejects(db.query(`select admin_new_tablets('Lot', 3, '', '{a,b}')`), /serials_missing/);
  for (const q of [0, 501]) await assert.rejects(db.query(`select admin_new_tablets('Lot', ${q}, '', '{}')`), /invalid/);
});

test("libération en urgence d'une tablette : motif obligatoire, limitée, écrite au journal, réversible", async () => {
  const { register, prove, batch, lat, as, db, clock } = await setup();
  const b = await batch(2);
  const [r, unused] = await b.rights();
  const t = tablet("SN-1");
  await register(t, r.token);
  assert.equal((await prove(t)).freeUntil, 0);
  await as(LAT);
  await assert.rejects(db.query(`select admin_free_tablet('${r.id}', 24, ' ')`), /reason_missing/);
  await assert.rejects(db.query(`select admin_free_tablet('${r.id}', 721, 'trop long')`), /invalid/);
  await assert.rejects(db.query(`select admin_free_tablet('${unused.id}', 5, 'jamais activée')`), /tablet_unknown/);
  await lat(`select admin_free_tablet('${r.id}', 24, 'Hospitalisation')`);
  const free = (await prove(t)).freeUntil;
  assert.ok(Math.abs(free - clock.now - 24 * 3_600_000) < 60_000, String(free - clock.now));
  assert.deepEqual((await b.rights())[0].log[0].detail, "24 h · Hospitalisation");
  await lat(`select admin_free_tablet('${r.id}', 0, '')`);
  assert.equal((await prove(t)).freeUntil, 0);
});

test("revente : le Premium suit la tablette, le vendeur ne garde rien, l'acheteur n'a rien à demander", async () => {
  const { register, prove, batch, db, one } = await setup();
  const [r] = await (await batch(1)).rights();
  const t = tablet("SN-1");
  await register(t, r.token);
  t.reset(); // le vendeur l'efface, l'acheteur rescanne le QR d'origine
  assert.equal((await register(t, r.token)).state, "active");
  assert.equal((await prove(t)).state, "active");
  await db.exec("reset role");
  assert.equal(await one(`select count(*)::int from profiles where plan <> 'free'`), 0);
});

test("compte de secours : un seul, dédié ; un autre administrateur n'ouvre aucune tablette, sans désignation rien n'est posé", async () => {
  const { db, call, batch, register } = await setup();
  const PERSO = id(3);
  await db.exec("reset role; set test.uid = ''");
  await db.query(`insert into auth.users values ($1, 'perso@test.sn', '{}')`, [PERSO]);
  await db.query(`insert into auth.identities values ($1, 'google', '555555555555555555555')`, [PERSO]);
  await assert.rejects(db.query(`select set_rescue_admin('perso@test.sn')`), /pas un administrateur/);
  await db.query(`insert into public.app_admins (user_id) values ($1)`, [PERSO]);
  const rescue = async () => (await db.query<any>(`select tablet_rescue() r`)).rows[0].r;
  assert.deepEqual(await rescue(), ["123456789012345678901"]);
  await db.query(`select set_rescue_admin('perso@test.sn')`);
  assert.deepEqual(await rescue(), ["555555555555555555555"], "changer de compte retire l'ancien");
  await db.query(`update app_admins set rescue = false`);
  assert.deepEqual(await rescue(), []);
  const [r] = await (await batch(1)).rights();
  assert.deepEqual((await register(tablet("SN-9"), r.token)).rescue, []);
  assert.equal((await call({}, "OPTIONS")).status, 204);
});

test("élève, école, inconnu : aucune table, aucune fonction de tablette", async () => {
  const { as, db, batch } = await setup();
  const [r] = await (await batch(1)).rights();
  const inner = [`tablet_register('${r.token}','${"a".repeat(64)}','k',null,'','')`, `tablet_seen('${"a".repeat(64)}', 5)`, `tablet_key('${"a".repeat(64)}')`, `tablet_free('${"a".repeat(64)}')`, `tablet_rescue()`, `set_rescue_admin('awa@test.sn')`, `_tablet_token()`];
  const admin = [`admin_tablets()`, `admin_tablet_batch('${id(1)}')`, `admin_new_tablets('Lot', 1, '', '{}')`, `admin_revoke_batch('${id(1)}')`, `admin_revoke_tablet('${r.id}')`, `admin_replace_tablet('${r.id}')`, `admin_restore_tablet('${r.id}')`, `admin_free_tablet('${r.id}', 5, 'motif')`];
  for (const role of [AWA, LAT, "anon"]) {
    if (role === "anon") await db.exec("reset role; set test.uid = ''; set role anon"); else await as(role);
    for (const q of inner) await assert.rejects(db.query(`select ${q}`), /permission denied/, `${role} ${q}`);
    for (const table of ["tablet_batches", "tablet_rights", "tablet_log"]) {
      await assert.rejects(db.query(`select * from ${table}`), /permission denied/);
      await assert.rejects(db.query(`delete from ${table}`), /permission denied/);
    }
    if (role !== LAT) for (const q of admin) await assert.rejects(db.query(`select ${q}`), /not_admin|permission denied/, q);
  }
});

test("installation : rejouable, et refuse d'effacer d'anciennes tablettes réelles", async () => {
  const { db, batch } = await setup();
  const b = await batch(2);
  await db.exec("reset role"); await db.exec(sql("tablettes.sql"));
  assert.equal((await b.rights()).length, 2);
  await db.exec("reset role; create table public.tablets (device_hash text); insert into public.tablets values ('x')");
  await assert.rejects(db.exec(sql("tablettes.sql")), /à reprendre à la main/);
  assert.ok(randomBytes(1));
});
