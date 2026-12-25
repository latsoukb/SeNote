import { useCallback, useEffect, useState } from 'react';
import { COVER_TEMPLATES } from '../../mock/mock';
import { createStore } from '../idbStore';

/**
 * Catalogue de la Bibliothèque (spec Bibliothèque, section 3) : servi par
 * GitHub Pages depuis le dépôt `SeNote-bibliotheque`, gardé en cache sur la
 * tablette pour parcourir hors ligne. Les documents payants ne sont jamais
 * proposés tant que le paiement n'existe pas (décision 7).
 */
export const BIBLIOTHEQUE_URL = (
  process.env.REACT_APP_BIBLIOTHEQUE_URL || 'https://latsoukb.github.io/SeNote-bibliotheque/'
).replace(/\/?$/, '/');

/** `catalogue.json` reste celui des anciennes versions de l'application ; le grand catalogue a son propre fichier. */
const FILE = 'catalogue-v2.json';
// IndexedDB et non localStorage : des centaines d'entrées ne doivent jamais prendre la place des cahiers.
const cache = createStore('senote-bibliotheque');

export const DOC_TYPES = [
  { id: 'fascicule', label: 'Fascicule', plural: 'Fascicules' },
  { id: 'livre', label: 'Livre', plural: 'Livres' },
  { id: 'devoir', label: 'Devoir', plural: 'Devoirs' },
  { id: 'annale', label: 'Annale', plural: 'Annales' },
  { id: 'document', label: 'Document', plural: 'Documents' },
];
export const typeLabel = (id) => DOC_TYPES.find((t) => t.id === id)?.label || 'Document';

const LICENCES = {
  'oeuvre-auteur': (l) => `Œuvre de l’auteur${l.detail ? ` — ${l.detail}` : ''}`,
  'autorisation-ecrite': (l) => `Publié avec l’autorisation écrite de l’ayant droit${l.detail ? ` — ${l.detail}` : ''}`,
  'creative-commons': (l) => `Licence libre ${l.version || 'Creative Commons'}`,
  'sujet-officiel': (l) => `Sujet officiel d’examen${l.detail ? ` — ${l.detail}` : ''}`,
};
export const licenceLabel = (licence) => (licence && LICENCES[licence.type] ? LICENCES[licence.type](licence) : '');

export const formatSize = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
};

const COLOURS = ['#2563eb', '#dc2626', '#0891b2', '#b45309', '#16a34a', '#7c3aed', '#475569', '#0f766e', '#be185d', '#64748b'];

/** Garde les documents utilisables : complets, avec source et licence, gratuits. */
export const sanitize = (raw) => {
  if (!raw || !Array.isArray(raw.documents)) return null;
  // Deux formes admises : une liste `{ id, libelle, couleur }`, ou un objet `{ id: libelle }`.
  const list = Array.isArray(raw.matieres) ? raw.matieres : Object.entries(raw.matieres || {}).map(([id, libelle]) => ({ id, libelle }));
  const matieres = list.filter((m) => m?.id && m.libelle).map((m, i) => ({ ...m, couleur: m.couleur || COLOURS[i % COLOURS.length] }));
  const known = new Set(matieres.map((m) => m.id));
  const documents = raw.documents.filter(
    (d) => d?.id && d.titre && d.fichier && d.source && LICENCES[d.licence?.type] && d.prix?.gratuit === true && known.has(d.matiere)
  );
  return { matieres, documents };
};

/**
 * Catalogue : affiche tout de suite le cache, puis le rafraîchit.
 * `status` : loading | ready | offline (cache seul) | error (ni réseau ni cache).
 */
export const useCatalogue = () => {
  const [state, setState] = useState({ status: 'loading', data: null, fetchedAt: null });

  const refresh = useCallback(async () => {
    setState((s) => ({ ...s, status: 'loading' }));
    const kept = await cache.get(FILE);
    const cached = sanitize(kept?.data);
    if (cached) setState((s) => (s.data ? s : { status: 'loading', data: cached, fetchedAt: kept.fetchedAt }));
    try {
      const res = await fetch(`${BIBLIOTHEQUE_URL}${FILE}`, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = await res.json();
      const data = sanitize(raw);
      if (!data) throw new Error('Catalogue illisible');
      const fetchedAt = Date.now();
      await cache.set(FILE, { fetchedAt, data: raw });
      try {
        localStorage.removeItem('senote-bibliotheque-catalogue'); // ancien cache : on rend la place
      } catch {
        /* rien à rendre */
      }
      setState({ status: 'ready', data, fetchedAt });
    } catch {
      setState((s) => ({ ...s, status: s.data ? 'offline' : 'error' }));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { ...state, refresh };
};

/** URL absolue du fichier d'un document. */
export const documentUrl = (doc) => new URL(doc.fichier, BIBLIOTHEQUE_URL).toString();

const hexToRgb = (hex) => {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Couverture la plus proche de la couleur de la matière (papier et cuir exclus). */
export const coverForColor = (hex) => {
  if (!hex) return 'cover-blue';
  const [r, g, b] = hexToRgb(hex);
  let best = 'cover-blue';
  let bestD = Infinity;
  COVER_TEMPLATES.filter((c) => !['cover-paper', 'cover-leather'].includes(c.id)).forEach((c) => {
    const [cr, cg, cb] = hexToRgb(c.color);
    const d = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c.id;
    }
  });
  return best;
};

const fold = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Dossier de l'élève qui correspond à la matière (« Maths », « Mathématiques »…), s'il existe. */
export const folderForSubject = (folders, matiere) => {
  const names = [fold(matiere?.libelle), fold(matiere?.id)].filter(Boolean);
  return (
    (folders || []).find((f) => {
      const n = fold(f.name);
      return names.some((m) => n === m || n.startsWith(m) || m.startsWith(n) || (n.length >= 4 && m.startsWith(n.slice(0, 4))));
    }) || null
  );
};
