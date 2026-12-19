// Edge Function `senia-chat` : SenIA grand public (Groq, quota par utilisateur).
// Déploiement (le JWT est vérifié par la passerelle ET relu ici) :
//   supabase functions deploy senia-chat
//   supabase secrets set GROQ_API_KEY=<clé Groq>
// Variables d'environnement (jamais dans le code ni dans l'app) :
//   GROQ_API_KEY       clé Groq, serveur uniquement
//   GROQ_MODEL         modèle texte   (défaut : llama-3.3-70b-versatile — à vérifier sur la console Groq)
//   GROQ_VISION_MODEL  modèle image   (défaut : meta-llama/llama-4-scout-17b-16e-instruct — à vérifier)
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY : fournies automatiquement par Supabase.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleChat } from "./core.ts";

const groqKey = Deno.env.get("GROQ_API_KEY") ?? "";
const models = {
  text: Deno.env.get("GROQ_MODEL") ?? "llama-3.3-70b-versatile",
  vision: Deno.env.get("GROQ_VISION_MODEL") ?? "meta-llama/llama-4-scout-17b-16e-instruct",
};

const admin = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  { auth: { persistSession: false } },
);

Deno.serve((req) => {
  if (!groqKey) {
    console.error("[senia-chat] GROQ_API_KEY absente");
    return new Response(JSON.stringify({ error: "not_configured" }), {
      status: 503,
      headers: { "content-type": "application/json", "access-control-allow-origin": "*" },
    });
  }
  return handleChat(req, {
    log: (m) => console.log(`[senia-chat] ${m}`),
    getUserId: async (token) => {
      const { data, error } = await admin.auth.getUser(token);
      return error ? null : data.user?.id ?? null;
    },
    consume: async (userId) => {
      const { data, error } = await admin.rpc("consume_senia_message", { p_user: userId });
      if (error) throw new Error(error.message);
      const row = Array.isArray(data) ? data[0] : data;
      return { allowed: Boolean(row.allowed), used: row.used, limit: row.daily_limit };
    },
    refund: async (userId) => {
      await admin.rpc("refund_senia_message", { p_user: userId });
    },
    callGroq: (payload) =>
      fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${groqKey}` },
        body: JSON.stringify(payload),
      }),
  }, models);
});
