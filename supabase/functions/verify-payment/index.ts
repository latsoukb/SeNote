// Edge Function `verify-payment` : session obligatoire, confirme un paiement au retour dans l'app.
//   supabase functions deploy verify-payment
import { apply, findPayment, getUser, setProviderStatus } from "../_shared/db.ts";
import { environment, keys, notConfigured } from "../_shared/env.ts";
import { geniusPayClient } from "../_shared/geniuspay.ts";
import { CORS } from "../_shared/http.ts";
import { handleVerifyPayment } from "./core.ts";

const client = geniusPayClient(keys);

Deno.serve((req) => {
  if (!environment) {
    console.error("[verify-payment] clés GeniusPay absentes, ou clés live sans GENIUSPAY_ALLOW_LIVE=true");
    return req.method === "OPTIONS" ? new Response(null, { status: 204, headers: CORS }) : notConfigured();
  }
  return handleVerifyPayment(req, {
    environment,
    getUser,
    findPayment,
    apply,
    setProviderStatus,
    getPayment: client.getPayment,
    log: (m) => console.log(`[verify-payment] ${m}`),
  });
});
