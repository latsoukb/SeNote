import { MIN_GAP_MS, SETTLE_MS, WINDOW_MS, decideOpenAd, routeKind } from './policy';

const NOW = 10 * 60 * 60 * 1000;
const base = {
  publicEdition: true, native: true, signedIn: true, profileKnown: true, premium: false,
  firstLaunch: false, prevActiveAt: NOW - MIN_GAP_MS - 1, openAt: NOW - SETTLE_MS - 1, now: NOW,
  shown: false, route: 'library', dialogOpen: false,
};
const act = (over) => decideOpenAd({ ...base, ...over });

describe('règles des publicités', () => {
  test('compte gratuit, ouverture après plus de 30 min, Bibliothèque affichée : une pub', () => {
    expect(act({})).toEqual({ action: 'show', reason: 'ok' });
  });

  test('Premium : jamais, même sans attendre', () => {
    expect(act({ premium: true })).toMatchObject({ action: 'skip', reason: 'premium' });
    expect(act({ premium: true, openAt: NOW })).toMatchObject({ action: 'skip', reason: 'premium' });
  });

  test('statut inconnu : on attend, on ne montre jamais (un Premium ne doit pas voir une pub)', () => {
    expect(act({ profileKnown: false })).toMatchObject({ action: 'wait' });
    expect(act({ profileKnown: false, premium: false, now: NOW + WINDOW_MS + 1 })).toMatchObject({ action: 'skip', reason: 'timeout' });
  });

  test('édition école, web ou déconnecté : jamais', () => {
    expect(act({ publicEdition: false })).toMatchObject({ action: 'skip', reason: 'not_eligible' });
    expect(act({ native: false })).toMatchObject({ action: 'skip', reason: 'not_eligible' });
    expect(act({ signedIn: false })).toMatchObject({ action: 'skip', reason: 'not_eligible' });
  });

  test('ouverte il y a moins de 30 minutes : pas de pub', () => {
    expect(act({ prevActiveAt: NOW - MIN_GAP_MS + 1000 })).toMatchObject({ action: 'skip', reason: 'recent' });
    expect(act({ prevActiveAt: NOW - 60_000 })).toMatchObject({ action: 'skip', reason: 'recent' });
  });

  test('une seule par ouverture', () => {
    expect(act({ shown: true })).toMatchObject({ action: 'skip', reason: 'already_shown' });
  });

  test('première utilisation : jamais', () => {
    expect(act({ firstLaunch: true, prevActiveAt: 0 })).toMatchObject({ action: 'skip', reason: 'first_launch' });
  });

  test('pas pendant l’écriture, ni dans SeNia, ni ailleurs que la Bibliothèque', () => {
    for (const route of ['editor', 'senia', 'other']) expect(act({ route })).toMatchObject({ action: 'skip', reason: 'busy' });
  });

  test('on laisse la Bibliothèque s’installer et on attend qu’une boîte de dialogue se ferme', () => {
    expect(act({ openAt: NOW - 200 })).toMatchObject({ action: 'wait', reason: 'settling' });
    expect(act({ dialogOpen: true })).toMatchObject({ action: 'wait', reason: 'dialog' });
  });

  test('fenêtre dépassée : on renonce plutôt que d’interrompre plus tard', () => {
    expect(act({ openAt: NOW - WINDOW_MS - 1 })).toMatchObject({ action: 'skip', reason: 'timeout' });
  });

  test('écran déduit de l’adresse', () => {
    expect(routeKind('/', '')).toBe('library');
    expect(routeKind('/', '?view=senia')).toBe('senia');
    expect(routeKind('/notebook/abc', '')).toBe('editor');
    expect(routeKind('/notebook/abc/page/p1', '')).toBe('editor');
    expect(routeKind('/premium', '')).toBe('other');
    expect(routeKind('/', '?view=friends')).toBe('other');
  });
});
