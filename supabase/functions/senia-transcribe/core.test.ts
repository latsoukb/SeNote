import test from "node:test";
import assert from "node:assert/strict";
import { handleTranscribe, MAX_AUDIO_BYTES, scrub, type Deps } from "./core.ts";

function make(over: Partial<Deps> = {}) {
  const calls = { consume: 0, refund: 0, whisper: 0, logs: [] as string[] };
  const deps: Deps = {
    getUserId: (t) => Promise.resolve(t === "good" ? "u1" : null),
    isPremium: () => Promise.resolve(true),
    consume: () => { calls.consume++; return Promise.resolve({ allowed: true, used: 1, limit: 40 }); },
    refund: () => { calls.refund++; return Promise.resolve(); },
    callWhisper: () => { calls.whisper++; return Promise.resolve(new Response(JSON.stringify({ text: " Bonjour le monde " }), { status: 200 })); },
    log: (m) => calls.logs.push(m),
    ...over,
  };
  return { deps, calls };
}
const req = (token: string | null, audio: File | null = new File([new Uint8Array(100)], "a.webm", { type: "audio/webm" })) => {
  const form = new FormData();
  if (audio) form.set("audio", audio);
  return new Request("http://x/", { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body: form });
};

test("sans jeton valide : 401, rien n'est consommé", async () => {
  const { deps, calls } = make();
  assert.equal((await handleTranscribe(req(null), deps, "m")).status, 401);
  assert.equal((await handleTranscribe(req("bad"), deps, "m")).status, 401);
  assert.equal(calls.consume + calls.whisper, 0);
});

test("compte gratuit : 403 premium_required, ni quota ni Whisper", async () => {
  const { deps, calls } = make({ isPremium: () => Promise.resolve(false) });
  const res = await handleTranscribe(req("good"), deps, "m");
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, "premium_required");
  assert.equal(calls.consume + calls.whisper, 0);
});

test("lecture du statut Premium en échec : 500 journalisé (jamais accordé par défaut)", async () => {
  const { deps, calls } = make({ isPremium: () => Promise.reject(new Error("rpc 42883 boom")) });
  assert.equal((await handleTranscribe(req("good"), deps, "m")).status, 500);
  assert.ok(calls.logs.some((l) => l.includes("42883")));
  assert.equal(calls.whisper, 0);
});

test("audio manquant, trop lourd, format refusé", async () => {
  const { deps, calls } = make();
  assert.equal((await handleTranscribe(req("good", null), deps, "m")).status, 400);
  const big = new File([new Uint8Array(MAX_AUDIO_BYTES + 1)], "b.webm", { type: "audio/webm" });
  assert.equal((await handleTranscribe(req("good", big), deps, "m")).status, 413);
  const bad = new File([new Uint8Array(10)], "x.exe", { type: "application/x-msdownload" });
  assert.equal((await handleTranscribe(req("good", bad), deps, "m")).status, 400);
  assert.equal(calls.consume, 0);
});

test("plafond atteint : 429 avec used/limit", async () => {
  const { deps, calls } = make({ consume: () => Promise.resolve({ allowed: false, used: 40, limit: 40 }) });
  const res = await handleTranscribe(req("good"), deps, "m");
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { error: "quota", used: 40, limit: 40 });
  assert.equal(calls.whisper, 0);
});

test("succès : texte nettoyé, une transcription comptée, pas de remboursement", async () => {
  const { deps, calls } = make();
  const res = await handleTranscribe(req("good"), deps, "whisper-large-v3-turbo");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { text: "Bonjour le monde", used: 1, limit: 40 });
  assert.equal(calls.refund, 0);
});

test("Whisper en erreur ou injoignable : rendu + journal sans secret ; 429 → 503", async () => {
  const body = JSON.stringify({ error: { message: "bad key gsk_SECRET123 Bearer gsk_SECRET123" } });
  const a = make({ callWhisper: () => Promise.resolve(new Response(body, { status: 401 })) });
  assert.equal((await handleTranscribe(req("good"), a.deps, "m")).status, 502);
  assert.equal(a.calls.refund, 1);
  assert.doesNotMatch(a.calls.logs.join("\n"), /gsk_SECRET/);
  assert.match(a.calls.logs.join("\n"), /Whisper a répondu 401/);
  const b = make({ callWhisper: () => Promise.resolve(new Response("{}", { status: 429 })) });
  assert.equal((await handleTranscribe(req("good"), b.deps, "m")).status, 503);
  const c = make({ callWhisper: () => Promise.reject(new Error("réseau")) });
  assert.equal((await handleTranscribe(req("good"), c.deps, "m")).status, 502);
  assert.equal(c.calls.refund, 1);
});

test("aucune parole reconnue : 422 et transcription rendue", async () => {
  const { deps, calls } = make({ callWhisper: () => Promise.resolve(new Response(JSON.stringify({ text: "  " }), { status: 200 })) });
  assert.equal((await handleTranscribe(req("good"), deps, "m")).status, 422);
  assert.equal(calls.refund, 1);
});

test("scrub", () => {
  assert.equal(scrub("a gsk_abc b"), "a [clé] b");
});
