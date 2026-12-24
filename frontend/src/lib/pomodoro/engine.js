/**
 * Pomodoro : tout le calcul, sans horloge ni stockage (l'heure `now` est toujours passée).
 * Le temps restant vient d'une heure de fin, jamais d'un compteur : il reste juste après
 * l'arrière-plan, le verrouillage ou la fermeture de l'app.
 */
import { addDays, fromISODate, toISODate } from '../planning/events';

const MIN = 60000;
export const CYCLES_BEFORE_LONG = 4;
/**
 * Retard au-delà duquel une concentration ne démarre plus toute seule : l'élève n'était pas là,
 * on ne compte pas un travail qui n'a peut-être pas eu lieu. Les pauses, elles, s'enchaînent.
 */
export const AUTO_GRACE_MS = 90000;
/** En dessous, une concentration interrompue n'entre pas dans l'historique. */
export const MIN_LOGGED_MS = MIN;
const MAX_REMAINING_MS = 240 * MIN;
const MAX_ENTRIES = 500;
const FREE = '';

export const PRESETS = [
  { id: '25-5', label: '25 / 5', focus: 25, short: 5, long: 15 },
  { id: '50-10', label: '50 / 10', focus: 50, short: 10, long: 20 },
];
export const LIMITS = { focus: 180, short: 60, long: 60 };

/** Durée saisie (minutes entières) : le nombre, ou null si elle n'est pas utilisable. */
export const parseMinutes = (value, max) => {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= max ? n : null;
};

export const configError = (config) => {
  const names = { focus: 'Concentration', short: 'Pause', long: 'Pause longue' };
  const bad = Object.keys(LIMITS).find((k) => parseMinutes(config?.[k], LIMITS[k]) === null);
  return bad ? `${names[bad]} : entre 1 et ${LIMITS[bad]} minutes.` : null;
};

export const DEFAULT_SETTINGS = { sound: true, vibration: true, auto: true };

export const emptyState = () => ({
  settings: { ...DEFAULT_SETTINGS },
  config: { focus: 25, short: 5, long: 15 },
  session: null,
  entries: [],
  totals: {},
  days: {},
});

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Données relues du stockage : tout ce qui est abîmé est remplacé par sa valeur vide. */
export const sanitizeState = (raw) => {
  const base = emptyState();
  if (!isObject(raw)) return base;
  const s = raw.session;
  const validSession =
    isObject(s) &&
    ['focus', 'short', 'long'].includes(s.phase) &&
    ['running', 'paused', 'waiting'].includes(s.status) &&
    !configError(s.config) &&
    Number.isFinite(s.durationMs) &&
    Number.isFinite(s.status === 'running' ? s.endsAt : s.remainingMs);
  return {
    settings: { ...base.settings, ...(isObject(raw.settings) ? raw.settings : {}) },
    config: configError(raw.config) ? base.config : raw.config,
    session: validSession ? { ...s, parts: isObject(s.parts) ? s.parts : {} } : null,
    entries: Array.isArray(raw.entries) ? raw.entries.filter((e) => e?.id && Number.isFinite(e.ms)) : [],
    totals: isObject(raw.totals) ? raw.totals : {},
    days: isObject(raw.days) ? raw.days : {},
  };
};

export const remainingMs = (session, now) => {
  if (!session) return 0;
  return Math.max(0, session.status === 'running' ? session.endsAt - now : session.remainingMs);
};

const elapsedMs = (session, now) => Math.max(0, session.durationMs - remainingMs(session, now));

/** Impute au cahier affiché le temps de concentration pas encore attribué. */
const credit = (session, now) => {
  if (session.phase !== 'focus') return session;
  const elapsed = elapsedMs(session, now);
  const delta = elapsed - session.credited;
  if (delta <= 0) return session;
  const key = session.notebookId || FREE;
  return { ...session, credited: elapsed, parts: { ...session.parts, [key]: (session.parts[key] || 0) + delta } };
};

/** Inscrit la concentration (finie à `at`) dans l'historique. */
const log = (state, at, complete) => {
  const session = credit(state.session, at);
  const ms = elapsedMs(session, at);
  if (session.phase !== 'focus' || (!complete && ms < MIN_LOGGED_MS)) return state;
  const totals = { ...state.totals };
  Object.entries(session.parts).forEach(([key, part]) => {
    totals[key] = (totals[key] || 0) + part;
  });
  const day = toISODate(new Date(at));
  return {
    ...state,
    totals,
    days: complete ? { ...state.days, [day]: (state.days[day] || 0) + 1 } : state.days,
    entries: [
      ...state.entries,
      { id: `${session.id}-${at}`, endedAt: at, ms, complete, parts: session.parts },
    ].slice(-MAX_ENTRIES),
  };
};

/** La session passe à la phase `phase`, en marche ou en attente, à partir de `from`. */
const toPhase = (session, phase, running, from) => {
  const durationMs = session.config[phase] * MIN;
  return {
    ...session,
    phase,
    durationMs,
    status: running ? 'running' : 'waiting',
    endsAt: running ? from + durationMs : null,
    remainingMs: running ? null : durationMs,
    credited: 0,
    parts: {},
  };
};

/**
 * Rattrape tout ce qui s'est terminé avant `now`.
 * Rend le nouvel état et la liste des fins de phase rencontrées.
 */
export const advance = (input, now) => {
  let state = input;
  const events = [];
  while (state.session?.status === 'running' && now >= state.session.endsAt) {
    const { phase, endsAt } = state.session;
    let { cycle } = state.session;
    let next = 'focus';
    if (phase === 'focus') {
      state = log(state, endsAt, true);
      cycle += 1;
      next = cycle >= CYCLES_BEFORE_LONG ? 'long' : 'short';
      if (next === 'long') cycle = 0;
    }
    const onTime = now - endsAt <= AUTO_GRACE_MS;
    const started = state.settings.auto && (next !== 'focus' || onTime);
    state = { ...state, session: toPhase({ ...state.session, cycle }, next, started, endsAt) };
    events.push({ phase, next, at: endsAt, onTime, started });
  }
  return { state, events };
};

export const start = (state, config, notebookId, now) => {
  if (state.session || configError(config)) return state;
  const clean = {
    focus: Number(config.focus),
    short: Number(config.short),
    long: Number(config.long),
  };
  const seed = { id: `p${now.toString(36)}`, config: clean, cycle: 0, notebookId: notebookId || null };
  return { ...state, config: clean, session: toPhase(seed, 'focus', true, now) };
};

export const pause = (state, now) => {
  const s = state.session;
  if (s?.status !== 'running') return state;
  return { ...state, session: { ...s, status: 'paused', remainingMs: remainingMs(s, now), endsAt: null } };
};

/** Reprend une pause, ou démarre la phase en attente. */
export const resume = (state, now) => {
  const s = state.session;
  if (!s || s.status === 'running') return state;
  return { ...state, session: { ...s, status: 'running', endsAt: now + s.remainingMs, remainingMs: null } };
};

export const addMinute = (state, now) => {
  const s = state.session;
  if (!s || remainingMs(s, now) + MIN > MAX_REMAINING_MS) return state;
  const durationMs = s.durationMs + MIN;
  return {
    ...state,
    session:
      s.status === 'running'
        ? { ...s, durationMs, endsAt: s.endsAt + MIN }
        : { ...s, durationMs, remainingMs: s.remainingMs + MIN },
  };
};

/** Passe à la phase suivante, qui démarre aussitôt. Une concentration passée ne compte pas dans le cycle. */
export const skip = (state, now) => {
  if (!state.session) return state;
  const logged = log(state, now, false);
  const next = state.session.phase === 'focus' ? 'short' : 'focus';
  return { ...logged, session: toPhase(state.session, next, true, now) };
};

export const stop = (state, now) => {
  if (!state.session) return state;
  return { ...log(state, now, false), session: null };
};

/** Le cahier affiché change : le temps déjà passé reste au précédent. */
export const setNotebook = (state, notebookId, now) => {
  const s = state.session;
  if (!s || !notebookId || s.notebookId === notebookId) return state;
  return { ...state, session: { ...credit(s, now), notebookId } };
};

export const setSetting = (state, key, value) =>
  key in DEFAULT_SETTINGS ? { ...state, settings: { ...state.settings, [key]: Boolean(value) } } : state;

/* ── Historique ──────────────────────────────────────────────────────── */

/** Sessions terminées aujourd'hui (jour de leur fin), la plus récente d'abord. */
export const todayEntries = (state, now) => {
  const today = toISODate(new Date(now));
  return state.entries.filter((e) => toISODate(new Date(e.endedAt)) === today).reverse();
};

/** Jours d'affilée avec au moins une concentration terminée. La série d'hier tient encore aujourd'hui. */
export const streak = (days, now) => {
  let day = fromISODate(toISODate(new Date(now)));
  if (!days[toISODate(day)]) day = addDays(day, -1);
  let n = 0;
  while (days[toISODate(day)]) {
    n += 1;
    day = addDays(day, -1);
  }
  return n;
};

/** Temps total par cahier ; `id` vaut null pour les sessions libres. */
export const notebookTotals = (totals) =>
  Object.entries(totals)
    .map(([key, ms]) => ({ id: key || null, ms }))
    .sort((a, b) => b.ms - a.ms);

/* ── Affichage ───────────────────────────────────────────────────────── */

const pad = (n) => String(n).padStart(2, '0');

export const formatClock = (ms) => {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(total % 60)}` : `${pad(m)}:${pad(total % 60)}`;
};

export const formatDuration = (ms) => {
  const minutes = Math.round(ms / MIN);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${pad(minutes % 60)}` : ''}`;
};

export const PHASE_LABELS = { focus: 'Concentration', short: 'Pause', long: 'Pause longue' };
