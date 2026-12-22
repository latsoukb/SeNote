// Réponses JSON et CORS des fonctions appelées par l'app.

export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};

export const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...CORS } });

export interface User {
  id: string;
  email: string;
}

/**
 * Méthode, session et corps JSON, communs à create-payment et verify-payment.
 * Renvoie une réponse d'erreur toute prête, ou le compte de la session et le corps.
 */
export async function openSession(
  req: Request,
  getUser: (token: string) => Promise<User | null>,
): Promise<Response | { user: User; body: Record<string, unknown> }> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const user = token ? await getUser(token).catch(() => null) : null;
  if (!user) return json(401, { error: "not_authenticated" });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json(400, { error: "invalid_body" });
  return { user, body };
}
