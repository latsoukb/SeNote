// ─────────────────────────────────────────────────────────────────────────────
// POINT D'ADAPTATION : c'est le seul fichier à modifier pour brancher un fournisseur.
//
// Pour chaque fournisseur (221 Pay, PayDunya, Wave direct), il faut :
//   1. verifySignature : reproduire exactement le schéma de signature de SA documentation
//      (en-tête, algorithme, ce qui est signé). Toujours finir par timingSafeEqual.
//   2. parseEvent : traduire SON format de notification en PaymentEvent.
//      `ourReference` doit être la référence que NOUS avons envoyée à la création du paiement
//      (colonne payments.reference) ; `amountXof` en entier de FCFA.
//
// Les gabarits ci-dessous sont VOLONTAIREMENT fermés (ils refusent tout) : les formats réels ne
// sont pas devinés. Tant qu'un fournisseur n'est pas rempli et vérifié dans sa documentation,
// son webhook répond 401. Le mode `generic` est complet et sert de référence et de test.
// ─────────────────────────────────────────────────────────────────────────────
import { hmacSha256Hex, timingSafeEqual } from "./core.ts";
import type { PaymentEvent, ProviderAdapter } from "./core.ts";

const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};

/**
 * Mode `generic` : signature HMAC-SHA256 (hex) du corps brut, dans l'en-tête `x-signature`
 * (préfixe `sha256=` toléré), avec le secret PAYMENT_WEBHOOK_SECRET.
 * Corps attendu : { reference, provider_ref, status, amount, currency }.
 */
export const genericAdapter: ProviderAdapter = {
  async verifySignature(headers, rawBody, secret) {
    const received = (headers.get("x-signature") ?? "").replace(/^sha256=/i, "").trim().toLowerCase();
    if (!received || !secret) return false;
    return timingSafeEqual(received, await hmacSha256Hex(secret, rawBody));
  },
  parseEvent(body): PaymentEvent | null {
    const b = asRecord(body);
    const status = ({ succeeded: "succeeded", success: "succeeded", paid: "succeeded",
      failed: "failed", refunded: "refunded" } as Record<string, PaymentEvent["status"]>)[String(b.status)];
    if (!status) return null;
    return {
      ourReference: String(b.reference ?? ""),
      providerRef: String(b.provider_ref ?? ""),
      status,
      amountXof: Number(b.amount),
      currency: String(b.currency ?? "XOF"),
    };
  },
};

/** Gabarit fermé : à remplir avec la documentation du fournisseur choisi. */
const notImplemented = (name: string): ProviderAdapter => ({
  verifySignature() {
    console.error(`[webhook-paiement] adapter « ${name} » non implémenté : requête refusée`);
    return Promise.resolve(false);
  },
  parseEvent() {
    return null; // TODO : mapper le format du fournisseur vers PaymentEvent
  },
});

export const ADAPTERS: Record<string, ProviderAdapter> = {
  generic: genericAdapter,
  wave: notImplemented("wave"),         // TODO : doc Wave (signature + format de notification)
  paydunya: notImplemented("paydunya"), // TODO : doc PayDunya (Wave + Orange Money via l'agrégateur)
  "221pay": notImplemented("221pay"),   // TODO : doc 221 Pay
};
