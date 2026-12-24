import { EVENTS, analyticsEnabled, browserTag, sanitizeEvent, scrubSentryEvent, scrubText, track } from './telemetry';

describe('mesure d’usage', () => {
  test('seuls les quatre événements prévus passent', () => {
    expect(Object.keys(EVENTS).sort()).toEqual(['app_opened', 'notebook_created', 'premium_viewed', 'senia_used']);
    expect(sanitizeEvent('page_viewed', {})).toBeNull();
    expect(sanitizeEvent('__proto__', {})).toBeNull();
    expect(sanitizeEvent('constructor', {})).toBeNull();
  });
  test('les propriétés hors liste ou qui ressemblent à du texte libre sont retirées', () => {
    expect(sanitizeEvent('notebook_created', { cover: 'cover-blue', title: 'Mon journal intime' })).toEqual({ cover: 'cover-blue' });
    expect(sanitizeEvent('notebook_created', { cover: 'Mon journal intime' })).toEqual({});
    expect(sanitizeEvent('senia_used', { mode: 'voice', text: 'bonjour', email: 'a@b.fr' })).toEqual({ mode: 'voice' });
    expect(sanitizeEvent('premium_viewed', { plan: 'x' })).toEqual({});
    expect(sanitizeEvent('app_opened', { platform: 'android', version: '0.1.0', user: 'moi' })).toEqual({ platform: 'android', version: '0.1.0' });
  });
  test('désactivable dans les réglages', () => {
    expect(analyticsEnabled()).toBe(true);
    localStorage.setItem('senote-settings-v1', JSON.stringify({ analytics: false }));
    expect(analyticsEnabled()).toBe(false);
    localStorage.removeItem('senote-settings-v1');
  });
  test('en édition école (tests), track ne fait rien et ne plante pas', () => {
    expect(() => track('app_opened', { platform: 'web' })).not.toThrow();
  });
});

describe('Sentry : aucune donnée personnelle', () => {
  test('le texte est nettoyé', () => {
    expect(scrubText('échec pour awa@exemple.fr')).toBe('échec pour [e-mail]');
    expect(scrubText('GET https://x.supabase.co/rest/v1/notes?owner=eq.123&select=*')).toBe('GET https://x.supabase.co/rest/v1/notes');
    expect(scrubText('jeton eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.abcdefghij')).toBe('jeton [secret]');
    expect(scrubText('x'.repeat(1000)).length).toBeLessThanOrEqual(300);
  });
  test('utilisateur, requête, miettes et extras sont retirés', () => {
    const e = scrubSentryEvent({
      user: { email: 'a@b.fr', ip_address: '1.2.3.4', id: '9' },
      request: { url: 'https://app/cahier/abc?token=1', headers: { cookie: 'x' } },
      breadcrumbs: [{ message: 'clic' }],
      extra: { titre: 'secret' },
      server_name: 'mac-de-awa',
      tags: { foo: 'bar' },
      contexts: { device: { model: 'iPad' }, os: { name: 'iOS', version: '17' } },
      exception: { values: [{ type: 'Error', value: 'oups pour a@b.fr', stacktrace: { frames: [{ abs_path: 'https://app.example/static/js/main.js', vars: { a: 1 } }] } }] },
    });
    expect(e.user).toBeUndefined();
    expect(e.request).toBeUndefined();
    expect(e.breadcrumbs).toBeUndefined();
    expect(e.extra).toBeUndefined();
    expect(e.server_name).toBeUndefined();
    expect(e.tags).toEqual({ edition: 'public' });
    expect(e.contexts.device).toBeUndefined();
    expect(e.contexts.os).toEqual({ name: 'iOS' });
    expect(e.exception.values[0].value).toBe('oups pour [e-mail]');
    expect(e.exception.values[0].stacktrace.frames[0].abs_path).toBe('/static/js/main.js');
    expect(e.exception.values[0].stacktrace.frames[0].vars).toBeUndefined();
  });
});

describe('erreurs à nommer', () => {
  test('« Script error » porte les sites des scripts externes, sans chemin ni paramètre', () => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client?x=1';
    document.head.appendChild(script);
    const e = scrubSentryEvent({ exception: { values: [{ type: 'Error', value: 'Script error.' }] } });
    expect(e.tags.scripts_externes).toBe('accounts.google.com');
    script.remove();
    expect(scrubSentryEvent({ message: 'Script error.' }).tags.scripts_externes).toBe('aucun');
    expect(scrubSentryEvent({ message: 'autre' }).tags.scripts_externes).toBeUndefined();
  });
  test('navigateur et version majeure seulement', () => {
    expect(browserTag('Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 Chrome/88.0.4324.93 Safari/537.36')).toBe('Chrome 88');
    expect(browserTag('Mozilla/5.0 (iPad) AppleWebKit/605.1.15 Version/15.1 Mobile/15E148 Safari/604.1')).toBe('Safari 15');
    expect(browserTag('inconnu')).toBeNull();
  });
});
