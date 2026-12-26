/**
 * Autorisation Google Drive de l'édition publique, séparée de la connexion au compte : la refuser
 * laisse l'application utilisable.
 *
 * Code + PKCE ; le secret Google reste dans la fonction Supabase `google-drive-auth`, qui sert aussi
 * d'adresse de retour unique (site, Android) et renvoie vers l'application.
 * Les jetons sont gardés sur l'appareil, séparément pour chaque compte SeNote.
 */
import { scopedKey } from '../accountScope';
import { isNativeApp } from '../platform';
import { supabase } from '../supabase';
import { SyncError } from '../sync/engine';

/** `drive.appdata` : l'espace privé de l'application, où vont les données techniques. */
const FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DRIVE_SCOPE = `${FILE_SCOPE} https://www.googleapis.com/auth/drive.appdata`;
export const NATIVE_DRIVE_REDIRECT = 'senote://drive-callback';
export const DRIVE_CHANGED_EVENT = 'senote:drive-changed';
const FUNCTION = 'google-drive-auth';
const PENDING_KEY = 'senote-drive-pending';

export const driveStorageKey = () => scopedKey('senote-drive-v1');

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
};

export const driveAccount = () => read(driveStorageKey()) || {};

const patch = (value, key = driveStorageKey()) => {
  localStorage.setItem(key, JSON.stringify({ ...(read(key) || {}), ...value }));
  window.dispatchEvent(new CustomEvent(DRIVE_CHANGED_EVENT));
};

export const isDriveConnected = (a = driveAccount()) => Boolean(a.refreshToken);

/** Oublie Drive sur cet appareil. Pas de révocation : elle couperait aussi les autres appareils. */
export const disconnectDrive = () => patch({ refreshToken: null, accessToken: null, expiresAt: 0, needsReconnect: false, email: '' });

export const markPrompted = () => patch({ prompted: true });

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

const invoke = async (body) => {
  const { data, error } = await supabase.functions.invoke(FUNCTION, { body });
  if (!error) return data;
  const detail = await error.context?.json?.().catch(() => null);
  if (detail?.error === 'invalid_grant') throw new SyncError('auth', 'invalid_grant');
  if (error.name === 'FunctionsFetchError') throw new SyncError('network', error.message);
  throw new SyncError('server', detail?.error || error.message);
};

/** Ouvre l'écran d'autorisation Google. Lève `unavailable` si le serveur n'est pas configuré. */
export const connectDrive = async ({ userId, email }) => {
  if (navigator.onLine === false) throw new SyncError('network', 'offline');
  let config;
  try {
    const res = await fetch(`${process.env.REACT_APP_SUPABASE_URL}/functions/v1/${FUNCTION}?config=1`);
    config = res.ok ? await res.json() : null;
  } catch {
    config = null;
  }
  if (!config?.clientId) throw new SyncError('unavailable', 'La sauvegarde Google Drive n’est pas encore activée.');

  const verifier = random();
  const nonce = random().slice(0, 16);
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  localStorage.setItem(PENDING_KEY, JSON.stringify({ userId, verifier, nonce }));
  const returnUrl = isNativeApp() ? NATIVE_DRIVE_REDIRECT : `${window.location.origin}${process.env.PUBLIC_URL || ''}/`;
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: DRIVE_SCOPE,
    access_type: 'offline',
    // Toujours le choix du compte : Google ne doit pas reprendre seul celui d'avant.
    prompt: 'consent select_account',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: base64url(new TextEncoder().encode(JSON.stringify({ r: returnUrl, n: nonce }))),
    ...(email ? { login_hint: email } : {}),
  })}`;
  if (isNativeApp()) {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url });
  } else window.location.assign(url);
};

const nonceOf = (state) => {
  try {
    return JSON.parse(atob(String(state).replace(/-/g, '+').replace(/_/g, '/'))).n;
  } catch {
    return null;
  }
};

/**
 * Retour de Google : `params` = URLSearchParams de l'adresse de retour.
 * Renvoie 'connected', 'refused', ou null si ce retour n'est pas attendu (autre compte, rejoué).
 */
export const finishConnect = async (params, userId) => {
  const pending = read(PENDING_KEY);
  if (!pending || pending.userId !== userId || nonceOf(params.get('drive_state')) !== pending.nonce) return null;
  localStorage.removeItem(PENDING_KEY);
  const key = driveStorageKey();
  const code = params.get('drive_code');
  if (!code) {
    patch({ prompted: true }, key);
    return 'refused';
  }
  const data = await invoke({ action: 'exchange', code, verifier: pending.verifier });
  // Google permet de décocher Drive tout en acceptant : c'est un refus.
  if (!String(data.scope || '').split(' ').includes(FILE_SCOPE) || !data.refresh_token) {
    patch({ prompted: true }, key);
    return 'refused';
  }
  patch(
    { refreshToken: data.refresh_token, accessToken: data.access_token, expiresAt: Date.now() + (data.expires_in || 3600) * 1000, needsReconnect: false, prompted: true },
    key
  );
  return 'connected';
};

/** Jeton d'accès du compte dont la clé est `key`, renouvelé si besoin. */
export const createTokenSource = (key = driveStorageKey()) => async (force = false) => {
  const a = read(key) || {};
  if (!a.refreshToken) return null;
  if (!force && a.accessToken && Date.now() < a.expiresAt - 60_000) return a.accessToken;
  try {
    const data = await invoke({ action: 'refresh', refreshToken: a.refreshToken });
    patch({ accessToken: data.access_token, expiresAt: Date.now() + (data.expires_in || 3600) * 1000, needsReconnect: false }, key);
    return data.access_token;
  } catch (e) {
    if (e.message === 'invalid_grant') patch({ needsReconnect: true, accessToken: null }, key);
    throw e;
  }
};

/* ── Retour sur le web : `?drive_state=…`, capturé dès le chargement et retiré de l'adresse. ── */
let pendingReturn = null;
if (typeof window !== 'undefined' && window.location.search.includes('drive_state=')) {
  const params = new URLSearchParams(window.location.search);
  pendingReturn = new URLSearchParams();
  ['drive_code', 'drive_state', 'drive_error'].forEach((k) => {
    if (params.get(k)) pendingReturn.set(k, params.get(k));
    params.delete(k);
  });
  const rest = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
}

export const takeDriveReturn = () => {
  const value = pendingReturn;
  pendingReturn = null;
  return value;
};
