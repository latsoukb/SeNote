// Edge Function `webhook-paiement` : notifications GeniusPay.
// Sans JWT (un webhook n'a pas de session, la signature fait foi) :
//   supabase functions deploy webhook-paiement --no-verify-jwt
import { apply, findPayment, setProviderStatus } from "../_shared/db.ts";
import { environment, keys, notConfigured, webhookSecret } from "../_shared/env.ts";
import { geniusPayClient } from "../_shared/geniuspay.ts";
import { handleWebhook } from "./core.ts";

const client = geniusPayClient(keys);

Deno.serve((req) => {
  if (!environment || !webhookSecret) {
    // Mal configuré : on refuse tout plutôt que d'accepter sans vérifier.
    console.error("[webhook-paiement] secrets GeniusPay absents ou refusés");
    return notConfigured();
  }
  return handleWebhook(req, {
    environment,
    secret: webhookSecret,
    findPayment,
    apply,
    setProviderStatus,
    getPayment: client.getPayment,
    log: (m) => console.log(`[webhook-paiement] ${m}`),
  });
});
