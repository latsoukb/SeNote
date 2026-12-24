import React, { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import BottomSheet from '../ui/bottom-sheet';
import ActionButton from '../ui/action-button';
import IconButton from '../ui/icon-button';
import ToggleSwitch from '../ui/toggle-switch';
import PomodoroControls, { CycleDots } from './PomodoroControls';
import { useNotes } from '../../context/NotesContext';
import { useOpenNotebooks } from '../../context/OpenNotebooksContext';
import {
  LIMITS,
  PHASE_LABELS,
  PRESETS,
  configError,
  formatClock,
  formatDuration,
  notebookTotals,
  parseMinutes,
  remainingMs,
  setSetting,
  start,
  streak,
  todayEntries,
} from '../../lib/pomodoro/engine';
import { dispatch, getState, lastViewedNotebook, useNow, usePomodoro } from '../../lib/pomodoro/store';
import { askPermissionOnce, primeSound, syncAlerts } from '../../lib/pomodoro/alerts';
import { notificationPermission } from '../../lib/planning/notifications';

const Group = ({ title, children }) => (
  <section className="mt-6">
    <h3 className="mb-2 px-4 type-footnote font-semibold text-ui-label-2">{title}</h3>
    <div className="overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">{children}</div>
  </section>
);

const Line = ({ className, ...props }) => (
  <div className={cn('flex min-h-12 items-center gap-3 border-b border-ui-separator/60 px-4 py-2 last:border-b-0', className)} {...props} />
);

/** Nom d'un cahier rattaché à une session, même s'il n'existe plus. */
const useNotebookName = () => {
  const { notebooks, trash } = useNotes();
  return (id) => {
    if (!id) return 'Session libre';
    const live = notebooks.find((n) => n.id === id);
    if (live) return live.title;
    const trashed = trash?.notebooks?.find((n) => n.id === id);
    return trashed ? `${trashed.title} (corbeille)` : 'Cahier supprimé';
  };
};

const DurationField = ({ label, value, max, onChange }) => {
  const n = parseMinutes(value, max);
  const step = (delta) => onChange(String(Math.min(max, Math.max(1, (n ?? (delta > 0 ? 0 : 2)) + delta))));
  return (
    <Line>
      <span className="min-w-0 flex-1 type-body">{label}</span>
      <IconButton icon={Minus} size="menu" label={`${label} : une minute de moins`} onClick={() => step(-1)} />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="numeric"
        aria-label={`${label}, en minutes`}
        aria-invalid={n === null}
        className={cn(
          'h-11 w-16 rounded-xl bg-ui-fill/15 text-center type-body tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
          n === null && 'ring-2 ring-ui-destructive focus-visible:ring-ui-destructive'
        )}
      />
      <IconButton icon={Plus} size="menu" label={`${label} : une minute de plus`} onClick={() => step(1)} />
    </Line>
  );
};

const Setup = ({ config }) => {
  const { openIds } = useOpenNotebooks();
  const name = useNotebookName();
  const matching = PRESETS.find((p) => p.focus === config.focus && p.short === config.short && p.long === config.long);
  const [choice, setChoice] = useState(matching?.id || 'custom');
  const [custom, setCustom] = useState(() => ({
    focus: String(config.focus),
    short: String(config.short),
    long: String(config.long),
  }));
  const picked = PRESETS.find((p) => p.id === choice) || custom;
  const error = choice === 'custom' ? configError(custom) : null;
  const last = lastViewedNotebook();
  const notebookId = openIds.includes(last) ? last : null;

  const begin = () => {
    primeSound();
    dispatch((state, now) => start(state, picked, notebookId, now));
    // La demande de permission ne retarde pas le départ du minuteur.
    askPermissionOnce().then(() => syncAlerts(getState()));
  };

  return (
    <>
      <div role="radiogroup" aria-label="Durées" className="flex gap-1 rounded-full bg-ui-fill/15 p-1">
        {[...PRESETS, { id: 'custom', label: 'Personnalisé' }].map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={choice === p.id}
            onClick={() => setChoice(p.id)}
            className={cn(
              'h-11 flex-1 select-none rounded-full type-callout font-semibold tabular-nums outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-brand-500',
              choice === p.id ? 'bg-ui-elevated shadow-[0_1px_4px_rgb(0_0_0/0.14)]' : 'text-ui-label-2 active:bg-ui-fill/15'
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      {choice === 'custom' ? (
        <div className="mt-3 overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
          <DurationField label="Concentration" max={LIMITS.focus} value={custom.focus} onChange={(v) => setCustom({ ...custom, focus: v })} />
          <DurationField label="Pause" max={LIMITS.short} value={custom.short} onChange={(v) => setCustom({ ...custom, short: v })} />
          <DurationField label="Pause longue" max={LIMITS.long} value={custom.long} onChange={(v) => setCustom({ ...custom, long: v })} />
        </div>
      ) : null}
      <p className={cn('mt-2 min-h-5 px-4 type-footnote', error ? 'text-ui-destructive' : 'text-ui-label-2')} role="status">
        {error || `Pause longue de ${picked.long} min après 4 concentrations. ${notebookId ? `Cahier : ${name(notebookId)}.` : 'Session libre.'}`}
      </p>
      <ActionButton variant="primary" className="mt-3 w-full" disabled={Boolean(error)} onClick={begin}>
        Démarrer
      </ActionButton>
    </>
  );
};

const Running = ({ session, now }) => {
  const name = useNotebookName();
  return (
    <div className="flex flex-col items-center">
      <p className="type-callout font-semibold text-ui-label-2">
        {PHASE_LABELS[session.phase]}
        {session.status === 'paused' ? ' · en pause' : ''}
      </p>
      <p role="timer" className="text-[4.5rem] font-semibold leading-[1.1] tracking-[-0.025em] tabular-nums">
        {formatClock(remainingMs(session, now))}
      </p>
      <CycleDots session={session} className="mt-1" />
      <p className="mb-4 mt-2 max-w-full truncate type-footnote text-ui-label-2">{name(session.notebookId)}</p>
      <div className="w-full">
        <PomodoroControls session={session} />
      </div>
    </div>
  );
};

const Stat = ({ value, label }) => (
  <div className="flex flex-1 flex-col items-center px-2 py-3">
    <span className="type-title tabular-nums">{value}</span>
    <span className="type-footnote text-ui-label-2">{label}</span>
  </div>
);

const History = ({ state, now }) => {
  const name = useNotebookName();
  const today = todayEntries(state, now);
  const totals = notebookTotals(state.totals);
  const days = streak(state.days, now);
  const done = today.filter((e) => e.complete).length;

  return (
    <>
      <Group title="Aujourd’hui">
        <div className="flex divide-x divide-ui-separator/60 border-b border-ui-separator/60">
          <Stat value={done} label={done > 1 ? 'sessions' : 'session'} />
          <Stat value={formatDuration(today.reduce((sum, e) => sum + e.ms, 0))} label="de concentration" />
          <Stat value={days} label={days > 1 ? 'jours d’affilée' : 'jour d’affilée'} />
        </div>
        {today.length ? (
          today.map((e) => (
            <Line key={e.id}>
              <span className="w-12 shrink-0 type-footnote tabular-nums text-ui-label-2">
                {new Date(e.endedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
              </span>
              <span className="min-w-0 flex-1 truncate type-callout">
                {Object.keys(e.parts).map((id) => name(id)).join(', ')}
              </span>
              <span className="shrink-0 type-footnote tabular-nums text-ui-label-2">
                {e.complete ? '' : 'interrompue · '}
                {formatDuration(e.ms)}
              </span>
            </Line>
          ))
        ) : (
          <Line className="justify-center type-footnote text-ui-label-2">Aucune session aujourd’hui.</Line>
        )}
      </Group>
      {totals.length ? (
        <Group title="Temps total par cahier">
          {totals.map((t) => (
            <Line key={t.id || 'libre'}>
              <span className="min-w-0 flex-1 truncate type-callout">{name(t.id)}</span>
              <span className="shrink-0 type-footnote tabular-nums text-ui-label-2">{formatDuration(t.ms)}</span>
            </Line>
          ))}
        </Group>
      ) : null}
    </>
  );
};

const TOGGLES = [
  { key: 'sound', label: 'Son' },
  { key: 'vibration', label: 'Vibration' },
  { key: 'auto', label: 'Enchaînement automatique' },
];

const Body = () => {
  const state = usePomodoro();
  const now = useNow(state.session?.status === 'running');
  const [denied, setDenied] = useState(false);
  const running = Boolean(state.session);

  useEffect(() => {
    notificationPermission().then((p) => setDenied(p === 'denied'));
  }, [running]);

  return (
    <>
      {state.session ? <Running session={state.session} now={now} /> : <Setup config={state.config} />}
      <History state={state} now={now} />
      <Group title="Réglages">
        {TOGGLES.map((t) => (
          <Line key={t.key}>
            <label htmlFor={`pomodoro-${t.key}`} className="min-w-0 flex-1 type-body">
              {t.label}
            </label>
            <ToggleSwitch
              id={`pomodoro-${t.key}`}
              checked={state.settings[t.key]}
              onCheckedChange={(v) => dispatch((s) => setSetting(s, t.key, v))}
            />
          </Line>
        ))}
      </Group>
      {denied ? (
        <p className="mt-2 px-4 type-footnote text-ui-label-2">
          Notifications désactivées : SeNote te prévient seulement quand l’app est à l’écran.
        </p>
      ) : null}
    </>
  );
};

/** Lancer, suivre, relire et régler le Pomodoro. */
const PomodoroSheet = ({ open, onOpenChange }) => (
  <BottomSheet open={open} onOpenChange={onOpenChange} title="Pomodoro" bodyClassName="pb-8">
    <Body />
  </BottomSheet>
);

export default PomodoroSheet;
