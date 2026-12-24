import { dispatch, getState, onPhaseEnd, reload, tick } from './store';
import { pause, setNotebook, start } from './engine';
import { setActiveAccount } from '../accountScope';

const P = { focus: 25, short: 5, long: 15 };
const MIN = 60000;

beforeEach(() => {
  localStorage.clear();
  setActiveAccount(null);
  reload();
});

test('la session survit à la fermeture de l’app', () => {
  dispatch((s, now) => start(s, P, 'nbA', now), 1000);
  reload();
  expect(getState().session).toMatchObject({ endsAt: 1000 + 25 * MIN, notebookId: 'nbA' });
});

test('les fins de phase sont signalées une seule fois', () => {
  const seen = jest.fn();
  const off = onPhaseEnd(seen);
  dispatch((s, now) => start(s, P, null, now), 0);
  tick(25 * MIN);
  tick(25 * MIN + 500);
  expect(seen).toHaveBeenCalledTimes(1);
  off();
});

test('une commande arrivée après la fin ne touche pas la phase suivante', () => {
  dispatch((s, now) => start(s, P, null, now), 0);
  dispatch(pause, 25 * MIN + 10);
  expect(getState().session).toMatchObject({ phase: 'short', status: 'running' });
});

test('le cahier est rattaché même si une phase vient de finir', () => {
  dispatch((s, now) => start(s, P, null, now), 0);
  dispatch((s, now) => setNotebook(s, 'nbB', now), 26 * MIN);
  expect(getState().session.notebookId).toBe('nbB');
});

test('stockage illisible ou plein : l’app continue', () => {
  localStorage.setItem('senote-pomodoro-v1', '{pas du json');
  reload();
  expect(getState().session).toBeNull();
  const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });
  dispatch((s, now) => start(s, P, null, now), 0);
  expect(getState().session).not.toBeNull();
  spy.mockRestore();
});

test('chaque compte a son Pomodoro (édition publique)', () => {
  const previous = process.env.REACT_APP_EDITION;
  jest.isolateModules(() => {
    process.env.REACT_APP_EDITION = 'public';
    const scope = require('../accountScope');
    const store = require('./store');
    scope.setActiveAccount('alice');
    store.dispatch((s, now) => start(s, P, null, now), 0);
    scope.setActiveAccount('bob');
    expect(store.getState().session).toBeNull();
    scope.setActiveAccount('alice');
    expect(store.getState().session).not.toBeNull();
  });
  process.env.REACT_APP_EDITION = previous;
});
