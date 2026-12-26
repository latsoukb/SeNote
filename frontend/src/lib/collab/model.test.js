import {
  isMineElement,
  ownSnapshotPatch,
  planPush,
  applyPushResults,
  applyRows,
  conflictCopyOfText,
  diffNotebook,
  elementsOf,
  notebookFromRows,
  notebookToItems,
  trackInitial,
} from './model';

const stroke = (id, n = 2) => ({ id, color: '#000', width: 2, points: Array.from({ length: n }, (_, i) => ({ x: i, y: i, p: 0.5 })) });
const page = (id, extra = {}) => ({ id, template: 'seyes', strokes: [], textBoxes: [], instruments: [], ...extra });
const notebook = () => ({
  id: 'nb1',
  title: 'Physique',
  cover: 'paper',
  createdAt: 1,
  updatedAt: 2,
  sections: [{ id: 'sec1', name: 'Cours', pages: [page('p1', { strokes: [stroke('s1')], textBoxes: [{ id: 't1', x: 10, y: 10, text: 'Bonjour' }] }), page('p2')] }],
});

/** Faux serveur : applique collab_push comme le SQL (version simplifiée mais fidèle aux règles). */
const makeServer = () => {
  let seq = 0;
  const rows = new Map();
  return {
    rows,
    push(author, items) {
      return items.map((it) => {
        const key = `${it.kind}:${it.id}`;
        const ex = rows.get(key);
        const put = (deleted) => {
          const r = { kind: it.kind, elem_id: it.id, page_id: it.page_id || null, data: JSON.parse(JSON.stringify(it.data || {})), deleted, author, ts: it.ts, seq: ++seq };
          rows.set(key, r);
          return r;
        };
        const reply = (status, r) => ({ status, kind: r.kind, id: r.elem_id, page_id: r.page_id, data: r.data, deleted: r.deleted, author: r.author, ts: r.ts, seq: r.seq });
        if (!ex) return reply('ok', put(!!it.deleted));
        const unseen = it.base == null || ex.seq > it.base;
        if (ex.author === author || !unseen) return reply('ok', put(!!it.deleted));
        if (it.deleted) return reply(ex.deleted ? 'ok' : 'kept', ex);
        if (ex.deleted) return reply('ok', put(false));
        if (it.kind === 'text') return reply('conflict', ex);
        if (it.ts >= ex.ts) return reply('ok', put(false));
        return reply('stale', ex);
      });
    },
    since(n) {
      return [...rows.values()].filter((r) => r.seq > n);
    },
  };
};

/** Un client : cahier local + échanges. */
const client = (server, name, nb) => {
  const c = { name, nb };
  c.push = () => {
    const items = diffNotebook(c.nb, Date.now());
    if (!items.length) return 0;
    const res = server.push(name, items);
    const out = applyPushResults(c.nb, items, res);
    c.nb = out.notebook;
    if (out.takeServer.length) c.nb = applyRows(c.nb, out.takeServer, { keepLocal: false, me: name, moveCursor: false }).notebook;
    out.textConflicts.forEach(({ sent }, i) => {
      const copy = conflictCopyOfText(sent.data, `copy${i}${name}`);
      c.nb = { ...c.nb, sections: c.nb.sections.map((s) => ({ ...s, pages: s.pages.map((p) => (p.id === sent.page_id ? { ...p, textBoxes: [...p.textBoxes, copy] } : p)) })) };
    });
    return items.length;
  };
  c.pull = () => {
    const rows = server.since(c.nb.collab.seq);
    if (rows.length) c.nb = applyRows(c.nb, rows, { me: name }).notebook;
  };
  return c;
};

const setup = () => {
  const server = makeServer();
  const owner = notebook();
  const items = notebookToItems(owner, 1000);
  const res = server.push('A', items);
  const a = client(server, 'A', trackInitial({ ...owner, collab: { id: 'nb1' } }, items, res));
  const b = client(server, 'B', notebookFromRows(server.since(0).map((r) => r), { id: 'nb1', role: 'editor' }, 'B'));
  return { server, a, b };
};

const strokesOf = (nb, pid) => nb.sections.flatMap((s) => s.pages).find((p) => p.id === pid).strokes.map((s) => s.id).sort();
const pagesOf = (nb) => nb.sections.flatMap((s) => s.pages.map((p) => p.id));
const textOf = (nb, pid) => nb.sections.flatMap((s) => s.pages).find((p) => p.id === pid).textBoxes.map((t) => `${t.id}:${t.text}`).sort();

describe('cahier partagé : modèle', () => {
  test('le cahier reconstruit depuis le serveur est identique à l’original', () => {
    const { a, b } = setup();
    expect(b.nb.title).toBe('Physique');
    expect(pagesOf(b.nb)).toEqual(['p1', 'p2']);
    expect(strokesOf(b.nb, 'p1')).toEqual(['s1']);
    expect(textOf(b.nb, 'p1')).toEqual(['t1:Bonjour']);
    expect([...elementsOf(b.nb).keys()].sort()).toEqual([...elementsOf(a.nb).keys()].sort());
    expect(diffNotebook(b.nb)).toEqual([]);
    expect(diffNotebook(a.nb)).toEqual([]);
  });

  test('un trait ajouté chez l’un apparaît chez l’autre, sans rien envoyer en retour', () => {
    const { a, b } = setup();
    a.nb = { ...a.nb, sections: [{ ...a.nb.sections[0], pages: [{ ...a.nb.sections[0].pages[0], strokes: [...a.nb.sections[0].pages[0].strokes, stroke('s2', 50)] }, a.nb.sections[0].pages[1]] }] };
    expect(a.push()).toBe(1);
    b.pull();
    expect(strokesOf(b.nb, 'p1')).toEqual(['s1', 's2']);
    expect(diffNotebook(b.nb)).toEqual([]);
  });

  test('traits tracés en même temps : les deux restent', () => {
    const { a, b } = setup();
    const add = (c, id) => {
      const p = c.nb.sections[0].pages[0];
      c.nb = { ...c.nb, sections: [{ ...c.nb.sections[0], pages: [{ ...p, strokes: [...p.strokes, stroke(id)] }, c.nb.sections[0].pages[1]] }] };
    };
    add(a, 'sa');
    add(b, 'sb');
    a.push();
    b.push();
    a.pull();
    b.pull();
    expect(strokesOf(a.nb, 'p1')).toEqual(['s1', 'sa', 'sb']);
    expect(strokesOf(b.nb, 'p1')).toEqual(['s1', 'sa', 'sb']);
  });

  test('effacer un trait se propage ; la gomme chez l’un ne retire rien d’autre', () => {
    const { a, b } = setup();
    a.nb = { ...a.nb, sections: [{ ...a.nb.sections[0], pages: [{ ...a.nb.sections[0].pages[0], strokes: [] }, a.nb.sections[0].pages[1]] }] };
    a.push();
    b.pull();
    expect(strokesOf(b.nb, 'p1')).toEqual([]);
    expect(textOf(b.nb, 'p1')).toEqual(['t1:Bonjour']);
  });

  test('même texte modifié des deux côtés : le serveur garde le premier, l’autre devient une copie visible', () => {
    const { a, b } = setup();
    const edit = (c, text) => {
      const p = c.nb.sections[0].pages[0];
      c.nb = { ...c.nb, sections: [{ ...c.nb.sections[0], pages: [{ ...p, textBoxes: p.textBoxes.map((t) => ({ ...t, text })) }, c.nb.sections[0].pages[1]] }] };
    };
    edit(a, 'Version Awa');
    edit(b, 'Version Bob');
    a.push();
    b.push();
    a.pull();
    expect(textOf(b.nb, 'p1')).toEqual(expect.arrayContaining(['t1:Version Awa', 'copy0B:Version Bob']));
    b.push();
    a.pull();
    expect(textOf(a.nb, 'p1')).toEqual(textOf(b.nb, 'p1'));
  });

  test('suppression d’un côté, modification de l’autre : la modification l’emporte', () => {
    const { a, b } = setup();
    a.nb = { ...a.nb, sections: [{ ...a.nb.sections[0], pages: [{ ...a.nb.sections[0].pages[0], textBoxes: [] }, a.nb.sections[0].pages[1]] }] };
    const p = b.nb.sections[0].pages[0];
    b.nb = { ...b.nb, sections: [{ ...b.nb.sections[0], pages: [{ ...p, textBoxes: p.textBoxes.map((t) => ({ ...t, text: 'Modifié' })) }, b.nb.sections[0].pages[1]] }] };
    b.push();
    a.push();
    a.pull();
    b.pull();
    expect(textOf(a.nb, 'p1')).toEqual(['t1:Modifié']);
    expect(textOf(b.nb, 'p1')).toEqual(['t1:Modifié']);
  });

  test('deux pages ajoutées en même temps : les deux restent, même ordre partout', () => {
    const { a, b } = setup();
    const addPage = (c, id) => {
      c.nb = { ...c.nb, sections: [{ ...c.nb.sections[0], pages: [...c.nb.sections[0].pages, page(id, { strokes: [stroke(`s-${id}`)] })] }] };
    };
    addPage(a, 'pa');
    addPage(b, 'pb');
    a.push();
    b.push();
    a.pull();
    b.pull();
    // les contenus d'une page nouvelle arrivent avec la page quand elle vient d'un autre client
    expect(pagesOf(a.nb).sort()).toEqual(['p1', 'p2', 'pa', 'pb']);
    expect(pagesOf(a.nb)).toEqual(pagesOf(b.nb));
  });

  test('page supprimée : disparaît chez l’autre, sans envoyer un message par trait', () => {
    const { a, b } = setup();
    a.nb = { ...a.nb, sections: [{ ...a.nb.sections[0], pages: [a.nb.sections[0].pages[1]] }] };
    const items = diffNotebook(a.nb);
    expect(items.map((i) => `${i.kind}:${i.id}`).sort()).toEqual(['page:p1', 'page:p2']); // p2 : seul son rang change
    a.push();
    b.pull();
    expect(pagesOf(b.nb)).toEqual(['p2']);
  });

  test('modification locale non envoyée : une lecture ne l’écrase pas', () => {
    const { a, b } = setup();
    const p = b.nb.sections[0].pages[0];
    b.nb = { ...b.nb, sections: [{ ...b.nb.sections[0], pages: [{ ...p, textBoxes: p.textBoxes.map((t) => ({ ...t, text: 'brouillon local' })) }, b.nb.sections[0].pages[1]] }] };
    const q = a.nb.sections[0].pages[0];
    a.nb = { ...a.nb, sections: [{ ...a.nb.sections[0], pages: [{ ...q, textBoxes: q.textBoxes.map((t) => ({ ...t, text: 'depuis Awa' })) }, a.nb.sections[0].pages[1]] }] };
    a.push();
    b.pull();
    expect(textOf(b.nb, 'p1')).toEqual(['t1:brouillon local']);
    expect(diffNotebook(b.nb)).toHaveLength(1);
  });

  test('titre modifié : repris par les autres', () => {
    const { a, b } = setup();
    a.nb = { ...a.nb, title: 'Physique 2' };
    a.push();
    b.pull();
    expect(b.nb.title).toBe('Physique 2');
  });

  test('l’ordre d’arrivée des lignes ne change pas le résultat', () => {
    const { server } = setup();
    const rows = server.since(0);
    const forward = notebookFromRows(rows, { id: 'nb1' });
    const backward = notebookFromRows([...rows].reverse(), { id: 'nb1' });
    expect(JSON.stringify(elementsOf(forward).size)).toBe(JSON.stringify(elementsOf(backward).size));
    expect(pagesOf(forward)).toEqual(pagesOf(backward));
  });

  test('texte modifié ici pendant qu’un autre le modifie : le serveur voit le conflit, la copie garde mon texte', () => {
    const { a, b } = setup();
    const edit = (c, text) => {
      const p = c.nb.sections[0].pages[0];
      c.nb = { ...c.nb, sections: [{ ...c.nb.sections[0], pages: [{ ...p, textBoxes: p.textBoxes.map((t) => ({ ...t, text })) }, c.nb.sections[0].pages[1]] }] };
    };
    edit(a, 'Awa');
    a.push();
    edit(b, 'Bob (avant d’avoir lu Awa)');
    b.pull(); // la lecture ne doit pas écraser, ni faire croire que Bob a vu la version d’Awa
    b.push();
    expect(textOf(b.nb, 'p1')).toEqual(expect.arrayContaining(['t1:Awa']));
    expect(textOf(b.nb, 'p1').some((x) => x.endsWith('Bob (avant d’avoir lu Awa)'))).toBe(true);
  });

  test('suppression distante d’un élément modifié ici : ma modification est gardée et renvoyée', () => {
    const { a, b } = setup();
    a.nb = { ...a.nb, sections: [{ ...a.nb.sections[0], pages: [{ ...a.nb.sections[0].pages[0], textBoxes: [] }, a.nb.sections[0].pages[1]] }] };
    a.push();
    const p = b.nb.sections[0].pages[0];
    b.nb = { ...b.nb, sections: [{ ...b.nb.sections[0], pages: [{ ...p, textBoxes: p.textBoxes.map((t) => ({ ...t, text: 'je le garde' })) }, b.nb.sections[0].pages[1]] }] };
    b.pull();
    expect(textOf(b.nb, 'p1')).toEqual(['t1:je le garde']);
    b.push();
    a.pull();
    expect(textOf(a.nb, 'p1')).toEqual(['t1:je le garde']);
  });

  test('un trait des autres écrasé par une écriture locale périmée n’est jamais effacé chez eux', () => {
    const { a, b } = setup();
    const present = new Set(planPush(b.nb).keys); // dernier passage de Bob
    const p = a.nb.sections[0].pages[0];
    a.nb = { ...a.nb, sections: [{ ...a.nb.sections[0], pages: [{ ...p, strokes: [...p.strokes, stroke('sa')] }, a.nb.sections[0].pages[1]] }] };
    a.push();
    b.pull(); // sa arrive chez Bob
    // écriture périmée de Bob : sa liste de traits ne contient pas « sa »
    const q = b.nb.sections[0].pages[0];
    b.nb = { ...b.nb, sections: [{ ...b.nb.sections[0], pages: [{ ...q, strokes: q.strokes.filter((s) => s.id !== 'sa') }, b.nb.sections[0].pages[1]] }] };
    const plan = planPush(b.nb, Date.now(), present);
    expect(plan.items.find((i) => i.deleted)).toBeUndefined();
    expect(plan.lost).toEqual(['stroke:sa']);
    // un effacement voulu (le trait était présent au passage précédent) part bien
    const wanted = planPush(b.nb, Date.now(), new Set([...present, 'stroke:sa']));
    expect(wanted.items.filter((i) => i.deleted).map((i) => i.id)).toEqual(['sa']);
  });

  test('Annuler dans un cahier partagé ne touche que mes éléments', () => {
    const { a, b } = setup();
    const snapshotB = { strokes: b.nb.sections[0].pages[0].strokes, textBoxes: b.nb.sections[0].pages[0].textBoxes, instruments: [] }; // avant que Bob trace
    const p = b.nb.sections[0].pages[0];
    b.nb = { ...b.nb, sections: [{ ...b.nb.sections[0], pages: [{ ...p, strokes: [...p.strokes, stroke('bob1')] }, b.nb.sections[0].pages[1]] }] };
    const q = a.nb.sections[0].pages[0];
    a.nb = { ...a.nb, sections: [{ ...a.nb.sections[0], pages: [{ ...q, strokes: [...q.strokes, stroke('awa1')] }, a.nb.sections[0].pages[1]] }] };
    a.push();
    b.pull();
    const page = b.nb.sections[0].pages[0];
    expect(strokesOf(b.nb, 'p1')).toEqual(['awa1', 'bob1', 's1']);
    b.push();
    const patch = ownSnapshotPatch(page, snapshotB, (kind, id) => isMineElement(b.nb, kind, id));
    expect(patch.strokes.map((s) => s.id).sort()).toEqual(['awa1', 's1']); // « bob1 » annulé, « awa1 » intact
    // Rétablir : l’instantané « après » ne retire pas les traits des autres
    const after = { strokes: page.strokes, textBoxes: page.textBoxes, instruments: [] };
    const undone = { ...page, ...patch };
    const redo = ownSnapshotPatch(undone, after, (kind, id) => isMineElement(b.nb, kind, id));
    expect(redo.strokes.map((s) => s.id).sort()).toEqual(['awa1', 'bob1', 's1']);
  });

  test('hasard : trois clients, opérations et échanges dans le désordre → tous convergent, aucun trait perdu', () => {
    let seed = 12345;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    for (let round = 0; round < 60; round += 1) {
      const server = makeServer();
      const owner = notebook();
      const items = notebookToItems(owner, 1000);
      const res = server.push('A', items);
      const a = client(server, 'A', trackInitial({ ...owner, collab: { id: 'nb1' } }, items, res));
      const clients = [a, client(server, 'B', notebookFromRows(server.since(0), { id: 'nb1' }, 'B')), client(server, 'C', notebookFromRows(server.since(0), { id: 'nb1' }, 'C'))];
      const drawn = new Set(['s1']);
      const erased = new Set();
      let counter = 0;
      const patchPage = (c, pid, fn) => {
        c.nb = { ...c.nb, sections: c.nb.sections.map((s) => ({ ...s, pages: s.pages.map((p) => (p.id === pid ? fn(p) : p)) })) };
      };
      for (let step = 0; step < 40; step += 1) {
        const c = pick(clients);
        const r = rnd();
        const pids = c.nb.sections[0].pages.map((p) => p.id);
        const pid = pick(pids);
        if (r < 0.4) {
          const id = `x${round}-${(counter += 1)}`;
          patchPage(c, pid, (p) => ({ ...p, strokes: [...p.strokes, stroke(id)] }));
          drawn.add(id);
        } else if (r < 0.5) {
          patchPage(c, pid, (p) => {
            const mine = p.strokes.filter((s) => isMineElement(c.nb, 'stroke', s.id));
            if (!mine.length) return p;
            const gone = pick(mine).id;
            erased.add(gone);
            return { ...p, strokes: p.strokes.filter((s) => s.id !== gone) };
          });
        } else if (r < 0.6) {
          patchPage(c, pid, (p) => ({ ...p, textBoxes: p.textBoxes.map((t) => ({ ...t, text: `${c.name}${step}` })) }));
        } else if (r < 0.65) {
          const id = `pg${round}-${(counter += 1)}`;
          c.nb = { ...c.nb, sections: [{ ...c.nb.sections[0], pages: [...c.nb.sections[0].pages, page(id)] }] };
        } else if (r < 0.85) c.push();
        else c.pull();
      }
      for (let i = 0; i < 4; i += 1) clients.forEach((c) => (c.push(), c.pull()));
      clients.forEach((c) => c.pull());
      const view = (c) => [...elementsOf(c.nb).entries()].filter(([k]) => !k.startsWith('text:copy')).map(([k, e]) => `${k}@${e.page_id}`).sort().join('|');
      expect(view(clients[1])).toBe(view(clients[0]));
      expect(view(clients[2])).toBe(view(clients[0]));
      // aucun trait dessiné n'a disparu, sauf ceux effacés volontairement
      const alive = new Set(clients[0].nb.sections.flatMap((s) => s.pages.flatMap((p) => p.strokes.map((x) => x.id))));
      drawn.forEach((id) => {
        if (!erased.has(id)) expect(alive.has(id)).toBe(true);
      });
    }
  });

  test('images, caches et marge d’une page voyagent comme les autres éléments', () => {
    const { a, b } = setup();
    const p = a.nb.sections[0].pages[0];
    a.nb = { ...a.nb, sections: [{ ...a.nb.sections[0], pages: [{ ...p, margin: 'right', images: [{ id: 'im1', src: 'img:z', x: 1, y: 2, w: 3, h: 4 }], masks: [{ id: 'mk1', x: 0, y: 0, w: 9, h: 9, hidden: true }] }, a.nb.sections[0].pages[1]] }] };
    a.push();
    b.pull();
    const pb = b.nb.sections[0].pages[0];
    expect(pb.margin).toBe('right');
    expect(pb.images.map((i) => i.id)).toEqual(['im1']);
    expect(pb.masks[0].hidden).toBe(true);
    // un cache levé chez Bob se voit chez Awa
    b.nb = { ...b.nb, sections: [{ ...b.nb.sections[0], pages: [{ ...pb, masks: pb.masks.map((m) => ({ ...m, hidden: false })) }, b.nb.sections[0].pages[1]] }] };
    b.push();
    a.pull();
    expect(a.nb.sections[0].pages[0].masks[0].hidden).toBe(false);
  });
});

describe('cahier partagé : sans perte avec des envois et des lectures rapprochés', () => {
  const setStrokes = (c, strokes) => {
    const [p1, ...rest] = c.nb.sections[0].pages;
    c.nb = { ...c.nb, sections: [{ ...c.nb.sections[0], pages: [{ ...p1, strokes }, ...rest] }] };
  };

  test('un trait envoyé puis effacé ne revient pas avec son propre écho', () => {
    const { server, a } = setup();
    setStrokes(a, [stroke('s1'), stroke('s9')]);
    a.push();
    const echo = [server.rows.get('stroke:s9')];
    setStrokes(a, [stroke('s1')]);
    a.nb = applyRows(a.nb, echo, { me: 'A', moveCursor: false }).notebook;
    a.pull();
    expect(strokesOf(a.nb, 'p1')).toEqual(['s1']);
    expect(diffNotebook(a.nb).map((i) => [i.id, i.deleted])).toEqual([['s9', true]]);
  });

  test('page retirée par un autre : je n’envoie pas la suppression de son contenu', () => {
    const { a, b } = setup();
    a.nb = { ...a.nb, sections: [{ ...a.nb.sections[0], pages: [a.nb.sections[0].pages[1]] }] };
    a.push();
    b.pull();
    expect(diffNotebook(b.nb)).toEqual([]);
  });

  test('réponse d’envoi arrivée après une version plus récente : elle ne la recouvre pas', () => {
    const { server, a, b } = setup();
    setStrokes(a, [stroke('s1', 3)]);
    const items = diffNotebook(a.nb);
    const results = server.push('A', items);
    b.pull();
    setStrokes(b, [stroke('s1', 7)]);
    b.push();
    a.nb = applyRows(a.nb, [server.rows.get('stroke:s1')], { keepLocal: false, me: 'A', moveCursor: false }).notebook;
    a.nb = applyPushResults(a.nb, items, results).notebook;
    expect(diffNotebook(a.nb)).toEqual([]);
  });
});
