// Fournisseurs gratuits de SeNia, tous au format chat/completions compatible OpenAI.
// Sans dépendance à Deno : la configuration est lue par la fonction `env` reçue en argument.
//
// Configuration (secrets Supabase, modifiables sans republier l'app) :
//   SENIA_PROVIDERS   ordre ET activation, ex. "groq,gemini,cloudflare,openrouter" (défaut).
//                     Un nom retiré de la liste est désactivé.
//   <clés>            un fournisseur sans clé est simplement ignoré.
//   <modèles>         facultatifs, pour suivre les retraits de modèles.

export type Env = (name: string) => string | undefined;

export interface Provider {
  id: string;
  url: string;
  key: string;
  models: { text: string; vision: string };
  /** Champs propres au fournisseur, ajoutés à la requête commune. */
  adapt(body: Record<string, unknown>): Record<string, unknown>;
}

/** OpenRouter facture les autres modèles : un nom mal réglé ne doit jamais coûter. */
const freeOnly = (model: string) => (model === "openrouter/free" || model.endsWith(":free") ? model : "openrouter/free");

export const DEFAULT_ORDER = ["groq", "gemini", "cloudflare", "openrouter"];

const registry: Record<string, (read: (name: string, fallback?: string) => string) => Provider | null> = {
  groq: (read) => {
    const key = read("GROQ_API_KEY");
    return key && {
      id: "groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      key,
      models: {
        text: read("GROQ_MODEL", "openai/gpt-oss-120b"),
        vision: read("GROQ_VISION_MODEL", "qwen/qwen3.8-27b"),
      },
      // Raisonnement réduit : il est décompté des jetons gratuits et de la longueur de réponse.
      adapt: (b) => {
        const model = String(b.model);
        if (model.startsWith("qwen/")) return { ...b, reasoning_effort: "none" };
        if (model.startsWith("openai/gpt-oss")) return { ...b, reasoning_effort: "low" };
        return b;
      },
    } || null;
  },
  gemini: (read) => {
    const key = read("GEMINI_API_KEY");
    const model = read("GEMINI_MODEL", "gemini-3.5-flash-lite");
    return key
      ? {
        id: "gemini",
        url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        key,
        models: { text: model, vision: model },
        adapt: (b) => b,
      }
      : null;
  },
  cloudflare: (read) => {
    const key = read("CLOUDFLARE_API_TOKEN");
    const account = read("CLOUDFLARE_ACCOUNT_ID");
    const model = read("CLOUDFLARE_MODEL", "@cf/google/gemma-4-26b-a4b-it");
    return key && account
      ? {
        id: "cloudflare",
        url: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/v1/chat/completions`,
        key,
        models: { text: model, vision: read("CLOUDFLARE_VISION_MODEL", model) },
        adapt: ({ max_tokens, ...b }) => ({
          ...b,
          max_completion_tokens: max_tokens,
          chat_template_kwargs: { enable_thinking: false },
        }),
      }
      : null;
  },
  openrouter: (read) => {
    const key = read("OPENROUTER_API_KEY");
    const model = freeOnly(read("OPENROUTER_MODEL", "openrouter/free"));
    // « deny » : seulement des hébergeurs qui ne conservent pas les messages.
    const dataCollection = read("OPENROUTER_DATA_COLLECTION", "deny") === "allow" ? "allow" : "deny";
    return key
      ? {
        id: "openrouter",
        url: "https://openrouter.ai/api/v1/chat/completions",
        key,
        models: { text: model, vision: freeOnly(read("OPENROUTER_VISION_MODEL", model)) },
        adapt: (b) => ({ ...b, provider: { data_collection: dataCollection } }),
      }
      : null;
  },
};

/** Liste ordonnée des fournisseurs actifs. Chacun y figure au plus une fois. */
export function loadProviders(env: Env): Provider[] {
  // Un espace ou un retour à la ligne collé avec un secret ferait refuser la clé.
  const read = (name: string, fallback = "") => (env(name) ?? "").trim() || fallback;
  const names = read("SENIA_PROVIDERS", DEFAULT_ORDER.join(",")).toLowerCase().split(",").map((n) => n.trim());
  return [...new Set(names)]
    .map((n) => (Object.hasOwn(registry, n) ? registry[n](read) : null))
    .filter((p): p is Provider => p !== null);
}
