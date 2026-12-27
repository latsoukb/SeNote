/**
 * Stockage de SeNia, uniquement sur la tablette (décision 10 : personne
 * d'autre que l'élève ne lit les conversations, pas de sauvegarde Drive).
 * Toutes les lectures et écritures tolèrent un localStorage plein ou bloqué.
 */

import { scopedKey } from '../accountScope';

// Propres à chaque compte (édition publique) : les conversations sont personnelles.
const CONVERSATIONS_KEY = () => scopedKey('senote-senia-v1');
const LEVEL_KEY = () => scopedKey('senote-senia-level');
const QUOTA_KEY = () => scopedKey('senote-senia-quota');

/** Au-delà, les conversations les plus anciennes sont effacées (spec section 8). */
export const MAX_CONVERSATIONS = 30;
/** Seules les vignettes de page les plus récentes sont gardées (place limitée). */
const MAX_STORED_PREVIEWS = 20;
/** Texte relu des documents joints : gardé seulement pour les messages les plus récents (place limitée). */
const MAX_STORED_DOC_MESSAGES = 6;
/** Quota de démonstration ; plus tard, le serveur fait foi (décision 4). */
export const DAILY_QUOTA = 30;

export const CYCLES = [
  { id: 'primaire', label: 'Primaire' },
  { id: 'college', label: 'Collège' },
  { id: 'lycee', label: 'Lycée' },
  { id: 'universite', label: 'Université' },
  { id: 'autre', label: 'Autre' },
];

export const LEVELS = [
  ...['ci', 'cp', 'ce1', 'ce2', 'cm1', 'cm2'].map((id) => ({ id, label: id.toUpperCase(), cycle: 'primaire' })),
  { id: '6e', label: '6ᵉ', cycle: 'college' },
  { id: '5e', label: '5ᵉ', cycle: 'college' },
  { id: '4e', label: '4ᵉ', cycle: 'college' },
  { id: '3e', label: '3ᵉ', cycle: 'college' },
  { id: '2nde', label: '2nde', cycle: 'lycee' },
  { id: '1re', label: '1re', cycle: 'lycee' },
  { id: 'tle', label: 'Terminale', cycle: 'lycee' },
  ...[1, 2, 3].map((n) => ({ id: `l${n}`, label: `Licence ${n}`, cycle: 'universite' })),
  ...[1, 2].map((n) => ({ id: `m${n}`, label: `Master ${n}`, cycle: 'universite' })),
  { id: 'doctorat', label: 'Doctorat', cycle: 'universite' },
  { id: 'autre', label: 'Autre', cycle: 'autre' },
];

export const SERIES = ['L', 'S1', 'S2', 'S3', 'Autre'];

export const levelInfo = (id) => LEVELS.find((l) => l.id === id) || null;

const read = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

/* ── Niveau et série (décision 2) ─────────────────────────────────────── */

/** { level: '5e', series: null } ou null si l'élève ne l'a pas encore indiqué. */
export const loadLevel = () => {
  const v = read(LEVEL_KEY(), null);
  return v && levelInfo(v.level) ? v : null;
};

export const saveLevel = (value) => write(LEVEL_KEY(), value);

/* ── Conversations ────────────────────────────────────────────────────── */

const INTERRUPTED = 'La réponse a été interrompue.';
/** SeNote fermé pendant une réponse : le début reste, et la coupure est dite au lieu de passer pour la fin. */
const closeInterrupted = (c) => {
  const messages = (c.messages || []).map(({ partial, ...m }) => (partial ? { ...m, text: `${m.text || ''}\n\n*${INTERRUPTED}*`.trim() } : m));
  const last = messages[messages.length - 1];
  if (last?.role === 'eleve') messages.push({ id: `${last.id}-coupee`, role: 'senia', text: INTERRUPTED, kind: 'error', createdAt: last.createdAt });
  return { ...c, messages };
};

export const loadConversations = () => {
  const v = read(CONVERSATIONS_KEY(), null);
  return Array.isArray(v?.conversations) ? v.conversations.map(closeInterrupted) : [];
};

/**
 * Enregistre en gardant les MAX_CONVERSATIONS plus récentes et seulement les
 * vignettes de page les plus récentes. Renvoie le nombre de conversations effacées.
 */
export const saveConversations = (conversations) => {
  const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
  const kept = sorted.slice(0, MAX_CONVERSATIONS);
  let previews = 0;
  const trimmed = kept.map((c) => ({
    ...c,
    messages: c.messages.map((m) => {
      if (!m.pagePreview) return m;
      previews += 1;
      return previews > MAX_STORED_PREVIEWS ? { ...m, pagePreview: null, pageRemoved: true } : m;
    }),
  }));
  // Édition publique : aperçus d'images et textes de documents, les plus récents d'abord.
  let imageMessages = 0;
  let docMessages = 0;
  const lean = trimmed.map((c) => ({
    ...c,
    messages: [...c.messages]
      .reverse()
      .map((m) => {
        let next = m;
        if (m.previews?.length && (imageMessages += 1) > MAX_STORED_PREVIEWS) next = { ...next, previews: [], pageRemoved: true };
        if (m.docs?.length && (docMessages += 1) > MAX_STORED_DOC_MESSAGES) next = { ...next, docs: [] };
        return next;
      })
      .reverse(),
  }));
  write(CONVERSATIONS_KEY(), { version: 1, conversations: lean });
  return sorted.length - kept.length;
};

/* ── Quota du jour (démonstration) ────────────────────────────────────── */

const today = () => new Date().toISOString().slice(0, 10);

export const loadQuotaUsed = () => {
  const v = read(QUOTA_KEY(), null);
  return v && v.date === today() ? v.count : 0;
};

export const incrementQuota = () => {
  const count = loadQuotaUsed() + 1;
  write(QUOTA_KEY(), { date: today(), count });
  return count;
};
