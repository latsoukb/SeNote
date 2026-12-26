// Edge Function `push-message`, appelée par la base (déclencheur de push.sql), donc sans session :
//   supabase functions deploy push-message --no-verify-jwt
// Secrets : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (Web Push, gratuit).
import webpush from "npm:web-push@3.6.7";
import { admin } from "../_shared/db.ts";
import { handlePushMessage } from "./core.ts";

const publicKey = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const privateKey = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";

Deno.serve((req) => {
  if (!publicKey || !privateKey) {
    console.error("[push-message] clés VAPID absentes");
    return new Response(null, { status: 503 });
  }
  return handlePushMessage(req, {
    claim: async (id, kind) => {
      const { data, error } = await admin.rpc(kind === "notice" ? "claim_notice_push" : "claim_message_push", { p_id: id });
      if (error) throw new Error(error.message);
      return data;
    },
    // web-push chiffre et signe ; l'appel réseau passe par fetch.
    send: async (sub, payload, topic, ttl) => {
      const request = webpush.generateRequestDetails(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        {
          TTL: ttl,
          urgency: "high",
          topic,
          vapidDetails: { subject: "https://senote-20v.pages.dev", publicKey, privateKey },
        },
      );
      const res = await fetch(request.endpoint, {
        method: request.method,
        headers: request.headers,
        body: request.body,
        signal: AbortSignal.timeout(10_000),
      });
      await res.body?.cancel();
      return res.status;
    },
    forget: async (endpoint) => {
      await admin.from("push_subscriptions").delete().eq("endpoint", endpoint);
    },
    wait: (ms) => new Promise((done) => setTimeout(done, ms)),
    log: (m) => console.log(`[push-message] ${m}`),
  });
});
