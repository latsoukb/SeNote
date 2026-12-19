// Logique du webhook, sans dépendance à Deno ni à Supabase : testable avec `node --test`.

/** Événement de paiement normalisé, quel que soit le fournisseur. */
export interface PaymentEvent {
  /** Notre référence (colonne payments.reference), renvoyée par le fournisseur. */
  ourReference: string;
  /** Référence de la transaction chez le fournisseur. */
  providerRef: string;
  status: "succeeded" | "failed" | "refunded";
  amountXof: number;
  currency: string;
}

/** Ce qu'un fournisseur doit fournir : le SEUL endroit à adapter (voir adapter.ts). */
export interface ProviderAdapter {
  /** Vrai seulement si la requête vient bien du fournisseur. En cas de doute : false. */
  verifySignature(headers: Headers, rawBody: string, secret: string): Promise<boolean>;
  /** Transforme le corps du fournisseur en événement normalisé ; null si non pertinent. */
  parseEvent(body: unknown): PaymentEvent | null;
}

export type ApplyResult =
  | "applied" | "already_applied" | "refund_recorded" | "failed_recorded"
  | "ignored" | "unknown_reference" | "amount_mismatch";

export interface Deps {
  adapter: ProviderAdapter;
  providerName: string;
  secret: string;
  /** Appelle public.apply_payment_event (service_role). Lève une erreur si la base échoue. */
  apply(e: PaymentEvent & { provider: string }): Promise<ApplyResult>;
  log(message: string): void;
}

const encoder = new TextEncoder();

export const toHex = (buf: ArrayBuffer): string =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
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

/**
 * Flux commun : méthode → signature → événement → base.
 * 401 signature fausse · 400 corps illisible · 500 erreur base (le fournisseur réessaiera) ·
 * 200 pour tout le reste (y compris référence inconnue ou montant faux : réessayer n'y changerait rien).
 */
export async function handleWebhook(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const raw = await req.text();
  let valid = false;
  try {
    valid = await deps.adapter.verifySignature(req.headers, raw, deps.secret);
  } catch {
    valid = false;
  }
  if (!valid) {
    deps.log("signature invalide");
    return json(401, { error: "invalid_signature" });
  }

  let event: PaymentEvent | null;
  try {
    event = deps.adapter.parseEvent(JSON.parse(raw));
  } catch {
    return json(400, { error: "invalid_body" });
  }
  if (!event) return json(200, { result: "ignored" });

  if (
    event.currency !== "XOF" || !Number.isInteger(event.amountXof) ||
    !event.ourReference || !event.providerRef
  ) {
    deps.log("événement incomplet ou hors XOF");
    return json(200, { result: "ignored" });
  }

  try {
    const result = await deps.apply({ ...event, provider: deps.providerName });
    deps.log(`ref=${event.ourReference} status=${event.status} -> ${result}`);
    return json(200, { result });
  } catch (err) {
    deps.log(`erreur base: ${err instanceof Error ? err.message : "inconnue"}`);
    return json(500, { error: "server_error" });
  }
}
