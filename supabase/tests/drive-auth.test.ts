import { test } from "node:test";
import assert from "node:assert/strict";
import { handleDriveAuth, type DriveDeps } from "../functions/google-drive-auth/core.ts";

const URL_ = "https://x.supabase.co/functions/v1/google-drive-auth";
const calls: URLSearchParams[] = [];
let google: { status: number; body: Record<string, unknown> } = { status: 200, body: {} };
const deps: DriveDeps = {
  clientId: "id",
  clientSecret: "secret",
  redirectUri: URL_,
  returnUrls: ["senote://drive-callback", "https://senote.example/"],
  getUser: async (t) => (t === "ok" ? { id: "u1", email: "" } : null),
  fetch: (async (_u: string, init: RequestInit) => {
    calls.push(init.body as URLSearchParams);
    return new Response(JSON.stringify(google.body), { status: google.status });
  }) as typeof fetch,
};
const state = (r: string) => Buffer.from(JSON.stringify({ r, n: "n" })).toString("base64url");
const get = (query: string, d = deps) => handleDriveAuth(new Request(`${URL_}?${query}`), d);
const post = (body: unknown, token = "ok") =>
  handleDriveAuth(new Request(URL_, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) }), deps);

test("configuration : l'identifiant client est public, le secret jamais", async () => {
  const res = await get("config=1");
  assert.deepEqual(await res.json(), { clientId: "id", redirectUri: URL_ });
  assert.equal((await get("config=1", { ...deps, clientSecret: "" })).status, 503);
});

test("retour de Google : vers une adresse autorisée seulement", async () => {
  const ok = await get(`code=abc&state=${state("senote://drive-callback")}`);
  assert.equal(ok.status, 302);
  assert.match(ok.headers.get("location")!, /^senote:\/\/drive-callback\?drive_state=.+&drive_code=abc$/);
  const refused = await get(`error=access_denied&state=${state("https://senote.example/")}`);
  assert.match(refused.headers.get("location")!, /drive_error=access_denied/);
  for (const bad of ["https://evil.example/", "https://senote.example/x", "https://senote.example.evil.com/", "senote://autre"]) {
    assert.equal((await get(`code=abc&state=${state(bad)}`)).status, 400, bad);
  }
  assert.equal((await get("code=abc&state=%%%")).status, 400);
});

test("échange et renouvellement : session obligatoire, secret ajouté côté serveur", async () => {
  assert.equal((await post({ action: "refresh", refreshToken: "r" }, "faux")).status, 401);
  assert.equal((await post({ action: "autre" })).status, 400);
  google = { status: 200, body: { access_token: "a", refresh_token: "r", expires_in: 3600, scope: "s", id_token: "caché" } };
  const res = await post({ action: "exchange", code: "c", verifier: "v" });
  assert.deepEqual(await res.json(), { access_token: "a", refresh_token: "r", expires_in: 3600, scope: "s" });
  assert.equal(calls.at(-1)!.get("client_secret"), "secret");
  assert.equal(calls.at(-1)!.get("redirect_uri"), URL_);
  google = { status: 400, body: { error: "invalid_grant" } };
  const gone = await post({ action: "refresh", refreshToken: "r" });
  assert.deepEqual([gone.status, await gone.json()], [400, { error: "invalid_grant" }]);
});

test("école : sans session SeNote, avec son propre client, et seulement vers ses adresses", async () => {
  const school = { clientId: "ecole", clientSecret: "secret-ecole", redirectUris: ["https://ecole.example/"] };
  const ask = (body: unknown, d: DriveDeps = { ...deps, school }) =>
    handleDriveAuth(new Request(`${URL_}?school=1`, { method: "POST", body: JSON.stringify(body) }), d);
  google = { status: 200, body: { access_token: "a", refresh_token: "r", expires_in: 3600, scope: "s", id_token: "caché" } };
  const res = await ask({ code: "c", code_verifier: "v", redirect_uri: "https://ecole.example/" });
  assert.deepEqual(await res.json(), { access_token: "a", refresh_token: "r", expires_in: 3600, scope: "s" });
  assert.deepEqual([calls.at(-1)!.get("client_id"), calls.at(-1)!.get("client_secret")], ["ecole", "secret-ecole"]);
  assert.equal((await ask({ grant_type: "refresh_token", refresh_token: "r" })).status, 200);
  const before = calls.length;
  for (const bad of [null, {}, { code: "c", code_verifier: "v", redirect_uri: "https://evil.example/" }, { code: "c", redirect_uri: "https://ecole.example/" }, { grant_type: "refresh_token" }]) {
    assert.equal((await ask(bad)).status, 400);
  }
  assert.equal(calls.length, before, "Google n'est pas appelé");
  assert.equal((await ask({ grant_type: "refresh_token", refresh_token: "r" }, deps)).status, 503);
  assert.equal((await get("school=1")).status, 503);
  assert.deepEqual(await (await get("school=1", { ...deps, school })).json(), { ok: true, direct: true });
});

test("école sans secret : l'ancien serveur fait l'échange ; avec le secret, il n'est plus appelé", async () => {
  const seen: string[] = [];
  let relayed: unknown;
  const school = { clientId: "ecole", clientSecret: "", redirectUris: ["https://ecole.example/"], relay: "https://relais.example/token" };
  const via = (s: typeof school, down = false): DriveDeps => ({ ...deps, school: s, fetch: (async (u: string, init: RequestInit) => {
    seen.push(u);
    if (down) throw new Error("injoignable");
    if (u === school.relay) relayed = JSON.parse(String(init.body));
    return new Response(JSON.stringify({ access_token: "a", expires_in: 3600, id_token: "caché" }), { status: 200 });
  }) as typeof fetch });
  const ask = (body: unknown, d: DriveDeps) => handleDriveAuth(new Request(`${URL_}?school=1`, { method: "POST", body: JSON.stringify(body) }), d);
  const code = { code: "c", code_verifier: "v", redirect_uri: "https://ecole.example/", autre: "x" };
  assert.deepEqual(await (await ask(code, via(school))).json(), { access_token: "a", expires_in: 3600 });
  assert.deepEqual(relayed, { grant_type: "authorization_code", code: "c", code_verifier: "v", redirect_uri: "https://ecole.example/" });
  assert.equal((await ask({ ...code, redirect_uri: "https://evil.example/" }, via(school))).status, 400);
  assert.equal((await ask(code, via(school, true))).status, 503);
  assert.deepEqual(await (await get("school=1", via(school))).json(), { ok: true, direct: false });
  seen.length = 0;
  await ask(code, via({ ...school, clientSecret: "s" }));
  assert.deepEqual(seen, ["https://oauth2.googleapis.com/token"]);
});
