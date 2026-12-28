// Edge Function `google-drive-auth`.
//   supabase functions deploy google-drive-auth --no-verify-jwt
// (--no-verify-jwt : le retour de Google arrive sans session ; les POST la vérifient ici.)
// Secrets : GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, DRIVE_RETURN_URLS (facultatif).
// Anciennes sauvegardes de l'école (avant la 2.28) : GOOGLE_DRIVE_SCHOOL_CLIENT_SECRET (posé par scripts/poser-secret-drive.sh ecole).
import { getUser } from "../_shared/db.ts";
import { handleDriveAuth } from "./core.ts";

const DEFAULT_RETURNS = "senote://drive-callback,https://senote-20v.pages.dev/,https://latsoukb.github.io/SeNote/,http://localhost:3000/";

// L'identifiant est public ; c'est celui des tablettes déjà connectées, il ne peut pas changer.
const SCHOOL_CLIENT = "880635748627-50esfgvcvd80i0rmj4muhlokr7ctajti.apps.googleusercontent.com";
const SCHOOL_REDIRECTS = ["https://latsoukb.github.io/SeNote/", "https://localhost/", "http://localhost:3000/"];

Deno.serve((req) =>
  handleDriveAuth(req, {
    clientId: Deno.env.get("GOOGLE_DRIVE_CLIENT_ID") ?? "",
    clientSecret: Deno.env.get("GOOGLE_DRIVE_CLIENT_SECRET") ?? "",
    redirectUri: `${Deno.env.get("SUPABASE_URL")}/functions/v1/google-drive-auth`,
    returnUrls: (Deno.env.get("DRIVE_RETURN_URLS") || DEFAULT_RETURNS).split(",").map((s) => s.trim()).filter(Boolean),
    school: { clientId: SCHOOL_CLIENT, clientSecret: Deno.env.get("GOOGLE_DRIVE_SCHOOL_CLIENT_SECRET") ?? "", redirectUris: SCHOOL_REDIRECTS },
    getUser,
    fetch,
  })
);
