// Secrets Supabase, lus côté serveur uniquement et jamais écrits dans les journaux.
import { environmentOf } from "./geniuspay.ts";

const read = (name: string) => (Deno.env.get(name) ?? "").trim();

export const keys = { apiKey: read("GENIUSPAY_API_KEY"), apiSecret: read("GENIUSPAY_API_SECRET") };
export const environment = environmentOf(keys, read("GENIUSPAY_ALLOW_LIVE") === "true");
export const webhookSecret = read("GENIUSPAY_WEBHOOK_SECRET");
export const appUrl = read("APP_URL");
export const testEmails = read("GENIUSPAY_TEST_EMAILS").toLowerCase().split(",").map((e) => e.trim()).filter(Boolean);

export const notConfigured = () =>
  new Response(JSON.stringify({ error: "not_configured" }), {
    status: 503,
    headers: { "content-type": "application/json", "access-control-allow-origin": "*" },
  });
