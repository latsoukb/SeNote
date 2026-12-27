import { diff, merge3, mergeWorkspace3, patch, same } from './workspaceDelta';

const stroke = (id, x = 1) => ({ id, points: [{ x, y: 2 }] });
const nb = (id, strokes = [], extra = {}) => ({ id, title: id, updatedAt: 1, sections: [{ id: `s-${id}`, pages: [{ id: `p-${id}`, strokes }] }], ...extra });
const ws = (notebooks, trash = { notebooks: [], pages: [] }) => ({ folders: [], notebooks, trash });
const inks = (w, id) => w.notebooks.find((n) => n.id === id).sections[0].pages[0].strokes.map((s) => s.id);
const ids = (l) => l.map((e) => e.id);

test('deux onglets : cahier créé ici, trait écrit là, traits des deux côtés sur la même page', () => {
  const base = ws([nb('a', [stroke('0')])]);
  const out = mergeWorkspace3(base, ws([nb('neuf'), nb('a', [stroke('0'), stroke('1'), stroke('2')])]), ws([nb('a', [stroke('0'), stroke('9')], { updatedAt: 5 })]));
  expect(ids(out.notebooks)).toEqual(['neuf', 'a']);
  expect(inks(out, 'a').sort()).toEqual(['0', '1', '2', '9']);
  expect(out.notebooks[1].updatedAt).toBe(5);
});

test('un trait gommé d’un côté reste gommé ; effacé ici mais modifié là : gardé', () => {
  const base = ws([nb('a', [stroke('0'), stroke('1')]), nb('b')]);
  const out = mergeWorkspace3(base, ws([nb('a', [stroke('1')])]), ws([nb('a', [stroke('0'), stroke('1'), stroke('2')]), nb('b', [stroke('x')])]));
  expect(inks(out, 'a')).toEqual(['1', '2']);
  expect(inks(out, 'b')).toEqual(['x']);
});

test('corbeille : mis à la corbeille d’un côté, il y va ; modifié de l’autre, il reste vivant', () => {
  const base = ws([nb('a')]);
  const binned = ws([], { notebooks: [{ ...nb('a'), deletedAt: 3 }], pages: [] });
  const gone = mergeWorkspace3(base, ws([nb('a')]), binned);
  expect([gone.notebooks.length, gone.trash.notebooks.length]).toEqual([0, 1]);
  const kept = mergeWorkspace3(base, ws([nb('a', [stroke('1')])]), binned);
  expect([kept.notebooks.length, kept.trash.notebooks.length]).toEqual([1, 0]);
});

test('chacun efface une page différente : l’intercalaire garde une page', () => {
  const two = (pages) => ws([{ id: 'a', sections: [{ id: 's', pages: pages.map((id) => ({ id })) }] }]);
  const out = mergeWorkspace3(two(['1', '2']), two(['1']), two(['2']));
  expect(out.notebooks[0].sections[0].pages).toHaveLength(1);
});

test('rien de neuf : les mêmes objets reviennent, l’écran ne se redessine pas', () => {
  const live = ws([nb('a', [stroke('0')])]);
  const copy = JSON.parse(JSON.stringify(live));
  const out = mergeWorkspace3(copy, live, copy);
  expect(out.notebooks).toBe(live.notebooks);
  expect(out.trash).toBe(live.trash);
});

test('sans état commun : l’union, rien n’est pris pour une suppression', () => {
  const out = mergeWorkspace3(null, ws([nb('a', [stroke('1')])]), ws([nb('a', [stroke('2')]), nb('b')]));
  expect(ids(out.notebooks).sort()).toEqual(['a', 'b']);
  expect(inks(out, 'a').sort()).toEqual(['1', '2']);
});

test('hasard : différence puis rejeu redonne l’état, deux fois aussi, et la fusion d’un seul côté le prend', () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const change = (w) => {
    const next = JSON.parse(JSON.stringify(w));
    for (let k = 0; k < 6; k += 1) {
      const n = next.notebooks[rnd(next.notebooks.length || 1)];
      const kind = rnd(7);
      if (!n || kind === 0) next.notebooks.splice(rnd(next.notebooks.length + 1), 0, nb(`n${rnd(1e9)}`));
      else if (kind === 1 && next.notebooks.length > 1) next.trash.notebooks.unshift(next.notebooks.splice(rnd(next.notebooks.length), 1)[0]);
      else if (kind === 2) next.notebooks.reverse();
      else if (kind === 3) n.title = `t${rnd(99)}`;
      else if (kind === 4) delete n.updatedAt;
      else {
        const list = n.sections[0].pages[0].strokes;
        if (kind === 5 && list.length) list.splice(rnd(list.length), 1);
        else list.splice(rnd(list.length + 1), 0, stroke(`s${rnd(1e9)}`, rnd(9)));
      }
    }
    return next;
  };
  let base = ws([nb('a', [stroke('0')]), nb('b')]);
  for (let i = 0; i < 400; i += 1) {
    const next = change(base);
    const d = JSON.parse(JSON.stringify(diff(base, next) || null));
    const once = patch(base, d);
    expect(once).toEqual(next);
    expect(patch(once, d)).toEqual(next);
    expect(same(merge3(base, base, next), next)).toBe(true);
    expect(same(merge3(base, next, base), next)).toBe(true);
    const other = change(base);
    const both = mergeWorkspace3(base, next, other);
    const alive = new Set([...ids(both.notebooks), ...ids(both.trash.notebooks)]);
    [...next.notebooks, ...other.notebooks].forEach((n) => expect(alive.has(n.id)).toBe(true));
    base = i % 20 ? next : ws([nb('a', [stroke('0')]), nb('b')]);
  }
});
