import { supabase } from '../supabase';
import { ByokError, byokChat, loadByok } from './byok';

/**
 * SeNia grand public. Deux voies :
 * - l'utilisateur a connecté sa clé : appel direct au fournisseur, aucun quota, rien ne passe par nous ;
 * - sinon : fonction Supabase `senia-chat` (Groq côté serveur), avec quota par jour.
 */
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
    this.code = code; // 'auth' | 'busy' | 'offline' | 'server'
  }
}

/** Historique de la conversation au format des fournisseurs (les messages de quota sont exclus). */
export const toChatMessages = (history, text) => [
  ...history
    .filter((m) => m.text && m.kind !== 'quota' && m.kind !== 'error')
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
      else if (evt.error) throw new SeniaServiceError('server', 'La réponse a été interrompue.');
    }
  }
  onDelta?.(text);
  return { text, done };
};

const callServer = async ({ messages, images, documents, level, onDelta, signal }) => {
  if (!supabase) throw new SeniaServiceError('server', 'Connexion indisponible.');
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
    throw new QuotaError(info.used ?? 0, info.limit ?? 20);
  }
  if (res.status === 401) throw new SeniaServiceError('auth', 'Ta session a expiré : reconnecte-toi.');
  if (res.status === 400) throw new SeniaServiceError('server', 'Ce message est trop volumineux pour SeNia. Retire une pièce jointe ou raccourcis-le.');
  if (res.status === 503) throw new SeniaServiceError('busy', 'SeNia est très sollicité en ce moment. Réessaie dans une minute.');
  if (!res.ok || !res.body) throw new SeniaServiceError('server', 'SeNia ne répond pas pour le moment.');

  const { text, done } = await readSeniaStream(res.body, onDelta);
  if (!text) throw new SeniaServiceError('server', 'SeNia n’a pas pu répondre. Réessaie.');
  return { text, quota: done ? { used: done.used, limit: done.limit } : null };
};

/** Renvoie { text, quota } ; `quota` est null avec une clé personnelle. */
export const sendPublic = async ({ history, text, images = [], documents = [], level, onDelta, signal }) => {
  const messages = toChatMessages(history, text);
  const byok = await loadByok();
  if (byok) {
    const reply = await byokChat({ provider: byok.provider, key: byok.key, messages, images, documents, level, signal });
    onDelta?.(reply);
    return { text: reply, quota: null };
  }
  return callServer({ messages, images, documents, level, onDelta, signal });
};

export { ByokError };
