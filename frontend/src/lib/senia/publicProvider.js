import { supabase } from '../supabase';
import { ByokError, byokChat, loadByok } from './byok';
import { loadUseOwnAi } from './ownAi';

/**
 * Vrai SeNia :
 * - si « Utiliser mon IA » est activé et qu'une clé est connectée : la clé répond, sans passer par nous ;
 * - sinon, d'abord la fonction Supabase `senia-chat` (fournisseurs gratuits côté serveur), avec quota par jour ;
 * - si elle ne peut pas répondre (tout est saturé, quota atteint, panne) et que l'utilisateur a connecté
 *   sa clé : appel direct à son fournisseur, signalé « via ton IA ». La clé ne passe jamais par nous.
 */
export const SATURATED_MESSAGE = 'SeNia se repose, reviens demain ou connecte ton IA';
export class QuotaError extends Error {
  constructor(used, limit) {
    super('quota');
    this.used = used;
    this.limit = limit;
  }
}

export class SeniaServiceError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // 'auth' | 'saturated' | 'offline' | 'too_big' | 'interrupted'
  }
}

/** Historique de la conversation au format des fournisseurs (les messages de quota sont exclus). */
export const toChatMessages = (history, text) => [
  ...history
    .filter((m) => m.text && !['quota', 'saturated', 'error'].includes(m.kind))
    .map((m) => ({ role: m.role === 'eleve' ? 'user' : 'assistant', content: m.text })),
  { role: 'user', content: text },
];

/** Lit le flux SSE de `senia-chat`. `onDelta(texteCumulé)` est appelé au plus toutes les ~80 ms. */
export const readSeniaStream = async (body, onDelta) => {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buffer = '';
  let text = '';
  let done = null;
  let lastEmit = 0;
  for (;;) {
    const { done: end, value } = await reader.read();
    if (end) break;
    buffer += dec.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      let evt;
      try {
        evt = JSON.parse(line.slice(5).trim());
      } catch {
        continue;
      }
      if (evt.delta) {
        text += evt.delta;
        const now = Date.now();
        if (now - lastEmit > 80) {
          lastEmit = now;
          onDelta?.(text);
        }
      } else if (evt.done) done = evt;
      else if (evt.error) throw new SeniaServiceError('interrupted', 'La réponse a été interrompue.');
    }
  }
  onDelta?.(text);
  return { text, done };
};

const saturated = () => new SeniaServiceError('saturated', SATURATED_MESSAGE);

const callServer = async ({ messages, images, documents, level, onDelta, signal }) => {
  if (!supabase) throw saturated();
  const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
  const token = data?.session?.access_token;
  if (!token) throw new SeniaServiceError('auth', 'Ta session a expiré : reconnecte-toi.');

  let res;
  try {
    res = await fetch(`${process.env.REACT_APP_SUPABASE_URL}/functions/v1/senia-chat`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
        apikey: process.env.REACT_APP_SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ messages, images: images || [], documents: documents || [], level: level || null }),
      signal,
    });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new SeniaServiceError('offline', 'Pas de connexion. SeNia a besoin d’Internet pour répondre.');
  }

  if (res.status === 429) {
    const info = await res.json().catch(() => ({}));
    // Sans compteur, c'est la passerelle qui freine, pas le quota de l'utilisateur.
    if (info.error !== 'quota') throw saturated();
    throw new QuotaError(info.used ?? 0, info.limit ?? 20);
  }
  if (res.status === 401) throw new SeniaServiceError('auth', 'Ta session a expiré : reconnecte-toi.');
  if (res.status === 400) throw new SeniaServiceError('too_big', 'Ce message est trop volumineux pour SeNia. Retire une pièce jointe ou raccourcis-le.');
  // Toute autre panne est présentée comme un repos : jamais d'erreur technique à l'écran.
  if (!res.ok || !res.body) throw saturated();

  const { text, done } = await readSeniaStream(res.body, onDelta).catch((e) => {
    if (e?.name === 'AbortError' || e instanceof SeniaServiceError) throw e;
    throw new SeniaServiceError('interrupted', 'La réponse a été interrompue.'); // connexion coupée en route
  });
  if (!text) throw saturated();
  return { text, quota: done ? { used: done.used, limit: done.limit } : null };
};

const askOwnAi = async (byok, { messages, images, documents, level, onDelta, signal }) => {
  const text = await byokChat({ provider: byok.provider, key: byok.key, messages, images, documents, level, signal });
  onDelta?.(text);
  return { text, via: 'byok', provider: byok.provider };
};

/**
 * Renvoie { text, quota, via? } ; `via: 'byok'` quand la réponse vient de la clé personnelle,
 * avec `fallback: true` si c'est en secours (quota atteint, saturation, panne).
 */
export const sendPublic = async ({ history, text, images = [], documents = [], level, onDelta, signal }) => {
  const messages = toChatMessages(history, text);
  const request = { messages, images, documents, level, onDelta, signal };
  const chosen = loadUseOwnAi() ? await loadByok() : null;
  // Choix explicite : une clé qui ne répond pas est dite telle quelle, sans rien envoyer à SeNote à la place.
  if (chosen) return { ...(await askOwnAi(chosen, request)), quota: null };
  try {
    return await callServer({ messages, images, documents, level, onDelta, signal });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    const byok = await loadByok();
    if (!byok) throw err;
    let reply;
    try {
      reply = await askOwnAi(byok, request);
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      throw err; // clé refusée ou épuisée : on garde le message de SeNia, sans détail technique
    }
    return { ...reply, quota: err instanceof QuotaError ? { used: err.used, limit: err.limit } : null, fallback: true };
  }
};

export { ByokError };
