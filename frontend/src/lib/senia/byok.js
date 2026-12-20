import { isNativeApp } from '../platform';
import { scopedKey } from '../accountScope';
import { buildSystemPrompt } from './prompt';
import { formatDocuments } from './documents';

/**
 * « Connecte ton IA » : l'utilisateur colle sa propre clé Gemini, ChatGPT (OpenAI) ou Claude.
 * La clé reste sur l'appareil (localStorage sur le web, préférences Capacitor en natif) et
 * n'est JAMAIS envoyée à notre serveur : l'app appelle directement le fournisseur.
 * Avec sa clé, il n'y a pas de quota SeNia (le fournisseur facture l'utilisateur).
 */
export const PROVIDERS = {
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    model: 'gemini-3.5-flash-lite',
    // Si Google retire un modèle (erreur 404), les suivants sont essayés dans l'ordre.
    fallbackModels: ['gemini-3.8-flash', 'gemini-2.5-flash-lite'],
    keyUrl: 'https://aistudio.google.com/apikey',
    keyHint: 'Google AI Studio → « Créer une clé API ». Gemini propose un palier gratuit.',
  },
  openai: {
    id: 'openai',
    name: 'ChatGPT (OpenAI)',
    model: 'gpt-4o-mini',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyHint: 'Plateforme OpenAI → « Create new secret key ». Attention : un abonnement ChatGPT Plus n’est pas une clé API, qui est facturée à part.',
  },
  anthropic: {
    id: 'anthropic',
    name: 'Claude',
    model: 'claude-haiku-5-5',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyHint: 'Console Anthropic → « Create Key ». Un abonnement Claude Pro n’est pas une clé API, qui est facturée à part.',
  },
};

/** Détecte le fournisseur d'après le début de la clé (Claude avant OpenAI : même préfixe « sk- »). */
export const detectProvider = (rawKey) => {
  const key = (rawKey || '').trim();
  if (/^sk-ant-/.test(key)) return 'anthropic';
  // Clés Gemini : « AIza… » (anciennes) et « AQ.… » (nouvelles, Google Cloud / AI Studio).
  if (/^(AIza|AQ\.)[0-9A-Za-z_-]{20,}$/.test(key)) return 'gemini';
  if (/^sk-[0-9A-Za-z_-]{20,}$/.test(key)) return 'openai';
  return null;
};

/* ── Stockage sur l'appareil ──────────────────────────────────────────── */

// Propre à chaque compte : la clé personnelle d'un compte n'est jamais utilisable par un autre.
const storeKey = () => scopedKey('senote-byok');
const EVENT = 'senote:byok-changed';
let cache; // undefined = pas encore lu ; null = aucune clé ; { provider, key }
let cacheKey = null; // clé de stockage pour laquelle `cache` a été lu

const readRaw = async () => {
  try {
    if (isNativeApp()) {
      const { Preferences } = await import('@capacitor/preferences');
      return (await Preferences.get({ key: storeKey() })).value;
    }
    return localStorage.getItem(storeKey());
  } catch {
    return null;
  }
};

const writeRaw = async (value) => {
  if (isNativeApp()) {
    const { Preferences } = await import('@capacitor/preferences');
    if (value == null) await Preferences.remove({ key: storeKey() });
    else await Preferences.set({ key: storeKey(), value });
    return;
  }
  if (value == null) localStorage.removeItem(storeKey());
  else localStorage.setItem(storeKey(), value);
};

export const loadByok = async () => {
  // Un autre compte sur l'appareil : on relit, on ne réutilise jamais la clé du précédent.
  if (cache !== undefined && cacheKey === storeKey()) return cache;
  cacheKey = storeKey();
  try {
    const v = JSON.parse((await readRaw()) || 'null');
    cache = v?.key && PROVIDERS[v.provider] ? v : null;
  } catch {
    cache = null;
  }
  return cache;
};

export const saveByok = async (provider, key) => {
  cacheKey = storeKey();
  cache = { provider, key: key.trim() };
  await writeRaw(JSON.stringify(cache));
  window.dispatchEvent(new Event(EVENT));
};

export const clearByok = async () => {
  cache = null;
  await writeRaw(null);
  window.dispatchEvent(new Event(EVENT));
};

export const onByokChange = (fn) => {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
};

/** Fin de la clé pour l'affichage (« •••• abcd »). */
export const maskKey = (key) => (key ? `•••• ${key.slice(-4)}` : '');

/* ── Requêtes (fonctions pures, testées) ──────────────────────────────── */

const parseDataUrl = (url) => {
  const m = /^data:(image\/[a-z]+);base64,(.+)$/i.exec(url || '');
  return m ? { mime: m[1], data: m[2] } : null;
};

/** `messages` : [{ role: 'user' | 'assistant', content }] ; `image` (data URL) joint au dernier message. */
export const buildRequest = (provider, key, { messages, image, images, documents = [], level, maxTokens = 1500, model }) => {
  const system = buildSystemPrompt(level);
  const urls = (images || (image ? [image] : [])).filter((u) => parseDataUrl(u));
  const imgs = urls.map((u) => ({ url: u, ...parseDataUrl(u) }));
  const lastIdx = messages.length - 1;
  const docs = formatDocuments(documents);
  const fallback = imgs.length ? 'Voici ma page.' : 'Voici mon document.';
  // Les documents rejoignent le texte du dernier message de l'utilisateur.
  const text = (m, i) => {
    const base = m.content || (i === lastIdx && m.role === 'user' ? fallback : '');
    return i === lastIdx && m.role === 'user' && docs ? `${base}\n\n${docs}` : base;
  };
  const withImages = (i, m) => imgs.length > 0 && i === lastIdx && m.role === 'user';

  if (provider === 'gemini') {
    const contents = messages.map((m, i) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [
        { text: text(m, i) },
        ...(withImages(i, m) ? imgs.map((img) => ({ inlineData: { mimeType: img.mime, data: img.data } })) : []),
      ],
    }));
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${model || PROVIDERS.gemini.model}:generateContent`,
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents,
          generationConfig: { maxOutputTokens: maxTokens },
        }),
      },
    };
  }

  if (provider === 'anthropic') {
    const msgs = messages.map((m, i) => ({
      role: m.role,
      content: [
        ...(withImages(i, m)
          ? imgs.map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.mime, data: img.data } }))
          : []),
        { type: 'text', text: text(m, i) },
      ],
    }));
    return {
      url: 'https://api.anthropic.com/v1/messages',
      init: {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          // Obligatoire pour un appel direct depuis un navigateur ou une WebView.
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({ model: PROVIDERS.anthropic.model, max_tokens: maxTokens, system, messages: msgs }),
      },
    };
  }

  // openai
  const msgs = messages.map((m, i) => ({
    role: m.role,
    content: withImages(i, m)
      ? [{ type: 'text', text: text(m, i) }, ...imgs.map((img) => ({ type: 'image_url', image_url: { url: img.url } }))]
      : text(m, i),
  }));
  return {
    url: 'https://api.openai.com/v1/chat/completions',
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: PROVIDERS.openai.model,
        messages: [{ role: 'system', content: system }, ...msgs],
      }),
    },
  };
};

/** Extrait le texte de la réponse du fournisseur. */
export const parseResponse = (provider, json) => {
  if (provider === 'gemini') {
    return (json?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  }
  if (provider === 'anthropic') {
    return (json?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  }
  return (json?.choices?.[0]?.message?.content || '').trim();
};

export class ByokError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // 'bad_key' | 'rate_limit' | 'offline' | 'provider'
  }
}

const explain = (status) =>
  status === 401 || status === 403 || status === 400
    ? new ByokError('bad_key', 'Le fournisseur refuse cette clé. Vérifie qu’elle est complète et active.')
    : status === 429
      ? new ByokError('rate_limit', 'Ta limite chez le fournisseur est atteinte (quota ou crédit). Réessaie plus tard.')
      : status === 404
        ? new ByokError('provider', 'Aucun modèle du fournisseur n’est disponible pour cette clé. Vérifie qu’elle est bien activée pour Gemini.')
        : new ByokError('provider', `Le fournisseur a répondu une erreur (${status}).`);

/** Envoie la conversation directement au fournisseur de l'utilisateur. Renvoie le texte. */
export const byokChat = async ({ provider, key, messages, image, images, documents, level, maxTokens, signal }) => {
  const models = provider === 'gemini' ? [PROVIDERS.gemini.model, ...PROVIDERS.gemini.fallbackModels] : [undefined];
  let res;
  for (const model of models) {
    const { url, init } = buildRequest(provider, key, { messages, image, images, documents, level, maxTokens, model });
    try {
      res = await fetch(url, { ...init, signal });
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      throw new ByokError('offline', 'Pas de connexion au fournisseur. Vérifie ton réseau.');
    }
    if (res.status !== 404) break; // modèle retiré ou indisponible pour cette clé : on essaie le suivant
  }
  if (!res.ok) throw explain(res.status);
  const text = parseResponse(provider, await res.json().catch(() => null));
  if (!text) throw new ByokError('provider', 'Le fournisseur n’a renvoyé aucune réponse.');
  return text;
};

/** Teste une clé avec une toute petite requête, avant de l'enregistrer. */
export const testByokKey = (provider, key) =>
  byokChat({ provider, key, messages: [{ role: 'user', content: 'Réponds seulement : OK' }], maxTokens: 16 });
