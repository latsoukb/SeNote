// Edge Function `jokko-login` : anciens comptes professeur de JokkoNote.
//   supabase functions deploy jokko-login --no-verify-jwt
// (--no-verify-jwt : on se connecte justement sans session ; dix essais ratés bloquent l'identifiant 15 minutes.)
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleLogin } from "./core.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false },
});
const call = async (name: string, args: Record<string, unknown>) => {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
};

Deno.serve((req) =>
  handleLogin(req, {
    find: (login) => call("jokko_account_for_login", { p_login: login }),
    failed: (login) => call("jokko_login_failed", { p_login: login }),
    open: (account, hash) => call("jokko_open_session", { p_account: account, p_token_hash: hash }),
    log: (m) => console.log(`[jokko-login] ${m}`),
  })
);
