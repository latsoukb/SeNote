// Logique de `senia-transcribe` (voix → texte, Premium), sans dépendance à Deno : testable avec `node --test`.
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
export const DAILY_LIMIT = 40;
const AUDIO_TYPES = /^audio\/(webm|ogg|mp4|mpeg|mpga|mp3|wav|x-wav|wave|m4a|x-m4a|aac|flac)(;.*)?$/i;

export interface Deps {
  getUserId(token: string): Promise<string | null>;
  isPremium(userId: string): Promise<boolean>;
  consume(userId: string): Promise<{ allowed: boolean; used: number; limit: number }>;
  refund(userId: string): Promise<void>;
  /** Envoie l'audio à Groq Whisper (multipart) ; renvoie la réponse brute. */
  callWhisper(form: FormData): Promise<Response>;
  log(message: string): void;
}

export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
};

/** Retire tout ce qui ressemble à un secret avant d'écrire dans les journaux, et borne la taille. */
export function scrub(text: unknown, max = 300): string {
  return String(text ?? "")
    .replace(/gsk_[A-Za-z0-9_-]+/g, "[clé]")
    .replace(/Bearer\s+[^\s"']+/gi, "Bearer [masqué]")
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, "[jeton]")
    .replace(/\s+/g, " ")
    .slice(0, max);
}
const errMessage = (e: unknown) => scrub(e instanceof Error ? e.message : e);

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });

export async function handleTranscribe(req: Request, deps: Deps, model: string): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const userId = token
    ? await deps.getUserId(token).catch((e) => {
      deps.log(`getUser a échoué : ${errMessage(e)}`);
      return null;
    })
    : null;
  if (!userId) return json(401, { error: "unauthorized" });

  // Premium vérifié ICI, côté serveur : l'app ne fait que refléter cette décision.
  const premium = await deps.isPremium(userId).catch((e) => {
    deps.log(`lecture du statut Premium échouée : ${errMessage(e)}`);
    return null;
  });
  if (premium === null) return json(500, { error: "premium_unavailable" });
  if (!premium) return json(403, { error: "premium_required" });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json(400, { error: "invalid_form" });
  }
  const file = form.get("audio");
  if (!(file instanceof File) || file.size === 0) return json(400, { error: "invalid_input", detail: "audio manquant" });
  if (file.size > MAX_AUDIO_BYTES) return json(413, { error: "too_large", max: MAX_AUDIO_BYTES });
  if (file.type && !AUDIO_TYPES.test(file.type)) return json(400, { error: "invalid_input", detail: "format audio non pris en charge" });
  const language = form.get("language");

  const quota = await deps.consume(userId).catch((e) => {
    deps.log(`consume_senia_voice a échoué : ${errMessage(e)}`);
    return null;
  });
  if (!quota) return json(500, { error: "quota_unavailable" });
  if (!quota.allowed) return json(429, { error: "quota", used: quota.used, limit: quota.limit });

  const out = new FormData();
  out.set("file", file, file.name || "audio.webm");
  out.set("model", model);
  out.set("response_format", "json");
  out.set("temperature", "0");
  if (typeof language === "string" && /^[a-z]{2}$/.test(language)) out.set("language", language);

  let upstream: Response;
  try {
    upstream = await deps.callWhisper(out);
  } catch (e) {
    deps.log(`Whisper injoignable : ${errMessage(e)}`);
    await deps.refund(userId).catch(() => {});
    return json(502, { error: "upstream_unreachable" });
  }
  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => "");
    deps.log(`Whisper a répondu ${upstream.status} : ${scrub(detail)}`);
    await deps.refund(userId).catch(() => {});
    return json(upstream.status === 429 ? 503 : 502, { error: upstream.status === 429 ? "busy" : "upstream_error" });
  }
  let text = "";
  try {
    text = String((await upstream.json())?.text ?? "").trim();
  } catch (e) {
    deps.log(`réponse Whisper illisible : ${errMessage(e)}`);
  }
  if (!text) {
    await deps.refund(userId).catch(() => {});
    return json(422, { error: "no_speech" });
  }
  return json(200, { text, used: quota.used, limit: quota.limit });
}
