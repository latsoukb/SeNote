// Webhook GeniusPay, sans dépendance à Deno ni à Supabase : testable avec `node --test`.
//
// Signature (doc GeniusPay) : HMAC-SHA256(timestamp + "." + corps JSON, secret), en hexadécimal,
// dans X-Webhook-Signature ; l'horodatage dans X-Webhook-Timestamp, toléré à 5 minutes près.
// Le contenu signé ne sert qu'à retrouver NOTRE ligne : le statut est relu chez GeniusPay.
import { reconcile } from "../_shared/reconcile.ts";
import type { PaymentRow, ReconcileDeps } from "../_shared/reconcile.ts";

export const TOLERANCE_SECONDS = 300;

export interface Deps extends ReconcileDeps {
  secret: string;
  findPayment(column: "reference" | "provider_ref", value: string): Promise<PaymentRow | null>;
  /** Heure actuelle en secondes (remplaçable dans les tests). */
  now?: () => number;
}

const encoder = new TextEncoder();

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Comparaison en temps constant (évite de révéler la signature par le temps de réponse). */
export function timingSafeEqual(a: string, b: string): boolean {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};

/**
 * 401 signature fausse ou horodatage périmé · 400 corps illisible · 500 base ou GeniusPay
 * injoignable (à réessayer) · 200 pour tout le reste (réessayer n'y changerait rien).
 */
export async function handleWebhook(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const raw = await req.text();
  const timestamp = req.headers.get("x-webhook-timestamp") ?? "";
  const received = (req.headers.get("x-webhook-signature") ?? "").replace(/^sha256=/i, "").trim().toLowerCase();
  if (!deps.secret || !received || !/^\d+$/.test(timestamp) ||
    !timingSafeEqual(received, await hmacSha256Hex(deps.secret, `${timestamp}.${raw}`))) {
    deps.log("signature invalide");
    return json(401, { error: "invalid_signature" });
  }
  const now = deps.now?.() ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - Number(timestamp)) > TOLERANCE_SECONDS) {
    deps.log("horodatage hors tolérance");
    return json(401, { error: "stale_timestamp" });
  }

  let body: Record<string, unknown>;
  try {
    body = asRecord(JSON.parse(raw));
  } catch {
    return json(400, { error: "invalid_body" });
  }

  const event = String(body.event ?? req.headers.get("x-webhook-event") ?? "");
  if (!event.startsWith("payment.")) return json(200, { result: "ignored" });

  // GeniusPay n'envoie pas toujours l'environnement (vu en sandbox, contrairement à la doc). Absent,
  // on continue : `reconcile` le vérifie de toute façon sur la transaction relue chez GeniusPay.
  const environment = String(body.environment || req.headers.get("x-webhook-environment") || "");
  if (environment && environment !== deps.environment) {
    deps.log(`${event} « ${environment} » ignoré : fonction en ${deps.environment}`);
    return json(200, { result: "wrong_environment" });
  }

  const data = asRecord(body.data);
  const meta = asRecord(data.metadata);
  const ourRef = String(meta.reference ?? "");
  const providerRef = String(data.reference ?? "");

  try {
    const row = ourRef
      ? await deps.findPayment("reference", ourRef)
      : providerRef
      ? await deps.findPayment("provider_ref", providerRef)
      : null;
    if (!row) {
      deps.log("paiement inconnu");
      return json(200, { result: "unknown_reference" });
    }
    if (
      (data.amount !== undefined && Number(data.amount) !== row.amount_xof) ||
      (data.currency !== undefined && data.currency !== "XOF") ||
      (meta.plan !== undefined && meta.plan !== row.plan) ||
      (meta.user_id !== undefined && row.user_id !== null && meta.user_id !== row.user_id)
    ) {
      deps.log(`ref=${row.reference} montant, plan ou compte différent : ignoré`);
      return json(200, { result: "mismatch" });
    }
    deps.log(`${event} reçu pour ref=${row.reference}`);
    return json(200, { result: await reconcile(row, deps) });
  } catch (err) {
    deps.log(`erreur : ${err instanceof Error ? err.message : "inconnue"}`);
    return json(500, { error: "server_error" });
  }
}
