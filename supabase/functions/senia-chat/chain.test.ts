// Chaîne de fournisseurs. Lancer : node --test supabase/functions/senia-chat/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { handleChat, MAX_CONTEXT_MESSAGES } from "./core.ts";
import type { Deps } from "./core.ts";
import { loadProviders } from "./providers.ts";

const KEYS: Record<string, string> = {
  GROQ_API_KEY: "g", GEMINI_API_KEY: "m", CLOUDFLARE_API_TOKEN: "c", CLOUDFLARE_ACCOUNT_ID: "acc", OPENROUTER_API_KEY: "o",
};
const env = (extra: Record<string, string> = {}) => (n: string) => ({ ...KEYS, ...extra })[n];
const IMG = "data:image/png;base64,AAAA";

const answer = (text: string) =>
  new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`);
const full = () => new Response("quota", { status: 429 });

type Behaviour = (signal: AbortSignal) => Response | Promise<Response>;

/** `plan` : réponse de chaque fournisseur ; absent = 429. */
const make = (plan: Record<string, Behaviour>, over: Partial<Deps> = {}) => {
  const calls = { order: [] as string[], payloads: {} as Record<string, any>, consume: 0, refund: 0, logs: [] as string[] };
  const deps: Deps = {
    log: (m) => calls.logs.push(m),
    getUserId: () => Promise.resolve("u"),
    consume: () => { calls.consume++; return Promise.resolve({ allowed: true, used: 1, limit: 20 }); },
    refund: () => { calls.refund++; return Promise.resolve(); },
    imposedLevel: () => Promise.resolve(null),
    providers: loadProviders(env()),
    callProvider: async (p, payload, signal) => {
      calls.order.push(p.id);
      calls.payloads[p.id] = payload;
      return await (plan[p.id] ?? full)(signal);
    },
    ...over,
  };
  return { deps, calls };
};
const req = (body: unknown = { messages: [{ role: "user", content: "Bonjour" }] }) =>
  new Request("https://x.test/", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify(body) });

test("1 : le premier fournisseur répond, les autres ne sont pas appelés", async () => {
  const { deps, calls } = make({ groq: () => answer("A") });
  const res = await handleChat(req(), deps);
  assert.match(await res.text(), /"delta":"A"/);
  assert.deepEqual(calls.order, ["groq"]);
  assert.equal(calls.refund, 0);
});

test("2 : premier saturé, le deuxième répond sans trace de l'échec", async () => {
  const { deps, calls } = make({ gemini: () => answer("B") });
  const res = await handleChat(req(), deps);
  const body = await res.text();
  assert.equal(res.status, 200);
  assert.doesNotMatch(body, /429|quota|groq/);
  assert.deepEqual(calls.order, ["groq", "gemini"]);
  assert.equal(calls.consume, 1);
  assert.equal(calls.refund, 0);
});

test("3 : trois saturés, le quatrième répond", async () => {
  const { deps, calls } = make({ openrouter: () => answer("D") });
  assert.match(await (await handleChat(req(), deps)).text(), /"delta":"D"/);
  assert.deepEqual(calls.order, ["groq", "gemini", "cloudflare", "openrouter"]);
  assert.equal(calls.consume, 1);
});

test("4 : tous saturés, un essai chacun, message rendu, 503 saturated", async () => {
  const { deps, calls } = make({});
  const res = await handleChat(req(), deps);
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: "saturated" });
  assert.deepEqual(calls.order, ["groq", "gemini", "cloudflare", "openrouter"]);
  assert.equal(calls.refund, 1);
});

test("pannes autres que 429 : réseau, 500, 413, flux vide, erreur dans le flux", async () => {
  const bad: Behaviour[] = [
    () => Promise.reject(new Error("réseau")),
    () => new Response("x", { status: 500 }),
    () => new Response("too large", { status: 413 }),
    () => new Response("data: [DONE]\n\n"),
    () => new Response('data: {"error":{"code":429}}\n\n'),
  ];
  for (const b of bad) {
    const { deps, calls } = make({ groq: b, gemini: () => answer("ok") });
    assert.match(await (await handleChat(req(), deps)).text(), /"delta":"ok"/);
    assert.deepEqual(calls.order, ["groq", "gemini"]);
  }
});

test("fournisseur muet : abandonné après le délai", async () => {
  let aborted = false;
  const silent: Behaviour = (signal) => new Promise(() => signal.addEventListener("abort", () => (aborted = true)));
  const stuck: Behaviour = () => new Response(new ReadableStream({ start() {} }));
  for (const b of [silent, stuck]) {
    const { deps } = make({ groq: b, gemini: () => answer("ok") }, { timeoutMs: 30 });
    assert.match(await (await handleChat(req(), deps)).text(), /"delta":"ok"/);
  }
  assert.ok(aborted);
});

test("panne après le premier mot : réponse interrompue, pas de second fournisseur", async () => {
  const cut: Behaviour = () =>
    new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: "déb" } }] })}\n\ndata: {"error":{}}\n\n`);
  const { deps, calls } = make({ groq: cut });
  const body = await (await handleChat(req(), deps)).text();
  assert.match(body, /déb/);
  assert.match(body, /"error":"interrupted"/);
  assert.deepEqual(calls.order, ["groq"]);
});

test("quota utilisateur 20 et 100 atteint : 429 avant tout appel", async () => {
  for (const limit of [20, 100]) {
    const { deps, calls } = make({}, { consume: () => Promise.resolve({ allowed: false, used: limit, limit }) });
    const res = await handleChat(req(), deps);
    assert.equal(res.status, 429);
    assert.deepEqual(await res.json(), { error: "quota", used: limit, limit });
    assert.deepEqual(calls.order, []);
  }
});

test("image et document long en saturation : transmis entiers à chaque fournisseur, avec le bon modèle", async () => {
  const { deps, calls } = make({ openrouter: () => answer("vu") });
  const body = {
    messages: [{ role: "user", content: "x".repeat(4000) }],
    images: [IMG],
    documents: [{ name: "n.txt", text: "d".repeat(30_000) }],
  };
  await (await handleChat(req(body), deps)).text();
  assert.equal(calls.order.length, 4);
  for (const id of calls.order) {
    const parts = calls.payloads[id].messages.at(-1).content;
    assert.equal(parts[1].image_url.url, IMG);
    assert.ok(parts[0].text.length > 34_000);
  }
  assert.equal(calls.payloads.groq.model, "qwen/qwen3.8-27b");
  assert.equal(calls.payloads.groq.reasoning_effort, "none");
});

test("message trop long : 400, rien n'est consommé ni envoyé", async () => {
  const { deps, calls } = make({});
  assert.equal((await handleChat(req({ messages: [{ role: "user", content: "x".repeat(4001) }] }), deps)).status, 400);
  assert.equal(calls.consume, 0);
  assert.deepEqual(calls.order, []);
});

test("deux messages en même temps pendant la bascule : indépendants, un essai chacun", async () => {
  let n = 0;
  const { deps, calls } = make({
    groq: async () => { await new Promise((r) => setTimeout(r, 10)); return full(); },
    gemini: () => answer(`R${++n}`),
  });
  const bodies = await Promise.all([handleChat(req(), deps), handleChat(req(), deps)].map(async (r) => (await r).text()));
  assert.deepEqual(bodies.map((b) => b.match(/R\d/)![0]).sort(), ["R1", "R2"]);
  assert.deepEqual(calls.order.slice().sort(), ["gemini", "gemini", "groq", "groq"]);
  assert.equal(calls.consume, 2);
});

test("contexte minimal : seuls les derniers messages partent, en commençant par l'utilisateur", async () => {
  const messages = Array.from({ length: 19 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` }));
  const { deps, calls } = make({ groq: () => answer("ok") });
  await (await handleChat(req({ messages }), deps)).text();
  const sent = calls.payloads.groq.messages.slice(1);
  assert.ok(sent.length <= MAX_CONTEXT_MESSAGES);
  assert.equal(sent[0].role, "user");
  assert.equal(sent.at(-1).content, "m18");
});

test("configuration : ordre, désactivation, clé absente, doublons et noms inconnus", () => {
  const ids = (e: (n: string) => string | undefined) => loadProviders(e).map((p) => p.id);
  assert.deepEqual(ids(env()), ["groq", "gemini", "cloudflare", "openrouter"]);
  assert.deepEqual(ids(env({ SENIA_PROVIDERS: " openrouter , groq,groq,toString,inconnu " })), ["openrouter", "groq"]);
  assert.deepEqual(ids(env({ GEMINI_API_KEY: " ", CLOUDFLARE_ACCOUNT_ID: "" })), ["groq", "openrouter"]);
  assert.deepEqual(ids(() => undefined), []);
});

test("réglages propres à chaque fournisseur", async () => {
  const { deps, calls } = make({});
  await handleChat(req(), deps);
  const p = calls.payloads;
  assert.equal(p.groq.model, "openai/gpt-oss-120b");
  assert.equal(p.groq.reasoning_effort, "low");
  assert.equal("reasoning_effort" in p.gemini, false);
  assert.equal(p.cloudflare.max_completion_tokens, 1500);
  assert.equal(p.cloudflare.chat_template_kwargs.enable_thinking, false);
  assert.equal("max_tokens" in p.cloudflare, false);
  assert.deepEqual(p.openrouter.provider, { data_collection: "deny" });
});

test("aucun fournisseur configuré : saturé, sans erreur technique", async () => {
  const { deps, calls } = make({}, { providers: [] });
  const res = await handleChat(req(), deps);
  assert.deepEqual(await res.json(), { error: "saturated" });
  assert.equal(calls.refund, 1);
});
