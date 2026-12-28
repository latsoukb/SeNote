// Edge Function `tablet` : prouve qu'une tablette est une vraie tablette SeNote, et active son Premium à vie.
// Appelée avant toute connexion : le contrôle du jeton est coupé, la preuve de la puce le remplace.
//   supabase functions deploy tablet --project-ref yftgvqbqrflqcikmotcm --no-verify-jwt
import { createClient } from "npm:@supabase/supabase-js@2";
import { p256, p384 } from "npm:@noble/curves@1.9.7/nist.js";
import { json } from "../_shared/http.ts";
import type { Policy } from "./attest.ts";
import { handleTablet } from "./core.ts";
import { APP_SIGNATURE, ROOTS } from "./trust.ts";

const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
if (!secret) throw new Error("SUPABASE_SERVICE_ROLE_KEY absente");
const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", secret, { auth: { persistSession: false, autoRefreshToken: false } });
const rpc = async (name: string, args: Record<string, unknown> = {}) => {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw new Error(`rpc ${name} ${error.code ?? "?"} ${error.message}`);
  return data;
};

// Certificats que Google a révoqués (clés de puces volées). Relus toutes les heures ; injoignables = pas d'activation.
let list: { at: number; revoked: Set<string> } | null = null;
const revoked = async () => {
  if (list && Date.now() - list.at < 3_600_000) return list.revoked;
  const res = await fetch("https://android.googleapis.com/attestation/status", { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`liste de révocation ${res.status}`);
  const { entries } = await res.json();
  if (!entries || typeof entries !== "object") throw new Error("liste de révocation illisible");
  list = { at: Date.now(), revoked: new Set(Object.keys(entries).map((k) => k.toLowerCase().replace(/^0+/, ""))) };
  return list.revoked;
};

Deno.serve(async (req) => {
  try {
    return await handleTablet(req, {
      secret,
      curves: { p256, p384 },
      log: (m) => console.log(`[tablet] ${m}`),
      policy: async (): Promise<Policy> => ({ curves: { p256, p384 }, roots: ROOTS, revoked: await revoked(), packageName: "com.senote.tablet", signature: APP_SIGNATURE }),
      register: (r) => rpc("tablet_register", { p_token: r.token, p_key_id: r.keyId, p_public_key: r.publicKey, p_serial_hash: r.serialHash, p_serial_end: r.serialEnd, p_model: r.model }),
      key: (keyId) => rpc("tablet_key", { p_key_id: keyId }),
      seen: (keyId, nonce) => rpc("tablet_seen", { p_key_id: keyId, p_nonce: nonce }),
      free: async (keyId) => Number(await rpc("tablet_free", { p_key_id: keyId })) || 0,
      rescue: async () => (await rpc("tablet_rescue")) ?? [],
    });
  } catch (e) {
    console.error(`[tablet] ${e instanceof Error ? e.message : String(e)}`);
    return json(503, { error: "unavailable" });
  }
});
