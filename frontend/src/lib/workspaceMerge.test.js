import { dedupeById, dedupeNotebooks, mergeWorkspaces } from './workspaceMerge';
import { flattenPages, insertSection } from './notebookSections';

const page = (id) => ({ id, strokes: [], textBoxes: [] });
const nb = (id, updatedAt = 1, sections = [{ id: `s-${id}`, title: 'A', pages: [page(`${id}-p1`)] }]) => ({ id, title: id, updatedAt, sections });
const empty = { notebooks: [], pages: [] };

describe('mergeWorkspaces', () => {
  test('un cahier créé pendant la synchro du démarrage est conservé', () => {
    const live = { folders: [], notebooks: [nb('nouveau', 50)], trash: empty, savedAt: 50 };
    const incoming = { folders: [], notebooks: [nb('ancien', 10)], trash: empty, savedAt: 10 };
    const out = mergeWorkspaces(live, incoming);
    expect(out.notebooks.map((n) => n.id).sort()).toEqual(['ancien', 'nouveau']);
  });

  test('un même cahier des deux côtés : le plus récent gagne, sans doublon', () => {
    const live = { notebooks: [nb('a', 100)], folders: [], trash: empty };
    const incoming = { notebooks: [nb('a', 200), nb('b', 5)], folders: [], trash: empty };
    const out = mergeWorkspaces(live, incoming);
    expect(out.notebooks).toHaveLength(2);
    expect(out.notebooks.find((n) => n.id === 'a').updatedAt).toBe(200);
    const same = mergeWorkspaces({ notebooks: [nb('a', 100)], folders: [], trash: empty }, { notebooks: [nb('a', 100)], folders: [], trash: empty });
    expect(same.notebooks).toHaveLength(1);
  });

  test('un cahier mis à la Corbeille ne revient pas', () => {
    const live = { notebooks: [], folders: [], trash: { notebooks: [nb('x')], pages: [] } };
    const out = mergeWorkspaces(live, { notebooks: [nb('x')], folders: [], trash: empty });
    expect(out.notebooks).toHaveLength(0);
    expect(out.trash.notebooks).toHaveLength(1);
  });
});

describe('dédoublonnage par identifiant', () => {
  test('dedupeById garde une entrée par id', () => {
    expect(dedupeById([{ id: 1 }, { id: 2 }, { id: 1 }])).toHaveLength(2);
  });

  test('une page en double (même id) n\'apparaît qu\'une fois, de vraies pages distinctes restent', () => {
    const doublon = nb('a', 1, [{ id: 's', title: 'T', pages: [page('p1'), page('p2'), page('p1')] }]);
    const [out] = dedupeNotebooks([doublon]);
    expect(out.sections[0].pages.map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  test('deux cahiers distincts de même titre sont conservés', () => {
    const a = { ...nb('a'), title: 'art' };
    const b = { ...nb('b'), title: 'art' };
    expect(dedupeNotebooks([a, b])).toHaveLength(2);
  });
});

describe('insertSection', () => {
  const sections = [{ id: 's1', title: 'Cours', pages: [page('p1'), page('p2'), page('p3')] }];
  const doc = { id: 'doc', title: 'Annale', pages: [page('d1'), page('d2')] };
  const ids = (secs) => flattenPages(secs).map((p) => p.id);

  test('au début', () => {
    const r = insertSection(sections, doc, { kind: 'start' });
    expect(ids(r.sections)).toEqual(['d1', 'd2', 'p1', 'p2', 'p3']);
    expect(r.firstPageIndex).toBe(0);
  });

  test('à la fin', () => {
    const r = insertSection(sections, doc, { kind: 'end' });
    expect(ids(r.sections)).toEqual(['p1', 'p2', 'p3', 'd1', 'd2']);
    expect(r.firstPageIndex).toBe(3);
  });

  test('au milieu : après la page 2, l\'intercalaire d\'origine est coupé en deux', () => {
    const r = insertSection(sections, doc, { kind: 'after', pageId: 'p2' }, () => 's1-suite');
    expect(ids(r.sections)).toEqual(['p1', 'p2', 'd1', 'd2', 'p3']);
    expect(r.firstPageIndex).toBe(2);
    expect(r.sections.map((s) => s.title)).toEqual(['Cours', 'Annale', 'Cours']);
    expect(new Set(r.sections.map((s) => s.id)).size).toBe(3);
  });

  test('après la dernière page : pas de coupure, pas de section vide', () => {
    const r = insertSection(sections, doc, { kind: 'after', pageId: 'p3' });
    expect(r.sections).toHaveLength(2);
    expect(ids(r.sections)).toEqual(['p1', 'p2', 'p3', 'd1', 'd2']);
  });

  test('avec plusieurs intercalaires, le rang tient compte des pages précédentes', () => {
    const two = [...sections, { id: 's2', title: 'TD', pages: [page('t1'), page('t2')] }];
    const r = insertSection(two, doc, { kind: 'after', pageId: 't1' });
    expect(ids(r.sections)).toEqual(['p1', 'p2', 'p3', 't1', 'd1', 'd2', 't2']);
    expect(r.firstPageIndex).toBe(4);
  });
});
