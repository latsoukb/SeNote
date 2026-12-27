// Connexion des anciens comptes professeur (identifiant et mot de passe). La logique, sans Deno.
import { randomBytes, scryptSync, timingSafeEqual, createHash } from "node:crypto";

export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};

export type Account = { id: string; login: string; displayName: string; hash: string; salt: string; locked?: boolean };
export type Deps = {
  find: (login: string) => Promise<Account | null>;
  failed: (login: string) => Promise<void>;
  open: (accountId: string, tokenHash: string) => Promise<void>;
  log: (message: string) => void;
};

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });

const matches = (password: string, account: Account) => {
  const expected = Buffer.from(account.hash, "hex");
  const given = scryptSync(password, account.salt, 64);
  return expected.length === given.length && timingSafeEqual(expected, given);
};

export async function handleLogin(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "method" });
  try {
    const { login, password } = await req.json().catch(() => ({}));
    if (typeof login !== "string" || typeof password !== "string" || !login.trim() || !password || password.length > 200) {
      return reply(400, { error: "invalid" });
    }
    const account = await deps.find(login);
    if (account?.locked) return reply(429, { error: "locked" });
    if (!account || !matches(password, account)) {
      await deps.failed(login);
      return reply(401, { error: "refused" });
    }
    const token = randomBytes(32).toString("hex");
    await deps.open(account.id, createHash("sha256").update(token).digest("hex"));
    return reply(200, { teacher: { id: account.id, login: account.login, displayName: account.displayName }, token });
  } catch (error) {
    deps.log(String(error));
    return reply(503, { error: "unavailable" });
  }
}
