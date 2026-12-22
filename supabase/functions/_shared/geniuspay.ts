// Ce que les trois fonctions de paiement partagent. Sans dépendance à Deno : testable avec `node --test`.
// Doc : https://v4.geniuspay.ci/doc

export const GENIUSPAY_BASE = "https://geniuspay.ci/api/v1/merchant";

/** Seuls tarifs possibles (FCFA). Identiques à la contrainte `payments_amount_matches_plan`. */
export const PLAN_AMOUNTS = { monthly: 1500, yearly: 9900, lifetime: 20000 } as const;
export type Plan = keyof typeof PLAN_AMOUNTS;
export const isPlan = (v: unknown): v is Plan => typeof v === "string" && Object.hasOwn(PLAN_AMOUNTS, v);

export type Environment = "sandbox" | "live";

export interface Keys {
  apiKey: string;
  apiSecret: string;
}

/**
 * Paires de préfixes (clé publique, clé secrète) acceptées en sandbox. Le tableau de bord GeniusPay
 * délivre `sk_sandbox_` / `ss_sandbox_` ; la doc annonce `pk_sandbox_` / `sk_sandbox_`.
 */
const SANDBOX_PREFIXES = [["sk_sandbox_", "ss_sandbox_"], ["pk_sandbox_", "sk_sandbox_"]];

/**
 * Environnement des clés. Les clés live sont refusées tant que `allowLive` est faux ;
 * des clés absentes, mélangées, inversées ou inconnues sont refusées (null).
 */
export function environmentOf({ apiKey, apiSecret }: Keys, allowLive: boolean): Environment | null {
  if (SANDBOX_PREFIXES.some(([k, s]) => apiKey.startsWith(k) && apiSecret.startsWith(s))) return "sandbox";
  if (allowLive && apiKey.startsWith("pk_live_") && apiSecret.startsWith("sk_live_")) return "live";
  return null;
}

/** Objet `data` d'un paiement GeniusPay (seuls les champs que nous lisons). */
export interface GeniusPayment {
  reference?: string;
  amount?: number | string;
  currency?: string;
  status?: string;
  environment?: string;
  checkout_url?: string;
  payment_url?: string;
  metadata?: Record<string, unknown> | null;
}

export interface GeniusPayClient {
  createPayment(body: Record<string, unknown>): Promise<GeniusPayment>;
  getPayment(reference: string): Promise<GeniusPayment>;
}

export function geniusPayClient(keys: Keys, fetchImpl: typeof fetch = fetch): GeniusPayClient {
  const call = async (path: string, init: RequestInit): Promise<GeniusPayment> => {
    const res = await fetchImpl(`${GENIUSPAY_BASE}${path}`, {
      ...init,
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "x-api-key": keys.apiKey,
        "x-api-secret": keys.apiSecret,
      },
      signal: AbortSignal.timeout(15_000),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.data) {
      // Code d'erreur seulement : jamais les en-têtes, qui portent les clés.
      throw new Error(`GeniusPay ${res.status} ${body?.error?.code ?? "réponse illisible"}`);
    }
    return body.data as GeniusPayment;
  };
  return {
    createPayment: (body) => call("/payments", { method: "POST", body: JSON.stringify(body) }),
    getPayment: (reference) => call(`/payments/${encodeURIComponent(reference)}`, { method: "GET" }),
  };
}
