/**
 * Différence et fusion d'espaces de travail, sans connaître leur contenu : les listes d'éléments à `id`
 * (dossiers, cahiers, intercalaires, pages, traits…) se comparent élément par élément, le reste en bloc.
 * Sert au journal (ce qui n'est pas encore enregistré) et à la fusion entre deux onglets.
 */
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined;

/** Même contenu. Un champ `undefined` vaut un champ absent, comme en JSON. */
export const same = (a, b) => {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  return Object.keys(a).every((k) => same(a[k], b[k])) && Object.keys(b).every((k) => has(a, k) || b[k] === undefined);
};

/** Map id → élément, ou null si la liste n'est pas faite d'éléments à identifiants uniques. */
const byId = (list) => {
  if (list === undefined) return new Map();
  if (!Array.isArray(list)) return null;
  const map = new Map();
  for (const e of list) {
    if (!isObject(e) || typeof e.id !== 'string' || map.has(e.id)) return null;
    map.set(e.id, e);
  }
  return map;
};

/** Ajoute à `out` les éléments de `source` qui n'y sont pas, chacun après son voisin de gauche. */
const weave = (out, source, wanted) => {
  const present = new Set(out.map((e) => e.id));
  let previous = null;
  source.forEach((e) => {
    if (!present.has(e.id) && wanted.has(e.id)) {
      const at = previous === null ? 0 : out.findIndex((x) => x.id === previous) + 1;
      out.splice(at, 0, wanted.get(e.id));
      present.add(e.id);
    }
    if (present.has(e.id)) previous = e.id;
  });
  return out;
};

const sameOrder = (a, b) => {
  const inB = new Set(b.map((e) => e.id));
  const common = a.filter((e) => inB.has(e.id)).map((e) => e.id);
  const inA = new Set(common);
  return b.filter((e) => inA.has(e.id)).every((e, i) => e.id === common[i]);
};

/**
 * Fusion à trois : `base` est le dernier état commun. Ce qu'un seul côté a changé est pris ; un élément
 * effacé d'un côté et modifié de l'autre est gardé ; un même champ changé des deux côtés garde `mine`.
 */
export const merge3 = (base, mine, theirs, key = '') => {
  if (mine === theirs || same(mine, theirs)) return mine;
  if (same(base, theirs)) return mine;
  if (same(base, mine)) return theirs;
  const [b, m, t] = [byId(base) || new Map(), byId(mine), byId(theirs)];
  if (Array.isArray(mine) && m && t) {
    const kept = new Map();
    new Set([...m.keys(), ...t.keys()]).forEach((id) => {
      const [was, a, z] = [b.get(id), m.get(id), t.get(id)];
      if (a && z) kept.set(id, merge3(was, a, z));
      else if (!was || !same(was, a || z)) kept.set(id, a || z);
    });
    const mineMoved = Array.isArray(base) && !sameOrder(base, mine);
    const [first, second] = mineMoved ? [mine, theirs] : [theirs, mine];
    return weave(first.filter((e) => kept.has(e.id)).map((e) => kept.get(e.id)), second, kept);
  }
  if (isObject(mine) && isObject(theirs)) {
    const out = {};
    new Set([...Object.keys(theirs), ...Object.keys(mine)]).forEach((k) => {
      const v = merge3(isObject(base) ? base[k] : undefined, mine[k], theirs[k], k);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  return key === 'updatedAt' ? Math.max(mine || 0, theirs || 0) : mine;
};

/** Espaces de travail entiers : un cahier encore vivant d'un côté sort de la Corbeille, un intercalaire garde une page. */
export const mergeWorkspace3 = (base, mine, theirs) => {
  const pick = (w) => ({ folders: w?.folders || [], notebooks: w?.notebooks || [], trash: { notebooks: [], pages: [], ...w?.trash } });
  const live = pick(mine);
  const out = merge3(pick(base), live, pick(theirs));
  const mineById = new Map(live.notebooks.map((n) => [n.id, n]));
  const alive = new Set(out.notebooks.map((n) => n.id));
  const notebooks = out.notebooks.map((n) => {
    if (n === mineById.get(n.id)) return n;
    const seen = new Set();
    let changed = false;
    const sections = (n.sections || []).map((s) => {
      // Page déplacée ici, modifiée là-bas : une seule reste.
      const pages = (s.pages || []).filter((p) => !p?.id || (!seen.has(p.id) && seen.add(p.id)));
      if (pages.length === s.pages?.length && pages.length) return s;
      changed = true;
      const before = mineById.get(n.id)?.sections?.find((x) => x.id === s.id)?.pages || [];
      return { ...s, pages: pages.length ? pages : before.filter((p) => !seen.has(p.id)).slice(0, 1) };
    }).filter((s, i, all) => s.pages.length || all.length === 1);
    return changed || sections.length !== (n.sections || []).length ? { ...n, sections } : n;
  });
  const binned = out.trash.notebooks.filter((n) => !alive.has(n.id));
  return {
    folders: same(out.folders, live.folders) ? mine.folders : out.folders,
    notebooks: notebooks.length === live.notebooks.length && notebooks.every((n, i) => n === live.notebooks[i]) ? mine.notebooks : notebooks,
    trash: same({ ...out.trash, notebooks: binned }, mine.trash) ? mine.trash : { ...out.trash, notebooks: binned },
  };
};

/** Ce qui change de `base` à `next`, en JSON compact ; `undefined` si rien. */
export const diff = (base, next) => {
  if (base === next) return undefined;
  const [b, n] = Array.isArray(base) && Array.isArray(next) ? [byId(base), byId(next)] : [];
  if (b && n) {
    const out = {};
    next.forEach((e, i) => {
      if (!b.has(e.id)) (out.add ||= []).push([i ? next[i - 1].id : null, e]);
      else {
        const d = diff(b.get(e.id), e);
        if (d) (out.set ||= {})[e.id] = d;
      }
    });
    const gone = base.filter((e) => !n.has(e.id)).map((e) => e.id);
    if (gone.length) out.del = gone;
    if (!sameOrder(base, next)) out.order = next.map((e) => e.id);
    return Object.keys(out).length ? { list: out } : undefined;
  }
  if (isObject(base) && isObject(next)) {
    const out = {};
    Object.keys(next).forEach((k) => {
      if (next[k] === undefined) return;
      const d = has(base, k) ? diff(base[k], next[k]) : { value: next[k] };
      if (d) (out.set ||= {})[k] = d;
    });
    const gone = Object.keys(base).filter((k) => has(base, k) && !has(next, k));
    if (gone.length) out.del = gone;
    return Object.keys(out).length ? { fields: out } : undefined;
  }
  return same(base, next) ? undefined : { value: next };
};

/** Rejoue une différence. Sans effet la deuxième fois, et sans danger si `base` a changé entre-temps. */
export const patch = (base, delta) => {
  if (!delta) return base;
  if ('value' in delta) return delta.value;
  if (delta.list) {
    const { add = [], set = {}, del = [], order } = delta.list;
    const gone = new Set(del);
    const added = new Map(add.map(([, e]) => [e.id, e]));
    let out = (Array.isArray(base) ? base : [])
      .filter((e) => !gone.has(e.id))
      .map((e) => added.get(e.id) || (Object.prototype.hasOwnProperty.call(set, e.id) ? patch(e, set[e.id]) : e));
    const present = new Set(out.map((e) => e.id));
    add.forEach(([previous, e]) => {
      if (present.has(e.id)) return;
      const at = previous === null ? 0 : out.findIndex((x) => x.id === previous) + 1 || out.length;
      out.splice(at, 0, e);
      present.add(e.id);
    });
    if (order) {
      const byKey = new Map(out.map((e) => [e.id, e]));
      const wanted = new Set(order);
      out = weave(order.filter((id) => byKey.has(id)).map((id) => byKey.get(id)), out, new Map([...byKey].filter(([id]) => !wanted.has(id))));
    }
    return out;
  }
  const { set = {}, del = [] } = delta.fields || {};
  const out = isObject(base) ? { ...base } : {};
  Object.entries(set).forEach(([k, d]) => { out[k] = patch(out[k], d); });
  del.forEach((k) => delete out[k]);
  return out;
};
