// Edge Function `senia-chat` : SeNia grand public (fournisseurs gratuits en chaîne, quota par utilisateur).
// Déploiement (le JWT est vérifié par la passerelle ET relu ici) :
//   supabase functions deploy senia-chat
//   supabase secrets set GROQ_API_KEY=… GEMINI_API_KEY=… CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… OPENROUTER_API_KEY=…
// Toutes les clés restent côté serveur. Ordre, activation et modèles : voir providers.ts.
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournies automatiquement par Supabase.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleChat } from "./core.ts";
import { loadProviders } from "./providers.ts";

const admin = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  { auth: { persistSession: false } },
);

// La configuration est relue à chaque requête : un secret changé s'applique sans rien republier.
const providersNow = () => loadProviders((name) => Deno.env.get(name));

// Au démarrage : seulement des booléens et des noms, jamais de valeur secrète.
console.log(
  `[senia-chat] config : SUPABASE_SERVICE_ROLE_KEY ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ? "présente" : "ABSENTE"}, ` +
    `fournisseurs ${providersNow().map((p) => `${p.id} (${p.models.text} / ${p.models.vision})`).join(", ") || "AUCUN"}`,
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

function handle(req: Request): Promise<Response> {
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
    imposedLevel: async (userId) => {
      const { data, error } = await admin.rpc("senia_context", { p_user: userId });
      if (error) throw new Error(`rpc ${error.code ?? "?"} ${error.message}`);
      return data ?? null;
    },
    providers: providersNow(),
    callProvider: (provider, payload, signal) =>
      fetch(provider.url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${provider.key}` },
        body: JSON.stringify(payload),
        signal,
      }),
  });
}
