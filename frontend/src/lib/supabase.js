import { createClient } from '@supabase/supabase-js';
import { isPublicEdition } from './edition';

/**
 * Client Supabase (authentification), édition publique uniquement.
 * L'URL et la clé « publishable » sont publiques par conception : aucune clé
 * secrète n'est dans l'app (le secret Google reste dans le tableau de bord Supabase).
 */
const URL = process.env.REACT_APP_SUPABASE_URL;
const ANON_KEY = process.env.REACT_APP_SUPABASE_ANON_KEY;

/** Clé de stockage local de la session (relue telle quelle hors ligne). */
export const AUTH_STORAGE_KEY = 'senote-auth';

/** Adresse où Supabase renvoie l'app native après Google (deep link Android). */
export const NATIVE_AUTH_REDIRECT = 'senote://auth-callback';

export const isSupabaseConfigured = Boolean(URL && ANON_KEY);

export const supabase =
  isPublicEdition() && isSupabaseConfigured
    ? createClient(URL, ANON_KEY, {
        auth: {
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
          // Le retour OAuth est traité à la main (voir `takeWebAuthCode`) : l'import
          // Google Drive lit aussi `?code=` dans l'adresse et ne doit pas s'y mêler.
          detectSessionInUrl: false,
          storageKey: AUTH_STORAGE_KEY,
        },
      })
    : null;

/**
 * Retour OAuth sur le web : `?code=…` dans l'adresse. Capturé dès le chargement du
 * module (avant tout autre code qui nettoierait l'adresse), en ignorant le retour
 * Google Drive (`state=senote_drive`).
 */
let pendingWebCode = null;
if (supabase && typeof window !== 'undefined') {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('code') && params.get('state') !== 'senote_drive') {
      pendingWebCode = params.get('code');
      params.delete('code');
      const rest = params.toString();
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`
      );
    }
  } catch {
    /* adresse illisible : pas de retour à traiter */
  }
}

export const takeWebAuthCode = () => {
  const code = pendingWebCode;
  pendingWebCode = null;
  return code;
};

/** Utilisateur de la dernière session mémorisée : connu même sans réseau. */
export const readStoredUser = () => {
  if (!supabase) return null;
  try {
    return JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) || 'null')?.user || null;
  } catch {
    return null;
  }
};
