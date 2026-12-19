// Lancer : node --test supabase/functions/senia-chat/core.test.ts   (ou `deno test`)
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGroqPayload, handleChat, validateInput } from "./core.ts";
import type { Deps } from "./core.ts";

const MODELS = { text: "t-model", vision: "v-model" };
const sseStream = (chunks: string[]) =>
  new Response(new ReadableStream({
    start(c) { chunks.forEach((x) => c.enqueue(new TextEncoder().encode(x))); c.close(); },
  }), { status: 200 });
const delta = (t: string) => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`;

const make = (over: Partial<Deps> = {}) => {
  const calls = { consume: 0, refund: 0, groq: [] as Record<string, unknown>[] };
  const deps: Deps = {
    log: () => {},
    getUserId: (t) => Promise.resolve(t === "good" ? "user-1" : null),
    consume: () => { calls.consume++; return Promise.resolve({ allowed: true, used: 3, limit: 20 }); },
    refund: () => { calls.refund++; return Promise.resolve(); },
    callGroq: (p) => { calls.groq.push(p); return Promise.resolve(sseStream([delta("Bon"), delta("jour"), "data: [DONE]\n\n"])); },
    ...over,
  };
  return { deps, calls };
};
const req = (body: unknown, token: string | null = "good", method = "POST") =>
  new Request("https://x.test/", {
    method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: method === "POST" ? JSON.stringify(body) : undefined,
  });
const ok = { messages: [{ role: "user", content: "Bonjour" }] };

test("sans jeton ou jeton invalide : 401, ni quota ni Groq", async () => {
  for (const t of [null, "bad"]) {
    const { deps, calls } = make();
    const res = await handleChat(req(ok, t), deps, MODELS);
    assert.equal(res.status, 401);
    assert.equal(calls.consume, 0);
    assert.equal(calls.groq.length, 0);
  }
});

test("OPTIONS (CORS) et méthode interdite", async () => {
  const { deps } = make();
  assert.equal((await handleChat(req(null, null, "OPTIONS"), deps, MODELS)).status, 204);
  assert.equal((await handleChat(req(null, "good", "GET"), deps, MODELS)).status, 405);
});

test("entrée invalide : 400 et rien n'est consommé", async () => {
  const bad = [
    {}, { messages: [] }, { messages: [{ role: "system", content: "x" }] },
    { messages: [{ role: "assistant", content: "x" }] },
    { messages: [{ role: "user", content: "a".repeat(5000) }] },
    { messages: ok.messages, image: "http://evil/x.png" },
    { messages: ok.messages, image: "data:text/html;base64,AAAA" },
  ];
  for (const b of bad) {
    const { deps, calls } = make();
    const res = await handleChat(req(b), deps, MODELS);
    assert.equal(res.status, 400, JSON.stringify(b).slice(0, 60));
    assert.equal(calls.consume, 0);
  }
});

test("quota dépassé : 429 avec used/limit, Groq jamais appelé", async () => {
  const { deps, calls } = make({ consume: () => Promise.resolve({ allowed: false, used: 20, limit: 20 }) });
  const res = await handleChat(req(ok), deps, MODELS);
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { error: "quota", used: 20, limit: 20 });
  assert.equal(calls.groq.length, 0);
});

test("succès : flux {delta}… puis {done, used, limit}, sans remboursement", async () => {
  const { deps, calls } = make();
  const res = await handleChat(req(ok), deps, MODELS);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /text\/event-stream/);
  const text = await res.text();
  const events = text.trim().split("\n\n").map((l) => JSON.parse(l.replace(/^data: /, "")));
  assert.deepEqual(events, [{ delta: "Bon" }, { delta: "jour" }, { done: true, used: 3, limit: 20 }]);
  assert.equal(calls.refund, 0);
});

test("lignes SSE coupées entre deux paquets : reconstituées", async () => {
  const full = delta("Salut");
  const { deps } = make({ callGroq: () => Promise.resolve(sseStream([full.slice(0, 15), full.slice(15)])) });
  const text = await (await handleChat(req(ok), deps, MODELS)).text();
  assert.match(text, /"delta":"Salut"/);
});

test("Groq en erreur : message remboursé et erreur claire", async () => {
  for (const [status, expected] of [[500, 502], [429, 503]] as const) {
    const { deps, calls } = make({ callGroq: () => Promise.resolve(new Response("x", { status })) });
    const res = await handleChat(req(ok), deps, MODELS);
    assert.equal(res.status, expected);
    assert.equal(calls.refund, 1);
  }
  const { deps, calls } = make({ callGroq: () => Promise.reject(new Error("réseau")) });
  assert.equal((await handleChat(req(ok), deps, MODELS)).status, 502);
  assert.equal(calls.refund, 1);
});

test("flux vide : message remboursé", async () => {
  const { deps, calls } = make({ callGroq: () => Promise.resolve(sseStream(["data: [DONE]\n\n"])) });
  await (await handleChat(req(ok), deps, MODELS)).text();
  assert.equal(calls.refund, 1);
});

test("historique tronqué aux 20 derniers messages ; image → modèle vision", () => {
  const messages = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` }));
  messages.push({ role: "user", content: "dernier" });
  const input = validateInput({ messages });
  assert.ok(typeof input !== "string");
  if (typeof input === "string") return;
  assert.equal(input.messages.length, 20);
  assert.equal(input.messages.at(-1)?.content, "dernier");
  const withImage = buildGroqPayload({ ...input, image: "data:image/png;base64,AAAA" }, MODELS);
  assert.equal(withImage.model, "v-model");
  assert.equal(buildGroqPayload(input, MODELS).model, "t-model");
});

test("la consigne contient le niveau d'études seulement s'il est donné", () => {
  const a = buildGroqPayload({ messages: [{ role: "user", content: "x" }], image: null, level: { level: "Tle", series: "S2" } }, MODELS);
  const b = buildGroqPayload({ messages: [{ role: "user", content: "x" }], image: null, level: null }, MODELS);
  assert.match(String(a.messages[0].content), /Tle S2/);
  assert.doesNotMatch(String(b.messages[0].content), /Niveau d'études/);
});
