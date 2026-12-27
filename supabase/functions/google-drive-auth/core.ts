// Autorisation Google Drive : le secret reste ici. Testable sans Deno (voir supabase/tests/drive-auth.test.ts).
//   GET ?config=1        → identifiant client public (503 tant que les secrets manquent)
//   GET ?code&state      → retour de Google, renvoyé vers l'application (adresses autorisées seulement)
//   POST {action}        → échange ou renouvellement du jeton, session SeNote obligatoire
//   POST ?school=1       → même échange pour l'édition école, qui n'a pas de compte SeNote : son propre
//                          client Google, et seulement un code ou un jeton que Google a déjà donné
import { CORS, json, openSession, type User } from "../_shared/http.ts";

export interface DriveDeps {
  clientId: string;
  clientSecret: string;
  redirectUri: string; // l'adresse de cette fonction
  returnUrls: string[];
  /** `relay` : l'ancien serveur, qui détient le secret école tant qu'il n'est pas posé ici. */
  school?: { clientId: string; clientSecret: string; redirectUris: string[]; relay?: string };
  getUser: (token: string) => Promise<User | null>;
  fetch: typeof fetch;
}

const allowed = (url: string, list: string[]) => {
  try {
    const u = new URL(url);
    return !u.username && !u.search && !u.hash && list.includes(u.href);
  } catch {
    return false;
  }
};

const returnUrlOf = (state: string): string => {
  try {
    return String(JSON.parse(atob(state.replace(/-/g, "+").replace(/_/g, "/"))).r);
  } catch {
    return "";
  }
};

const google = async (deps: DriveDeps, params: URLSearchParams) =>
  answer(await deps.fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: params,
  }));

const answer = async (res: Response) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return json(400, { error: String(data.error ?? "google_error") });
  return json(200, { access_token: data.access_token, refresh_token: data.refresh_token, expires_in: data.expires_in, scope: data.scope });
};

const short = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 2048;

/** Édition école : messages au format que les tablettes envoient déjà. */
async function handleSchool(req: Request, deps: DriveDeps): Promise<Response> {
  const school = deps.school;
  const direct = Boolean(school?.clientId && school?.clientSecret);
  const ready = direct || Boolean(school?.relay);
  if (req.method === "GET") return json(ready ? 200 : 503, { ok: ready, direct });
  if (!school || !ready) return json(503, { error: "not_configured" });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json(400, { error: "invalid_action" });
  const params = new URLSearchParams();
  if (body.grant_type === "refresh_token" && short(body.refresh_token)) {
    params.set("grant_type", "refresh_token");
    params.set("refresh_token", body.refresh_token);
  } else if (short(body.code) && short(body.code_verifier) && school.redirectUris.includes(body.redirect_uri)) {
    params.set("grant_type", "authorization_code");
    params.set("code", body.code);
    params.set("code_verifier", body.code_verifier);
    params.set("redirect_uri", body.redirect_uri);
  } else return json(400, { error: "invalid_action" });
  if (!direct) {
    try {
      return await answer(await deps.fetch(school.relay!, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(Object.fromEntries(params)),
        signal: AbortSignal.timeout(90_000), // l'ancien serveur dort : son réveil prend jusqu'à une minute
      }));
    } catch {
      return json(503, { error: "relay_unreachable" });
    }
  }
  params.set("client_id", school.clientId);
  params.set("client_secret", school.clientSecret);
  return google(deps, params);
}

const CORS_GET = { ...CORS, "access-control-allow-methods": "GET, POST, OPTIONS" };

export async function handleDriveAuth(req: Request, deps: DriveDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_GET });
  if (new URL(req.url).searchParams.get("school")) return handleSchool(req, deps);
  const configured = Boolean(deps.clientId && deps.clientSecret);

  if (req.method === "GET") {
    const q = new URL(req.url).searchParams;
    if (q.get("config")) {
      return configured
        ? json(200, { clientId: deps.clientId, redirectUri: deps.redirectUri })
        : json(503, { error: "not_configured" });
    }
    const state = q.get("state") ?? "";
    const target = returnUrlOf(state);
    if (!allowed(target, deps.returnUrls)) return json(400, { error: "invalid_return" });
    const out = new URLSearchParams({ drive_state: state });
    const code = q.get("code");
    if (code) out.set("drive_code", code);
    else out.set("drive_error", q.get("error") ?? "access_denied");
    return new Response(null, { status: 302, headers: { location: `${target}?${out}` } });
  }

  const session = await openSession(req, deps.getUser);
  if (session instanceof Response) return session;
  if (!configured) return json(503, { error: "not_configured" });
  const { body } = session;

  const params = new URLSearchParams({ client_id: deps.clientId, client_secret: deps.clientSecret });
  if (body.action === "exchange" && typeof body.code === "string" && typeof body.verifier === "string") {
    params.set("grant_type", "authorization_code");
    params.set("code", body.code);
    params.set("code_verifier", body.verifier);
    params.set("redirect_uri", deps.redirectUri);
  } else if (body.action === "refresh" && typeof body.refreshToken === "string") {
    params.set("grant_type", "refresh_token");
    params.set("refresh_token", body.refreshToken);
  } else return json(400, { error: "invalid_action" });

  return google(deps, params);
}
