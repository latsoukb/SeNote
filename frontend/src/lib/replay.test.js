import { REPLAY_OPTIONS, isSessionSampled, maskAttribute, maskUrl, readReplayConsent, subscribeReplayConsent, writeReplayConsent } from './replay';
import { allowOutgoing, setReplayAllowed } from './telemetry';

beforeEach(() => localStorage.clear());

describe('accord', () => {
  test('sans réponse, rien n’est accepté', () => {
    expect(readReplayConsent()).toBeNull();
    localStorage.setItem('senote-replay-consent-v1', 'peut-être');
    expect(readReplayConsent()).toBeNull();
  });
  test('accepter, refuser, changer d’avis', () => {
    const seen = jest.fn();
    const stop = subscribeReplayConsent(seen);
    writeReplayConsent(true);
    expect(readReplayConsent()).toBe('yes');
    writeReplayConsent(false);
    expect(readReplayConsent()).toBe('no');
    expect(seen).toHaveBeenCalledTimes(2);
    stop();
    writeReplayConsent(true);
    expect(seen).toHaveBeenCalledTimes(2);
  });
  test('école : aucune vidéo ne peut partir, même en forçant l’accord', () => {
    writeReplayConsent(true);
    setReplayAllowed(true);
    expect(allowOutgoing('$snapshot')).toBe(false);
  });
  test('seuls les événements prévus partent', () => {
    expect(allowOutgoing('app_opened')).toBe(true);
    expect(allowOutgoing('$pageview')).toBe(false);
    expect(allowOutgoing('toString')).toBe(false);
    localStorage.setItem('senote-settings-v1', JSON.stringify({ analytics: false }));
    expect(allowOutgoing('app_opened')).toBe(false);
  });
});

describe('une séance sur dix', () => {
  test('environ 10 %, et la même réponse pour la même séance', () => {
    let n = 0;
    for (let i = 0; i < 50000; i += 1) {
      const hex = () => Math.floor(Math.random() * 65536).toString(16).padStart(4, '0');
      const id = `0193${hex()}-${hex()}-7${hex().slice(1)}-a${hex().slice(1)}-${hex()}${hex()}${hex()}`;
      if (isSessionSampled(id)) n += 1;
      if (i < 100) expect(isSessionSampled(id)).toBe(isSessionSampled(id));
    }
    expect(n / 50000).toBeGreaterThan(0.09);
    expect(n / 50000).toBeLessThan(0.11);
  });
  test('sans identifiant : jamais', () => {
    expect(isSessionSampled('')).toBe(false);
    expect(isSessionSampled(undefined, 1)).toBe(false);
  });
});

describe('masquage', () => {
  test('textes et saisies', () => {
    expect(REPLAY_OPTIONS.maskTextFn('Mon journal 12')).toBe('*** ******* **');
    expect(REPLAY_OPTIONS.maskInputFn('mot secret')).toBe('*** ******');
    expect(REPLAY_OPTIONS.maskTextSelector).toBe('*');
    expect(REPLAY_OPTIONS.sampling.mousemove).toBe(false);
    expect(REPLAY_OPTIONS.captureCanvas.recordCanvas).toBe(false);
  });
  test('attributs : seule la mise en forme passe', () => {
    ['aria-label', 'title', 'alt', 'value', 'placeholder', 'href', 'src', 'data-title', 'id'].forEach((n) => expect(maskAttribute(n, 'Mon journal')).toBe(''));
    expect(maskAttribute('class', 'flex')).toBe('flex');
    expect(maskAttribute('style', 'width: 3px; background: url("data:image/png;base64,AAA(1)") red')).toBe('width: 3px; background: none red');
  });
  test('adresses sans identifiant de cahier', () => {
    expect(maskUrl('https://senote.dev/notebook/abc/page/2?x=1#y')).toBe('https://senote.dev/notebook');
    expect(maskUrl('https://localhost/#/notebook/abc')).toBe('https://localhost/notebook');
    expect(maskUrl('https://senote.dev/?code=secret')).toBe('https://senote.dev/');
    expect(maskUrl('n’importe quoi')).toBe('');
  });
  test('pages, encre et images bloquées, icônes gardées', () => {
    document.body.innerHTML = '<div data-page-viewport></div><svg class="ink"></svg><img><canvas></canvas><svg class="lucide"></svg><button></button>';
    expect([...document.body.children].map((e) => e.matches(REPLAY_OPTIONS.blockSelector))).toEqual([true, true, true, true, false, false]);
  });
});
