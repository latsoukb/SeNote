// Edge Function `create-payment` : session obligatoire, renvoie la page de paiement GeniusPay.
//   supabase functions deploy create-payment
import { admin, getUser } from "../_shared/db.ts";
import { appUrl, environment, keys, notConfigured, testEmails } from "../_shared/env.ts";
import { geniusPayClient } from "../_shared/geniuspay.ts";
import { CORS } from "../_shared/http.ts";
import { handleCreatePayment } from "./core.ts";

const client = geniusPayClient(keys);

const fail = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

Deno.serve((req) => {
  if (!environment) {
    console.error("[create-payment] clés GeniusPay absentes, ou clés live sans GENIUSPAY_ALLOW_LIVE=true");
    return req.method === "OPTIONS" ? new Response(null, { status: 204, headers: CORS }) : notConfigured();
  }
  return handleCreatePayment(req, {
    environment,
    appUrl,
    testEmails,
    getUser,
    createPayment: client.createPayment,
    log: (m) => console.log(`[create-payment] ${m}`),
    isLifetime: async (userId) => {
      const { data, error } = await admin.from("profiles").select("plan").eq("id", userId).maybeSingle();
      fail(error);
      return data?.plan === "lifetime";
    },
    countRecentPending: async (userId) => {
      const { count, error } = await admin.from("payments").select("id", { count: "exact", head: true })
        .eq("user_id", userId).eq("status", "pending")
        .gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
      fail(error);
      return count ?? 0;
    },
    insertPayment: async (row) => {
      const { data, error } = await admin.from("payments")
        .insert({ ...row, provider: "geniuspay" }).select("reference").single();
      fail(error);
      return data!.reference as string;
    },
    setProviderRef: async (reference, providerRef) => {
      const { error } = await admin.from("payments").update({ provider_ref: providerRef }).eq("reference", reference);
      fail(error);
    },
    markFailed: async (reference) => {
      const { error } = await admin.from("payments").update({ status: "failed" })
        .eq("reference", reference).eq("status", "pending");
      fail(error);
    },
  });
});
