// Edge Function `webhook-paiement` : reçoit la confirmation du fournisseur de paiement.
// Déploiement (sans JWT : un webhook n'a pas de jeton utilisateur, la signature fait foi) :
//   supabase functions deploy webhook-paiement --no-verify-jwt
// Variables d'environnement (jamais dans le code) :
//   PAYMENT_PROVIDER        generic | wave | paydunya | 221pay
//   PAYMENT_WEBHOOK_SECRET  secret de signature du fournisseur
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY : fournies automatiquement par Supabase.
import { createClient } from "npm:@supabase/supabase-js@2";
import { ADAPTERS } from "./adapter.ts";
import { handleWebhook } from "./core.ts";

const provider = Deno.env.get("PAYMENT_PROVIDER") ?? "";
const secret = Deno.env.get("PAYMENT_WEBHOOK_SECRET") ?? "";
const adapter = ADAPTERS[provider];

// Clé service_role : lue ici, côté serveur uniquement.
const supabase = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  { auth: { persistSession: false } },
);

Deno.serve((req) => {
  if (!adapter || !secret) {
    // Mal configuré : on refuse tout plutôt que d'accepter sans vérifier.
    console.error("[webhook-paiement] PAYMENT_PROVIDER inconnu ou PAYMENT_WEBHOOK_SECRET absent");
    return new Response(JSON.stringify({ error: "not_configured" }), {
      status: 503,
      headers: { "content-type": "application/json" },
    });
  }
  return handleWebhook(req, {
    adapter,
    providerName: provider,
    secret,
    log: (m) => console.log(`[webhook-paiement] ${m}`),
    apply: async (e) => {
      const { data, error } = await supabase.rpc("apply_payment_event", {
        p_reference: e.ourReference,
        p_provider: e.provider,
        p_provider_ref: e.providerRef,
        p_status: e.status,
        p_amount_xof: e.amountXof,
      });
      if (error) throw new Error(error.message);
      return data;
    },
  });
});
