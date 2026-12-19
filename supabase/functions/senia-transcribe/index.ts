// Edge Function `senia-transcribe` : voix → texte pour SeNia (Premium), via Groq Whisper.
//
// Secrets (Supabase → Edge Functions → Secrets) — jamais dans le code :
//   GROQ_API_KEY        la même clé que `senia-chat`
//   GROQ_WHISPER_MODEL  facultatif (défaut : whisper-large-v3-turbo)
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis automatiquement par Supabase.
//
// Déploiement (le contrôle du jeton reste actif, pas de --no-verify-jwt) :
//   supabase functions deploy senia-transcribe --project-ref yftgvqbqrflqcikmotcm
import { createClient } from "npm:@supabase/supabase-js@2";
import { DAILY_LIMIT, handleTranscribe } from "./core.ts";

const groqKey = (Deno.env.get("GROQ_API_KEY") ?? "").trim();
const model = Deno.env.get("GROQ_WHISPER_MODEL") ?? "whisper-large-v3-turbo";
const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false, autoRefreshToken: false },
});

console.log(
  `[senia-transcribe] config : GROQ_API_KEY ${groqKey ? "présente" : "ABSENTE"}, modèle ${model}, plafond ${DAILY_LIMIT}/jour`,
);

Deno.serve(async (req) => {
  try {
    if (!groqKey && req.method === "POST") {
      console.error("[senia-transcribe] GROQ_API_KEY absente des secrets");
      return new Response(JSON.stringify({ error: "not_configured" }), {
        status: 503,
        headers: { "content-type": "application/json", "access-control-allow-origin": "*" },
      });
    }
    return await handleTranscribe(req, {
      log: (m) => console.error(`[senia-transcribe] ${m}`),
      getUserId: async (token) => {
        const { data, error } = await admin.auth.getUser(token);
        if (error) throw new Error(`auth ${error.status ?? "?"} ${error.message}`);
        return data.user?.id ?? null;
      },
      isPremium: async (userId) => {
        const { data, error } = await admin.rpc("senia_is_premium", { p_user: userId });
        if (error) throw new Error(`rpc ${error.code ?? "?"} ${error.message}`);
        return data === true;
      },
      consume: async (userId) => {
        const { data, error } = await admin.rpc("consume_senia_voice", { p_user: userId });
        if (error) throw new Error(`rpc ${error.code ?? "?"} ${error.message}${error.hint ? ` | ${error.hint}` : ""}`);
        const row = Array.isArray(data) ? data[0] : data;
        if (!row || typeof row.allowed !== "boolean") throw new Error(`réponse inattendue : ${JSON.stringify(data)}`);
        return { allowed: row.allowed, used: row.used, limit: row.daily_limit };
      },
      refund: async (userId) => {
        await admin.rpc("refund_senia_voice", { p_user: userId });
      },
      callWhisper: (form) =>
        fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
          method: "POST",
          headers: { authorization: `Bearer ${groqKey}` },
          body: form,
        }),
    }, model);
  } catch (e) {
    console.error(`[senia-transcribe] exception non gérée : ${e instanceof Error ? e.message : String(e)}`);
    return new Response(JSON.stringify({ error: "internal" }), {
      status: 500,
      headers: { "content-type": "application/json", "access-control-allow-origin": "*" },
    });
  }
});
