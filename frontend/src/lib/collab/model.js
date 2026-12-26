/**
 * Cahier partagé : passage entre un cahier local et des « éléments » (une ligne par section, page,
 * trait, texte, instrument). Module pur, sans React ni Supabase : toute la fusion se teste ici.
 *
 * Suivi : `notebook.collab.els[clé] = [séquence serveur vue, empreinte du contenu, page parente]`.
 * Un élément est « modifié ici » quand son empreinte diffère de celle vue au dernier échange ;
 * il est « supprimé ici » quand il manque localement alors qu'il est suivi.
 */

const CHILD_ARRAYS = [
  ['strokes', 'stroke'],
  ['textBoxes', 'text'],
  ['instruments', 'instrument'],
  ['images', 'image'],
  ['masks', 'mask'],
];
const KIND_TO_ARRAY = Object.fromEntries(CHILD_ARRAYS.map(([a, k]) => [k, a]));
export const CHILD_KINDS = CHILD_ARRAYS.map(([, k]) => k);
const META_SKIP = new Set(['sections', 'id', 'collab', 'updatedAt']);

export const keyOf = (kind, id) => `${kind}:${id}`;
const splitKey = (key) => {
  const i = key.indexOf(':');
  return [key.slice(0, i), key.slice(i + 1)];
};

/** JSON à clés triées : jsonb réordonne les clés, l'empreinte ne doit pas en dépendre. */
const stable = (v) =>
  JSON.stringify(v, (k, val) => {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const o = {};
      Object.keys(val)
        .sort()
        .forEach((key) => {
          o[key] = val[key];
        });
      return o;
    }
    return val;
  });

const memo = new WeakMap();
export const fingerprint = (data, pageId) => {
  let h = data && typeof data === 'object' ? memo.get(data) : undefined;
  if (h === undefined) {
    const s = stable(data);
    let x = 5381;
    for (let i = 0; i < s.length; i += 1) x = ((x << 5) + x + s.charCodeAt(i)) | 0;
    h = `${s.length.toString(36)}.${(x >>> 0).toString(36)}`;
    if (data && typeof data === 'object') memo.set(data, h);
  }
  return pageId ? `${h}@${pageId}` : h;
};

const without = (obj, skip) => {
  const out = {};
  Object.keys(obj || {}).forEach((k) => {
    if (!skip.has(k)) out[k] = obj[k];
  });
  return out;
};
const SECTION_SKIP = new Set(['pages']);
const PAGE_SKIP = new Set(['strokes', 'textBoxes', 'instruments', 'images', 'masks']);

/** Tous les éléments d'un cahier local : Map clé → { kind, id, page_id, data }. */
export const elementsOf = (nb) => {
  const out = new Map();
  const put = (kind, id, page_id, data) => {
    if (id) out.set(keyOf(kind, id), { kind, id, page_id: page_id || null, data });
  };
  put('meta', 'meta', null, without(nb, META_SKIP));
  (nb.sections || []).forEach((section, si) => {
    put('section', section.id, null, { ...without(section, SECTION_SKIP), order: si });
    (section.pages || []).forEach((page, pi) => {
      put('page', page.id, section.id, { ...without(page, PAGE_SKIP), order: pi });
      CHILD_ARRAYS.forEach(([arr, kind]) => {
        (page[arr] || []).forEach((el) => put(kind, el?.id, page.id, el));
      });
    });
  });
  return out;
};

/** Lot d'envoi pour tout un cahier (création du partage). */
export const notebookToItems = (nb, now = Date.now()) =>
  [...elementsOf(nb).values()].map((e) => ({ ...e, ts: now, base: null }));

/**
 * Ce qui a changé localement depuis le dernier échange.
 * `present` : clés présentes lors du dernier passage. Un élément suivi mais absent qui n'y figurait pas n'a
 * jamais été « vu » par l'utilisateur (une écriture locale périmée l'a écrasé) : on ne l'efface pas chez les
 * autres, on le signale dans `lost` pour le restaurer.
 * @returns {{ items: object[], lost: string[], keys: Set<string> }}
 */
export const planPush = (nb, now = Date.now(), present = null) => {
  const els = nb.collab?.els || {};
  const cur = elementsOf(nb);
  const items = [];
  const lost = [];
  for (const [key, e] of cur) {
    const known = els[key];
    const fp = fingerprint(e.data, e.page_id);
    if (!known) items.push({ ...e, ts: now, base: null });
    else if (known[1] !== fp) items.push({ ...e, ts: now, base: known[0] });
  }
  const gonePages = new Set();
  Object.keys(els).forEach((key) => {
    if (!cur.has(key) && key.startsWith('page:') && (!present || present.has(key))) gonePages.add(splitKey(key)[1]);
  });
  Object.keys(els).forEach((key) => {
    if (cur.has(key)) return;
    const [kind, id] = splitKey(key);
    if (kind === 'meta') return;
    if (present && !present.has(key)) {
      lost.push(key);
      return;
    }
    // Les éléments d'une page supprimée ne sont pas effacés un par un : la page suffit.
    if (CHILD_KINDS.includes(kind) && gonePages.has(els[key][2])) return;
    items.push({ kind, id, page_id: els[key][2] || null, data: {}, deleted: true, ts: now, base: els[key][0] });
  });
  return { items, lost, keys: new Set(cur.keys()) };
};

/**
 * Clés « vues ici » à retenir après un envoi préparé. Un effacement pas encore confirmé par le serveur
 * (envoi échoué, hors ligne) reste « vu » : sinon il passerait pour une perte et le trait reviendrait.
 */
export const seenAfter = (keys, before, els = {}) => new Set([...keys, ...[...(before || [])].filter((k) => els[k])]);

export const diffNotebook = (nb, now = Date.now(), present = null) => planPush(nb, now, present).items;

/** L'élément est-il de moi (écrit ici, ou envoyé par moi) ? Sert à limiter « Annuler » à mes propres actions. */
export const isMineElement = (nb, kind, id) => {
  const known = nb.collab?.els?.[keyOf(kind, id)];
  return !known || known[3] !== 0;
};

const ARRAY_KIND = { strokes: 'stroke', textBoxes: 'text', instruments: 'instrument', images: 'image', masks: 'mask' };
/**
 * « Annuler » / « Rétablir » dans un cahier partagé : applique l'instantané à MES éléments seulement.
 * Ceux des autres, apparus ou modifiés depuis, restent tels quels.
 */
export const ownSnapshotPatch = (page, snapshot, isMine) => {
  const patch = {};
  Object.entries(ARRAY_KIND).forEach(([arr, kind]) => {
    const current = page[arr] || [];
    const snap = snapshot[arr] || [];
    const snapById = new Map(snap.map((e) => [e.id, e]));
    const curIds = new Set(current.map((e) => e.id));
    const kept = [];
    current.forEach((e) => {
      if (!isMine(kind, e.id)) kept.push(e); // pas le mien : intact
      else if (snapById.has(e.id)) kept.push(snapById.get(e.id)); // le mien : comme dans l'instantané
      // le mien, absent de l'instantané : annulé
    });
    snap.forEach((e) => {
      if (!curIds.has(e.id) && isMine(kind, e.id)) kept.push(e); // le mien, effacé depuis : rétabli
    });
    patch[arr] = kept;
  });
  return patch;
};

/** Marque des éléments comme connus du serveur (après un envoi réussi ou une lecture). */
const track = (els, row, data, me) => {
  const key = keyOf(row.kind, row.id ?? row.elem_id);
  if (row.deleted) delete els[key];
  else els[key] = [Number(row.seq), fingerprint(data ?? row.data, row.page_id), row.page_id || '', me && row.author && row.author !== me ? 0 : 1];
};

const ORDER = { meta: 0, section: 1, page: 2 };
const rank = (r) => ORDER[r.kind] ?? 3;
const bySeq = (a, b) => Number(a.seq) - Number(b.seq);
const sortOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.id).localeCompare(String(b.id));
const idOf = (r) => r.elem_id ?? r.id;

/**
 * Applique des lignes du serveur (ordre : méta, sections, pages, puis contenus ; par séquence).
 * Les modifications locales non envoyées d'un élément sont respectées : l'élément local est gardé
 * tant que son empreinte diffère de celle du dernier échange (il sera envoyé, la fusion se fait au serveur).
 * `moveCursor: false` : lignes reprises après un envoi (réponses du serveur) — elles ne prouvent pas qu'on a tout lu avant.
 * @returns {{ notebook, newPages: string[], cursor: number }}
 */
export const applyRows = (nb, rows, { keepLocal = true, me = null, moveCursor = true } = {}) => {
  const els = { ...(nb.collab?.els || {}) };
  let out = { ...nb };
  let sections = (nb.sections || []).map((s) => ({ ...s, pages: [...(s.pages || [])] }));
  const orders = new Map(); // clé → ordre reçu
  const newPages = [];
  let cursor = Number(nb.collab?.seq || 0);

  // Éléments modifiés ici depuis le dernier échange, calculés une seule fois avant d'appliquer quoi que ce soit.
  const dirtySet = new Set();
  if (keepLocal) {
    for (const [key, e] of elementsOf(nb)) {
      const known = els[key];
      if (known && known[1] !== fingerprint(e.data, e.page_id)) dirtySet.add(key);
    }
  }
  const dirty = (kind, id) => dirtySet.has(keyOf(kind, id));
  // Page retirée par un autre : on oublie son contenu, sinon il serait ensuite « effacé par moi » chez tous.
  const forgetPage = (pageId, itself = false) => {
    if (itself) delete els[keyOf('page', pageId)];
    Object.keys(els).forEach((key) => {
      if (els[key][2] === pageId && CHILD_KINDS.includes(splitKey(key)[0])) delete els[key];
    });
  };
  const findPage = (pageId) => {
    for (const s of sections) {
      const i = s.pages.findIndex((p) => p.id === pageId);
      if (i >= 0) return { s, i };
    }
    return null;
  };

  const sorted = [...rows].sort((a, b) => rank(a) - rank(b) || bySeq(a, b));
  for (const row of sorted) {
    const id = idOf(row);
    const kind = row.kind;
    if (moveCursor) cursor = Math.max(cursor, Number(row.seq));
    // Déjà vu (mon propre écho, ou une relecture) : surtout ne pas remettre ce que j'ai effacé depuis.
    const known = keepLocal ? els[keyOf(kind, id)] : undefined;
    if (known && Number(row.seq) <= known[0]) continue;
    if (dirty(kind, id) && kind !== 'meta') {
      // Modifié ici et ailleurs : on garde la version locale. Sa base reste l'ancienne séquence :
      // à l'envoi, le serveur voit la modification d'un autre et tranche (copie pour un texte).
      continue;
    }
    if (kind === 'meta') {
      if (!dirty('meta', 'meta')) {
        out = { ...out, ...row.data };
        track(els, { ...row, id }, row.data, me);
      }
    } else if (kind === 'section') {
      const at = sections.findIndex((s) => s.id === id);
      if (row.deleted) {
        if (at >= 0) sections.splice(at, 1)[0].pages.forEach((p) => forgetPage(p.id, true));
      } else {
        const { order, ...rest } = row.data;
        orders.set(keyOf(kind, id), order);
        if (at >= 0) sections[at] = { ...sections[at], ...rest, id };
        else sections.push({ ...rest, id, pages: [] });
      }
      track(els, { ...row, id }, undefined, me);
    } else if (kind === 'page') {
      const found = findPage(id);
      if (row.deleted) {
        if (found) found.s.pages.splice(found.i, 1);
        forgetPage(id);
      } else {
        const { order, ...rest } = row.data;
        orders.set(keyOf(kind, id), order);
        const target = sections.find((s) => s.id === row.page_id) || sections[0];
        if (!target) continue;
        if (found) {
          const prev = found.s.pages[found.i];
          if (found.s !== target) found.s.pages.splice(found.i, 1);
          const merged = { ...prev, ...rest, id };
          if (found.s === target) found.s.pages[found.i] = merged;
          else target.pages.push(merged);
        } else {
          target.pages.push({ strokes: [], textBoxes: [], instruments: [], images: [], masks: [], ...rest, id });
          newPages.push(id);
        }
      }
      track(els, { ...row, id }, undefined, me);
    } else if (KIND_TO_ARRAY[kind]) {
      const arr = KIND_TO_ARRAY[kind];
      const found = findPage(row.page_id);
      if (found) {
        const page = found.s.pages[found.i];
        const list = (page[arr] || []).filter((e) => e.id !== id);
        if (!row.deleted) {
          const at = (page[arr] || []).findIndex((e) => e.id === id);
          const el = { ...row.data, id };
          if (at >= 0) list.splice(at, 0, el);
          else list.push(el);
        }
        found.s.pages[found.i] = { ...page, [arr]: list };
        track(els, { ...row, id }, undefined, me);
      } else if (row.deleted) {
        track(els, { ...row, id }, undefined, me);
      }
      // page inconnue : contenu lu avec la page quand elle arrivera (voir `newPages`)
    }
  }

  // Ordre des sections et des pages : celui des lignes reçues, puis l'ordre local pour le reste.
  const rankOf = (kind) => (x, i) => ({ id: x.id, order: orders.has(keyOf(kind, x.id)) ? orders.get(keyOf(kind, x.id)) : i });
  const orderBy = (list, kind) => {
    const ranked = list.map((x, i) => ({ x, ...rankOf(kind)(x, i) }));
    ranked.sort(sortOrder);
    return ranked.map((r) => r.x);
  };
  sections = orderBy(sections, 'section').map((s) => ({ ...s, pages: orderBy(s.pages, 'page') }));

  const collab = { ...(nb.collab || {}), els, seq: cursor };
  return { notebook: { ...out, sections, collab }, newPages, cursor };
};

/** Après un envoi : mémorise ce que le serveur a accepté et renvoie les lignes à reprendre localement. */
export const applyPushResults = (nb, items, results) => {
  const els = { ...(nb.collab?.els || {}) };
  const takeServer = [];
  const textConflicts = [];
  results.forEach((r, i) => {
    const sent = items[i];
    if (!sent) return;
    // Une version plus récente d'un autre est arrivée pendant l'envoi : c'est elle qui est suivie.
    if ((els[keyOf(sent.kind, sent.id)]?.[0] || 0) > Number(r.seq)) return;
    if (r.status === 'ok') {
      if (sent.deleted) delete els[keyOf(sent.kind, sent.id)];
      else els[keyOf(sent.kind, sent.id)] = [Number(r.seq), fingerprint(sent.data, sent.page_id), sent.page_id || '', 1];
    } else {
      // kept / stale / conflict : le serveur a une version qui l'emporte ; on la reprend.
      takeServer.push({ ...r, elem_id: r.id });
      if (r.status === 'conflict') textConflicts.push({ sent, server: r });
    }
  });
  return { notebook: { ...nb, collab: { ...(nb.collab || {}), els } }, takeServer, textConflicts };
};

/** Cahier local construit à partir de toutes les lignes (première réception). */
export const notebookFromRows = (rows, collab, me = null) => {
  const base = { id: collab.id, sections: [], collab: { ...collab, els: {}, seq: 0 } };
  return applyRows(base, rows, { keepLocal: false, me }).notebook;
};

/** Suivi d'un cahier qu'on vient d'envoyer en entier (création du partage). */
export const trackInitial = (nb, items, results) => {
  const els = {};
  results.forEach((r, i) => {
    const sent = items[i];
    if (sent && r.status === 'ok') els[keyOf(sent.kind, sent.id)] = [Number(r.seq), fingerprint(sent.data, sent.page_id), sent.page_id || '', 1];
  });
  const seq = results.reduce((m, r) => Math.max(m, Number(r.seq) || 0), 0);
  return { ...nb, collab: { ...(nb.collab || {}), els, seq } };
};

/** Copie « en conflit » d'un texte modifié en même temps ailleurs : décalée, rien n'est perdu. */
export const conflictCopyOfText = (text, newId) => ({
  ...text,
  id: newId,
  x: (Number(text.x) || 0) + 24,
  y: (Number(text.y) || 0) + 24,
});
