import {
  AUTO_GRACE_MS, addMinute, advance, configError, emptyState, formatClock, formatDuration, notebookTotals,
  parseMinutes, pause, remainingMs, resume, sanitizeState, setNotebook, setSetting, skip, start, stop, streak, todayEntries,
} from './engine';

const MIN = 60000;
const T0 = new Date(2026, 11, 24, 10, 0, 0).getTime();
const P25 = { focus: 25, short: 5, long: 15 };
const P50 = { focus: 50, short: 10, long: 20 };
const at = (m) => T0 + m * MIN;
const begin = (config = P25, notebook = 'nbA', state = emptyState(), now = T0) => start(state, config, notebook, now);
const run = (state, now) => advance(state, now).state;
const manual = () => setSetting(emptyState(), 'auto', false);
/** Termine la phase en cours à l'instant exact de sa fin. */
const finish = (state) => run(state, state.session.endsAt);

describe('durées', () => {
  test.each([0, -1, -25, 181, 1e9, Infinity, NaN, 1.5, '', ' ', 'abc', '1e3', '-0', null, undefined])(
    'concentration %p refusée',
    (focus) => {
      expect(configError({ ...P25, focus })).toMatch(/Concentration/);
      const s = emptyState();
      expect(start(s, { ...P25, focus }, null, T0)).toBe(s);
    }
  );
  test.each([['short', 0], ['short', 61], ['long', 0], ['long', -5], ['long', 999999]])('%s = %p refusée', (key, v) => {
    expect(configError({ ...P25, [key]: v })).not.toBeNull();
  });
  test('bornes acceptées et espaces ignorés', () => {
    expect(configError({ focus: 1, short: 1, long: 1 })).toBeNull();
    expect(configError({ focus: 180, short: 60, long: 60 })).toBeNull();
    expect(parseMinutes(' 45 ', 180)).toBe(45);
  });
  test('saisie texte convertie en nombres', () => {
    const s = start(emptyState(), { focus: '30', short: '4', long: '12' }, null, T0);
    expect(s.config).toEqual({ focus: 30, short: 4, long: 12 });
    expect(s.session.endsAt).toBe(at(30));
  });
  test.each([[P25, 25, 5], [P50, 50, 10]])('préréglage %o', (config, focus, brk) => {
    let s = begin(config);
    expect(remainingMs(s.session, T0)).toBe(focus * MIN);
    s = finish(s);
    expect(s.session).toMatchObject({ phase: 'short', status: 'running', endsAt: at(focus + brk) });
  });
  test('un second départ ne remplace pas la session en cours', () => {
    const s = begin();
    expect(start(s, P50, null, at(1))).toBe(s);
  });
});

describe('heure de fin', () => {
  test('le temps restant vient de l’heure de fin, pas du nombre de battements', () => {
    const s = begin();
    expect(remainingMs(s.session, at(24) + 59000)).toBe(1000);
    expect(remainingMs(s.session, at(300))).toBe(0);
  });
  test('rien ne change avant la fin, tout change à la milliseconde de fin', () => {
    const s = begin();
    expect(advance(s, at(25) - 1)).toEqual({ state: s, events: [] });
    expect(advance(s, at(25)).events).toHaveLength(1);
  });
});

describe('pause et reprise', () => {
  test('le temps gelé ne s’écoule pas', () => {
    let s = pause(begin(), at(10));
    expect(remainingMs(s.session, at(500))).toBe(15 * MIN);
    expect(run(s, at(500))).toBe(s);
    s = resume(s, at(500));
    expect(s.session.endsAt).toBe(at(515));
  });
  test('plusieurs pauses s’additionnent sans dérive', () => {
    let s = begin();
    for (let i = 0; i < 20; i += 1) {
      s = pause(s, at(i * 10 + 1));
      s = resume(s, at((i + 1) * 10));
    }
    expect(remainingMs(s.session, at(200))).toBe(5 * MIN);
    s = finish(s);
    expect(s.entries[0].ms).toBe(25 * MIN);
  });
  test('pause deux fois, reprise deux fois : sans effet', () => {
    const paused = pause(begin(), at(1));
    expect(pause(paused, at(2))).toBe(paused);
    const running = resume(paused, at(3));
    expect(resume(running, at(4))).toBe(running);
  });
  test('sans session, aucune action ne fait quoi que ce soit', () => {
    const s = emptyState();
    [pause, resume, addMinute, skip, stop].forEach((fn) => expect(fn(s, T0)).toBe(s));
  });
});

describe('+1 minute', () => {
  test('en marche, en pause et en attente', () => {
    expect(addMinute(begin(), at(1)).session.endsAt).toBe(at(26));
    expect(addMinute(pause(begin(), at(5)), at(9)).session.remainingMs).toBe(21 * MIN);
    let s = finish(start(manual(), P25, null, T0));
    s = addMinute(s, at(30));
    expect(remainingMs(s.session, at(99))).toBe(6 * MIN);
  });
  test('la minute ajoutée compte dans le temps travaillé', () => {
    const s = finish(addMinute(begin(), at(1)));
    expect(s.entries[0].ms).toBe(26 * MIN);
  });
  test('plafonné à 4 heures restantes', () => {
    let s = begin({ focus: 180, short: 5, long: 15 });
    for (let i = 0; i < 200; i += 1) s = addMinute(s, T0);
    expect(remainingMs(s.session, T0)).toBe(240 * MIN);
  });
});

describe('arrêt et passer', () => {
  test('arrêt en plein focus : le temps fait est gardé, sans compter comme session terminée', () => {
    const s = stop(begin(), at(12));
    expect(s.session).toBeNull();
    expect(s.entries).toMatchObject([{ ms: 12 * MIN, complete: false }]);
    expect(s.totals).toEqual({ nbA: 12 * MIN });
    expect(s.days).toEqual({});
  });
  test('arrêt avant une minute : rien dans l’historique', () => {
    const s = stop(begin(), T0 + 59999);
    expect(s.entries).toEqual([]);
    expect(s.totals).toEqual({});
  });
  test('arrêt pendant un focus en pause', () => {
    const s = stop(pause(begin(), at(7)), at(60));
    expect(s.entries[0].ms).toBe(7 * MIN);
  });
  test('arrêt en pleine pause : seule la concentration reste, sans doublon', () => {
    const s = stop(finish(begin()), at(27));
    expect(s.session).toBeNull();
    expect(s.entries).toHaveLength(1);
    expect(s.totals).toEqual({ nbA: 25 * MIN });
  });
  test('passer une pause lance la concentration tout de suite', () => {
    const s = skip(finish(begin()), at(26));
    expect(s.session).toMatchObject({ phase: 'focus', status: 'running', endsAt: at(51), cycle: 1 });
  });
  test('passer une concentration : pause courte, pas de case de cycle', () => {
    const s = skip(begin(), at(3));
    expect(s.session).toMatchObject({ phase: 'short', status: 'running', cycle: 0, endsAt: at(8) });
    expect(s.entries).toMatchObject([{ ms: 3 * MIN, complete: false }]);
  });
  test('passer une phase en attente', () => {
    const waiting = finish(start(manual(), P25, null, T0));
    expect(skip(waiting, at(40)).session).toMatchObject({ phase: 'focus', status: 'running' });
  });
  test('passer une pause en pause', () => {
    const s = skip(pause(finish(begin()), at(26)), at(40));
    expect(s.session).toMatchObject({ phase: 'focus', status: 'running', endsAt: at(65) });
  });
});

describe('cycles', () => {
  test.each([P25, P50])('pause longue après la 4e concentration, puis le cycle repart (%o)', (config) => {
    let s = begin(config);
    const breaks = [];
    for (let i = 0; i < 8; i += 1) {
      s = finish(s);
      breaks.push(s.session.phase);
      expect(remainingMs(s.session, s.session.endsAt - s.session.durationMs)).toBe(config[s.session.phase] * MIN);
      s = finish(s);
    }
    expect(breaks).toEqual(['short', 'short', 'short', 'long', 'short', 'short', 'short', 'long']);
    expect(s.entries).toHaveLength(8);
  });
  test('sans enchaînement, chaque phase attend', () => {
    let s = finish(start(manual(), P25, null, T0));
    expect(s.session).toMatchObject({ phase: 'short', status: 'waiting' });
    expect(run(s, at(1000))).toBe(s);
    s = resume(s, at(30));
    s = finish(s);
    expect(s.session).toMatchObject({ phase: 'focus', status: 'waiting', cycle: 1 });
  });
});

describe('app en arrière-plan, verrouillée ou fermée', () => {
  test('rouverte avant la fin : la concentration continue', () => {
    const reopened = sanitizeState(JSON.parse(JSON.stringify(begin())));
    expect(remainingMs(reopened.session, at(20))).toBe(5 * MIN);
    expect(advance(reopened, at(20)).events).toEqual([]);
  });
  test('rouverte juste après la fin : la pause est entamée', () => {
    const { state, events } = advance(sanitizeState(JSON.parse(JSON.stringify(begin()))), at(27));
    expect(state.session).toMatchObject({ phase: 'short', status: 'running' });
    expect(remainingMs(state.session, at(27))).toBe(3 * MIN);
    expect(events).toMatchObject([{ phase: 'focus', onTime: false }]);
    expect(state.entries[0].endedAt).toBe(at(25));
  });
  test('rouverte des heures après : une seule concentration comptée, la suivante attend', () => {
    const { state, events } = advance(begin(), at(600));
    expect(state.entries).toHaveLength(1);
    expect(state.session).toMatchObject({ phase: 'focus', status: 'waiting', cycle: 1 });
    expect(events.map((e) => e.phase)).toEqual(['focus', 'short']);
  });
  test('pause finie de peu : la concentration démarre à l’heure prévue', () => {
    const s = run(finish(begin()), at(30) + AUTO_GRACE_MS);
    expect(s.session).toMatchObject({ phase: 'focus', status: 'running', endsAt: at(55) });
  });
  test('pause finie depuis plus longtemps : la concentration attend', () => {
    const s = run(finish(begin()), at(30) + AUTO_GRACE_MS + 1);
    expect(s.session).toMatchObject({ phase: 'focus', status: 'waiting' });
    expect(remainingMs(s.session, at(99))).toBe(25 * MIN);
  });
  test('rattraper deux fois ne recompte rien', () => {
    const once = run(begin(), at(600));
    expect(advance(once, at(700))).toEqual({ state: once, events: [] });
  });
});

describe('cahiers', () => {
  test('changement de cahier : le temps est partagé', () => {
    let s = setNotebook(begin(), 'nbB', at(10));
    s = setNotebook(s, 'nbA', at(18));
    s = finish(s);
    expect(s.totals).toEqual({ nbA: 17 * MIN, nbB: 8 * MIN });
    expect(s.entries[0]).toMatchObject({ ms: 25 * MIN, parts: { nbA: 17 * MIN, nbB: 8 * MIN } });
  });
  test('changement pendant une pause de minuteur : rien n’est compté en trop', () => {
    let s = pause(begin(), at(10));
    s = setNotebook(s, 'nbB', at(100));
    s = finish(resume(s, at(100)));
    expect(s.totals).toEqual({ nbA: 10 * MIN, nbB: 15 * MIN });
  });
  test('changement pendant la pause : la concentration suivante va au nouveau cahier', () => {
    let s = setNotebook(finish(begin()), 'nbB', at(27));
    s = finish(finish(s));
    expect(s.totals).toEqual({ nbA: 25 * MIN, nbB: 25 * MIN });
  });
  test('session libre puis cahier ouvert', () => {
    const s = finish(setNotebook(begin(P25, null), 'nbA', at(5)));
    expect(s.totals).toEqual({ '': 5 * MIN, nbA: 20 * MIN });
    expect(notebookTotals(s.totals)).toEqual([{ id: 'nbA', ms: 20 * MIN }, { id: null, ms: 5 * MIN }]);
  });
  test('session sans cahier du début à la fin', () => {
    expect(finish(begin(P25, null)).totals).toEqual({ '': 25 * MIN });
  });
  test('revenir sans cahier garde le dernier, sans session rien ne bouge', () => {
    const s = begin();
    expect(setNotebook(s, null, at(5))).toBe(s);
    expect(setNotebook(s, 'nbA', at(5))).toBe(s);
    const empty = emptyState();
    expect(setNotebook(empty, 'nbA', T0)).toBe(empty);
  });
});

describe('historique', () => {
  test('vide', () => {
    expect(todayEntries(emptyState(), T0)).toEqual([]);
    expect(notebookTotals({})).toEqual([]);
    expect(streak({}, T0)).toBe(0);
  });
  test('une session qui traverse minuit est comptée le jour où elle finit', () => {
    const eve = new Date(2026, 11, 24, 23, 50).getTime();
    const s = finish(start(emptyState(), P25, null, eve));
    expect(s.days).toEqual({ '2026-12-25': 1 });
    expect(todayEntries(s, eve)).toHaveLength(0);
    expect(todayEntries(s, eve + 30 * MIN)).toHaveLength(1);
  });
  test('série : jours d’affilée, encore vivante le lendemain, cassée après un trou', () => {
    const days = { '2026-12-22': 1, '2026-12-23': 3, '2026-12-24': 1 };
    expect(streak(days, T0)).toBe(3);
    expect(streak(days, new Date(2026, 11, 25, 8).getTime())).toBe(3);
    expect(streak(days, new Date(2026, 11, 26, 8).getTime())).toBe(0);
    expect(streak({ '2026-12-22': 1, '2026-12-24': 1 }, T0)).toBe(1);
  });
  test('série à travers un changement de mois et d’année', () => {
    expect(streak({ '2026-12-31': 1, '2027-01-01': 1 }, new Date(2027, 0, 1, 12).getTime())).toBe(2);
  });
  test('beaucoup de sessions : détail borné, totaux et jours complets', () => {
    let s = emptyState();
    let now = T0;
    for (let i = 0; i < 1200; i += 1) {
      s = stop(finish(start(s, P25, 'nbA', now)), now + 26 * MIN);
      now += 30 * MIN;
    }
    expect(s.entries).toHaveLength(500);
    expect(s.totals.nbA).toBe(1200 * 25 * MIN);
    expect(Object.values(s.days).reduce((a, b) => a + b)).toBe(1200);
    expect(JSON.stringify(s).length).toBeLessThan(150000);
  });
});

describe('stockage abîmé et affichage', () => {
  test.each([null, undefined, 3, 'x', [], {}, { session: {} }, { session: { phase: 'focus', status: 'running' } }, { entries: 'x', config: { focus: 0 } }])(
    '%p donne un état utilisable',
    (raw) => {
      const s = sanitizeState(raw);
      expect(s.session).toBeNull();
      expect(s.entries).toEqual([]);
      expect(start(s, s.config, null, T0).session).not.toBeNull();
    }
  );
  test('horloge', () => {
    expect(formatClock(25 * MIN)).toBe('25:00');
    expect(formatClock(1)).toBe('00:01');
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(180 * MIN)).toBe('3:00:00');
    expect(formatDuration(0)).toBe('0 min');
    expect(formatDuration(65 * MIN)).toBe('1 h 05');
    expect(formatDuration(120 * MIN)).toBe('2 h');
  });
});
