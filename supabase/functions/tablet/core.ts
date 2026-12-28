// Logique de `tablet`, sans dépendance à Deno : testable avec `node --test`.
import { CORS, json } from "../_shared/http.ts";
import { hex, Refused, sha256, verifyDevice, verifyProof } from "./attest.ts";
import type { Curves, Device, Policy } from "./attest.ts";

export interface Deps {
  secret: string;
  curves: Curves;
  policy(): Promise<Policy>;
  register(row: { token: string; keyId: string; publicKey: string; serialHash: string | null; serialEnd: string; model: string }): Promise<string>;
  key(keyId: string): Promise<string | null>;
  seen(keyId: string, nonce: number): Promise<string>;
  /** Fin d'une libération en urgence décidée par SeNote, 0 sinon. */
  free(keyId: string): Promise<number>;
  rescue(): Promise<string[]>;
  log(m: string): void;
  now?(): number;
}

const NONCE_MS = 5 * 60_000;
/** Une tablette sans Internet garde son Premium 60 jours, comme l'horaire de l'école. */
export const OFFLINE_MS = 60 * 86_400_000;

const mac = async (secret: string, text: string) => {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(`senote-tablet:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text)))).slice(0, 40);
};
const newNonce = async (deps: Deps, now: number) => {
  const head = `${now}.${hex(crypto.getRandomValues(new Uint8Array(12)))}`;
  return `${head}.${await mac(deps.secret, head)}`;
};
/** Le moment d'un défi donné par nous il y a moins de 5 minutes, sinon null. */
const nonceTime = async (deps: Deps, nonce: unknown, now: number) => {
  if (typeof nonce !== "string" || !/^\d{13}\.[0-9a-f]{24}\.[0-9a-f]{40}$/.test(nonce)) return null;
  const cut = nonce.lastIndexOf(".");
  const at = Number(nonce.split(".")[0]);
  if (at > now || now - at > NONCE_MS) return null;
  return (await mac(deps.secret, nonce.slice(0, cut))) === nonce.slice(cut + 1) ? at : null;
};

/** Aucun compte n'est demandé ni lu : la réponse ne dépend que de la puce. */
export async function handleTablet(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  const raw = await req.text();
  if (raw.length > 80_000) return json(413, { error: "too_big" });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
    if (!body || typeof body !== "object") throw new Error();
  } catch {
    return json(400, { error: "invalid_body" });
  }
  const now = deps.now?.() ?? Date.now();
  const answer = async (state: string, keyId = "") =>
    json(200, state === "active" ? { state, now, until: now + OFFLINE_MS, freeUntil: await deps.free(keyId), rescue: await deps.rescue() } : { state, now });

  if (body.action === "challenge") return json(200, { nonce: await newNonce(deps, now) });
  const at = await nonceTime(deps, body.nonce, now);
  if (at === null) return json(400, { error: "bad_nonce" });

  if (body.action === "register") {
    if (typeof body.token !== "string" || !/^[0-9a-f]{64}$/.test(body.token)) return answer("invalid");
    const policy = await deps.policy();
    let device: Device;
    try {
      device = await verifyDevice(body.nonce as string, body.chain as string[], (body.idChain as string[] | null) ?? null, policy);
    } catch (e) {
      deps.log(`refusée : ${e instanceof Refused ? e.message : "preuve illisible"}`);
      return answer("not_genuine");
    }
    const serial = device.serial?.toUpperCase() ?? null;
    return answer(await deps.register({
      token: body.token, keyId: device.keyId, publicKey: device.publicKey, model: device.model,
      serialHash: serial ? hex(await sha256(new TextEncoder().encode(`senote-serial:${serial}`))) : null,
      serialEnd: serial ? serial.slice(-4) : "",
    }), device.keyId);
  }

  if (body.action === "prove") {
    const { keyId, signature } = body;
    if (typeof keyId !== "string" || !/^[0-9a-f]{64}$/.test(keyId) || typeof signature !== "string") return json(400, { error: "invalid_body" });
    const key = await deps.key(keyId);
    if (!key) return answer("unknown");
    if (!(await verifyProof(deps.curves, key, `senote-tablet-proof:${body.nonce}`, signature))) return answer("not_genuine");
    return answer(await deps.seen(keyId, at), keyId);
  }
  return json(400, { error: "invalid_action" });
}
