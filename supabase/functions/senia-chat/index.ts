// Edge Function `senia-chat` : SenIA grand public (Groq, quota par utilisateur).
// Déploiement (le JWT est vérifié par la passerelle ET relu ici) :
//   supabase functions deploy senia-chat
//   supabase secrets set GROQ_API_KEY=<clé Groq>
// Variables d'environnement (jamais dans le code ni dans l'app) :
//   GROQ_API_KEY       clé Groq, serveur uniquement
//   GROQ_MODEL         modèle texte   (défaut : llama-3.3-70b-versatile — modèle « production » de Groq)
//   GROQ_VISION_MODEL  modèle image   (défaut : qwen/qwen3.8-27b — le modèle vision de la doc Groq, à vérifier)
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY : fournies automatiquement par Supabase.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleChat } from "./core.ts";

const groqKey = (Deno.env.get("GROQ_API_KEY") ?? "").trim(); // un espace ou retour à la ligne collé avec le secret ferait refuser la clé
const models = {
  text: Deno.env.get("GROQ_MODEL") ?? "llama-3.3-70b-versatile",
  vision: Deno.env.get("GROQ_VISION_MODEL") ?? "qwen/qwen3.8-27b",
};

const admin = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  { auth: { persistSession: false } },
);

// Au démarrage : seulement des booléens et des noms de modèles, jamais de valeur secrète.
console.log(
  `[senia-chat] config : GROQ_API_KEY ${groqKey ? "présente" : "ABSENTE"}, ` +
    `SUPABASE_SERVICE_ROLE_KEY ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ? "présente" : "ABSENTE"}, ` +
    `modèles ${models.text} / ${models.vision}`,
);

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (e) {
    // Dernier filet : une exception ne doit jamais sortir sans message dans les journaux.
    console.error(`[senia-chat] exception non gérée : ${e instanceof Error ? e.message : String(e)}`);
    return new Response(JSON.stringify({ error: "internal" }), {
      status: 500,
      headers: { "content-type": "application/json", "access-control-allow-origin": "*" },
    });
  }
});

function handle(req: Request): Promise<Response> | Response {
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
      if (error) throw new Error(`auth ${error.status ?? "?"} ${error.message}`);
      return data.user?.id ?? null;
    },
    consume: async (userId) => {
      const { data, error } = await admin.rpc("consume_senia_message", { p_user: userId });
      if (error) {
        throw new Error(`rpc ${error.code ?? "?"} ${error.message}${error.details ? ` | ${error.details}` : ""}${error.hint ? ` | ${error.hint}` : ""}`);
      }
      const row = Array.isArray(data) ? data[0] : data;
      if (!row || typeof row.allowed !== "boolean") throw new Error(`réponse inattendue de consume_senia_message : ${JSON.stringify(data)}`);
      return { allowed: row.allowed, used: row.used, limit: row.daily_limit };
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
}
