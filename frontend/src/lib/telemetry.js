/**
 * Mesure d'usage et rapports d'erreurs, édition publique seulement.
 *
 * - Édition école : rien n'est chargé ni envoyé, jamais. Le test porte sur la constante de compilation
 *   (`REACT_APP_EDITION`) : les bibliothèques ne sont même pas référencées par ce build.
 * - PostHog : quatre événements, sans contenu (voir EVENTS). Désactivable dans les réglages.
 * - Sentry : plantages et erreurs, nettoyés de toute donnée personnelle (voir scrubSentryEvent).
 *
 * Les clés ci-dessous sont des clés publiques par conception (elles ne servent qu'à envoyer).
 */
const PUBLIC = process.env.REACT_APP_EDITION === 'public';

const POSTHOG_KEY = process.env.REACT_APP_POSTHOG_KEY || 'phc_BqJGaLyWfcD232TjavSgSE7iSE9vFnTyLV626FJEQSFy';
const POSTHOG_HOST = process.env.REACT_APP_POSTHOG_HOST || 'https://eu.i.posthog.com';
const SENTRY_DSN =
  process.env.REACT_APP_SENTRY_DSN ||
  'https://c3edd7fae09491802b1b1bb499396504@o4512631251599360.ingest.de.sentry.io/4512631254089808';

const SETTINGS_KEY = 'senote-settings-v1';

/** Liste blanche : seuls ces événements et ces propriétés peuvent partir. Rien d'autre, jamais. */
export const EVENTS = {
  app_opened: ['platform', 'version'],
  notebook_created: ['cover'],
  premium_viewed: [],
  senia_used: ['mode'],
};
const VALUE = /^[a-z0-9][a-z0-9._-]{0,31}$/i;

/** Renvoie les propriétés autorisées de l'événement, ou null si l'événement n'est pas prévu. */
export const sanitizeEvent = (name, props = {}) => {
  const allowed = Object.prototype.hasOwnProperty.call(EVENTS, name) ? EVENTS[name] : null;
  if (!allowed) return null;
  const clean = {};
  allowed.forEach((key) => {
    const v = props?.[key];
    if (typeof v === 'string' && VALUE.test(v)) clean[key] = v;
  });
  return clean;
};

/** Statistiques anonymes : activées sauf choix contraire dans les réglages. */
export const analyticsEnabled = () => {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}').analytics !== false;
  } catch {
    return true;
  }
};

/* ── Sentry ── */
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const TOKEN = /\b(eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}|sb_[a-z]+_[\w-]{10,}|gsk_[\w-]{10,}|ya29\.[\w-]+|[A-Za-z0-9_-]{32,})\b/g;
const URLQ = /(https?:\/\/[^\s?#"')]+)[?#][^\s"')]*/g;

export const scrubText = (text) =>
  String(text ?? '')
    .replace(EMAIL, '[e-mail]')
    .replace(URLQ, '$1')
    .replace(TOKEN, '[secret]')
    .slice(0, 300);

/** Navigateur et version majeure (« Chrome 88 ») : sans lui, une erreur de compatibilité est illisible. */
export const browserTag = (ua) => {
  const m = /(SamsungBrowser|Edg|OPR|Firefox|Chrome)\/(\d+)/.exec(ua) || /(Version)\/(\d+).*Safari/.exec(ua);
  return m ? `${m[1] === 'Version' ? 'Safari' : m[1]} ${m[2]}` : null;
};

/**
 * « Script error. » : le navigateur masque le détail d'une erreur venue d'un script d'un autre site.
 * On joint les sites des scripts externes présents dans la page (adresses d'origine seulement) ;
 * « aucun » désigne une extension ou un navigateur intégré qui injecte son propre code.
 */
export const externalScripts = (doc) => {
  const origins = [...(doc?.scripts || [])]
    .filter((s) => s.src)
    .map((s) => new URL(s.src, doc.baseURI))
    .filter((u) => u.origin !== new URL(doc.baseURI).origin)
    .map((u) => (u.origin === 'null' ? u.protocol : u.host));
  return [...new Set(origins)].join(' ').slice(0, 200) || 'aucun';
};

/** Retire tout ce qui pourrait identifier la personne ou révéler du contenu, avant l'envoi à Sentry. */
export const scrubSentryEvent = (event) => {
  if (!event) return null;
  delete event.user;
  delete event.request;
  delete event.server_name;
  delete event.breadcrumbs;
  delete event.extra;
  event.tags = { edition: 'public' };
  const browser = typeof navigator !== 'undefined' && browserTag(navigator.userAgent);
  if (browser) event.tags.navigateur = browser;
  const masked = [event.message, ...(event.exception?.values || []).map((v) => v.value)].some((t) => /^script error\.?$/i.test(t || ''));
  if (masked && typeof document !== 'undefined') event.tags.scripts_externes = externalScripts(document);
  if (event.contexts) {
    event.contexts = { os: event.contexts.os && { name: event.contexts.os.name }, runtime: event.contexts.runtime };
  }
  (event.exception?.values || []).forEach((v) => {
    v.value = scrubText(v.value);
    (v.stacktrace?.frames || []).forEach((f) => {
      delete f.vars;
      if (f.abs_path) f.abs_path = f.abs_path.replace(/^https?:\/\/[^/]+/, '');
    });
  });
  if (event.message) event.message = scrubText(event.message);
  return event;
};

/* ── PostHog ── */
let posthogPromise = null;
const loadPosthog = () => {
  if (process.env.REACT_APP_EDITION !== 'public') return Promise.resolve(null);
  if (!posthogPromise) {
    posthogPromise = import('posthog-js')
      .then(({ default: posthog }) => {
        posthog.init(POSTHOG_KEY, {
          api_host: POSTHOG_HOST,
          autocapture: false,
          capture_pageview: false,
          capture_pageleave: false,
          capture_dead_clicks: false,
          disable_session_recording: true,
          disable_surveys: true,
          disable_external_dependency_loading: true,
          advanced_disable_flags: true,
          person_profiles: 'identified_only', // jamais de profil nominatif : identifiant anonyme de l'appareil
          persistence: 'localStorage',
          ip: false,
          save_referrer: false,
          before_send: (evt) => {
            if (!evt) return null;
            const p = evt.properties || {};
            // Aucune adresse de page, aucun site d'origine : ni les propriétés courantes, ni celles de début de session.
            Object.keys(p).forEach((k) => {
              if (/^\$(current_url|host|pathname|referrer|referring_domain|ip)$/.test(k) || k.startsWith('$initial_') || k.startsWith('$session_entry_')) delete p[k];
            });
            return evt;
          },
        });
        return posthog;
      })
      .catch(() => null);
  }
  return posthogPromise;
};

/** Enregistre un événement d'usage prévu. Sans effet en école, ou si les statistiques sont désactivées. */
export const track = (name, props) => {
  if (!PUBLIC || !analyticsEnabled()) return;
  const clean = sanitizeEvent(name, props);
  if (!clean) return;
  loadPosthog().then((p) => {
    if (p && analyticsEnabled()) p.capture(name, clean);
  });
};

let started = false;
export const initTelemetry = ({ platform = 'web', version = '' } = {}) => {
  if (!PUBLIC || started) return;
  started = true;
  if (process.env.REACT_APP_EDITION !== 'public') return;
  import('@sentry/browser')
    .then((Sentry) => {
      Sentry.init({
        dsn: SENTRY_DSN,
        environment: 'public',
        release: version ? `senote@${version}` : undefined,
        sendDefaultPii: false,
        tracesSampleRate: 0,
        attachStacktrace: true,
        maxBreadcrumbs: 0,
        defaultIntegrations: false,
        integrations: [Sentry.globalHandlersIntegration(), Sentry.dedupeIntegration(), Sentry.linkedErrorsIntegration()],
        beforeSend: scrubSentryEvent,
        // Morceau d'une ancienne version, remplacé par une page HTML : repris par freshVersion.js. S'il échoue vraiment, ChunkLoadError reste signalé.
        ignoreErrors: [/ResizeObserver loop/, /^(SyntaxError: )?(Unexpected token '<'|expected expression, got '<')/],
      });
    })
    .catch(() => {});
  track('app_opened', { platform, version: String(version).replace(/[^a-z0-9._-]/gi, '') });
};
