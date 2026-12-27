// Edge Function `correction-assist` : SeNia pré-corrige une copie pour son enseignant.
//   supabase functions deploy correction-assist
// Mêmes secrets que senia-chat. Les copies sont des données d'élèves : Gemini (offre gratuite, qui peut
// réutiliser ce qu'on lui envoie) est écarté par défaut ; CORRECTION_PROVIDERS change la liste.
import { createClient } from "npm:@supabase/supabase-js@2";
import { loadProviders } from "../senia-chat/providers.ts";
import { handleAssist } from "./core.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false },
});
const env = (name: string) =>
  name === "SENIA_PROVIDERS" ? Deno.env.get("CORRECTION_PROVIDERS") || "groq,cloudflare,openrouter" : Deno.env.get(name);

Deno.serve((req) =>
  handleAssist(req, {
    getUserId: async (token) => (await admin.auth.getUser(token)).data.user?.id ?? null,
    context: async (userId, devoir, student) => {
      const { data, error } = await admin.rpc("devoir_assist_context", { p_user: userId, p_devoir: devoir, p_student: student });
      if (error) throw new Error(error.message);
      return data;
    },
    refund: async (userId) => {
      await admin.rpc("devoir_assist_refund", { p_user: userId });
    },
    providers: loadProviders(env),
    callProvider: (provider, payload, signal) =>
      fetch(provider.url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${provider.key}` },
        body: JSON.stringify(payload),
        signal,
      }),
    log: (m) => console.log(`[correction-assist] ${m}`),
  })
);
