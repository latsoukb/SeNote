import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import ActionButton from '../ui/action-button';
import IconButton from '../ui/icon-button';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { notifyUndo } from '../../lib/notify';
import {
  addDays,
  agendaTopMinute,
  fromISODate,
  hhmm,
  kindOf,
  layoutDay,
  loadEvents,
  minutesOf,
  saveEvents,
  toISODate,
  usePlanning,
  weekDays,
  weekStart,
} from '../../lib/planning/events';
import { notificationPermission, syncReminders } from '../../lib/planning/notifications';
import { currentMissed, markPlanningSeen } from '../../lib/planning/missed';
import { enablePush, PUSH_CHANGE, pushState, undecided } from '../../lib/push/push';
import EventSheet from './EventSheet';
import { useNavigate } from 'react-router-dom';
import { useDevoirs } from '../../lib/devoirs/store';
import { planningEvents } from '../../lib/devoirs/status';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { schoolClosures, schoolEvents, useTimetable } from '../../lib/school/timetable';

const HOUR_PX = 52;
const MIN_GRID_PX = 260;
const minuteOfDay = (d) => d.getHours() * 60 + d.getMinutes();
const dayName = (d, width = 'short') => d.toLocaleDateString('fr-FR', { weekday: width });
const dayMonth = (d) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

const closureText = ({ from, to, label }) => {
  const days = from === to ? dayMonth(fromISODate(from)) : `du ${dayMonth(fromISODate(from))} au ${dayMonth(fromISODate(to))}`;
  return label ? `${label} (${days})` : days;
};

const blank = (iso, startMin) => ({
  title: '',
  kind: 'cours',
  date: iso,
  start: hhmm(startMin),
  end: hhmm(Math.min(23 * 60 + 59, startMin + 60)),
  weekly: true,
  place: '',
  reminder: 10,
});

const ReminderNotice = ({ events }) => {
  const [state, setState] = useState(pushState);
  const wanted = events.some((e) => e.reminder !== null);
  // Lus à l'arrivée, puis considérés comme vus.
  const [missed] = useState(() => currentMissed(events));
  useEffect(() => {
    markPlanningSeen();
    return () => markPlanningSeen();
  }, []);
  useEffect(() => {
    const update = () => setState(pushState());
    update();
    window.addEventListener(PUSH_CHANGE, update);
    return () => window.removeEventListener(PUSH_CHANGE, update);
  }, [events]);
  const text = {
    off: 'Active les notifications pour recevoir tes rappels, même quand SeNote est fermé.',
    denied: 'Notifications refusées : autorise-les dans les réglages du navigateur pour ce site. En attendant, une pastille signale les rappels à ton retour.',
    install: 'Sur iPhone et iPad : Partager, puis « Sur l’écran d’accueil ». Ouvre SeNote depuis cette icône pour recevoir tes rappels.',
    unsupported: 'Cet appareil ne permet pas les notifications : une pastille signale les rappels à ton retour.',
  }[state];
  return (
    <>
      {missed.length ? (
        <div className="mb-3 rounded-2xl bg-ui-destructive/10 px-4 py-3 type-footnote" role="alert">
          <p className="font-semibold">Rappels passés depuis ta dernière visite</p>
          <p className="text-ui-label-2">{missed.map((e) => `${e.title} · ${e.start}`).join(', ')}</p>
        </div>
      ) : null}
      {wanted && text ? (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl bg-ui-fill/10 px-4 py-3" role="status">
          <p className="min-w-0 flex-1 basis-48 type-footnote text-ui-label-2">{text}</p>
          {state === 'off' ? (
            <ActionButton variant="primary" onClick={() => enablePush().then(setState).catch(() => toast.error('Notifications non activées. Réessaie.'))}>
              Activer
            </ActionButton>
          ) : null}
        </div>
      ) : null}
    </>
  );
};

/** Emploi du temps façon agenda : semaine (ou jour sur petit écran), grille horaire. */
const PlanningView = () => {
  const events = usePlanning();
  // Les dates limites des devoirs apparaissent dans l'agenda sans y être enregistrées : le serveur en est la source.
  const { data: devoirs } = useDevoirs();
  const deadlines = planningEvents(devoirs?.learning);
  const navigate = useNavigate();
  const wide = useMediaQuery('(min-width: 700px)');
  const [mode, setMode] = useState(null); // null : selon la largeur
  const view = mode || (wide ? 'week' : 'day');
  const todayIso = toISODate(new Date());
  const [day, setDay] = useState(() => new Date());
  const [editing, setEditing] = useState(null);

  const monday = weekStart(day);
  const timetable = useTimetable(useAuth().user?.id);
  const closures = schoolClosures(timetable, monday);
  const week = weekDays([...events, ...deadlines, ...schoolEvents(timetable, monday)], monday);
  const shown = view === 'week' ? week : week.filter((d) => d.iso === toISODate(day));
  const [nowMin, setNowMin] = useState(() => minuteOfDay(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setNowMin(minuteOfDay(new Date())), 30000);
    return () => clearInterval(timer);
  }, []);
  const showsToday = shown.some((d) => d.iso === todayIso);
  // La grille couvre 7 h – 20 h, et plus si un événement ou l'heure actuelle dépasse.
  const all = week.flatMap((d) => d.events);
  const nowHour = showsToday ? [Math.floor(nowMin / 60)] : [];
  const first = Math.min(7, ...nowHour, ...all.map((e) => Math.floor(minutesOf(e.start) / 60)));
  const last = Math.max(20, ...nowHour.map((h) => h + 1), ...all.map((e) => Math.ceil(minutesOf(e.end) / 60)));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);

  // La grille défile dans son propre cadre, qui finit au bas de l'écran : à l'ouverture
  // (et sur « Aujourd'hui ») elle est déjà sur l'heure actuelle.
  const gridRef = useRef(null);
  const [gridHeight, setGridHeight] = useState(null);
  const [jump, setJump] = useState(0);
  const jumped = useRef(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = gridRef.current;
      if (el) setGridHeight(Math.max(MIN_GRID_PX, Math.floor(window.innerHeight - el.getBoundingClientRect().top - 12)));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [view, events]);
  useLayoutEffect(() => {
    const el = gridRef.current;
    const key = `${view}-${jump}`;
    if (!el || !gridHeight || !showsToday || jumped.current === key) return;
    jumped.current = key;
    const today = week.find((d) => d.iso === todayIso)?.events || [];
    el.scrollTop = ((agendaTopMinute(today, nowMin, (el.clientHeight / HOUR_PX) * 60) - first * 60) / 60) * HOUR_PX;
  });
  const goToday = () => {
    setDay(new Date());
    setNowMin(minuteOfDay(new Date()));
    setJump((j) => j + 1);
  };

  const save = (form) => {
    const current = loadEvents();
    const event = { ...form, id: form.id || `ev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}` };
    const next = form.id ? current.map((e) => (e.id === form.id ? event : e)) : [...current, event];
    if (!saveEvents(next)) {
      toast.error('Plus de place sur l’appareil : rien n’a été enregistré.');
      return;
    }
    setEditing(null);
    if (event.reminder === null) return;
    // Dans le geste de l'utilisateur : c'est le seul moment où le navigateur accepte de demander.
    const asked = pushState() === 'off' && undecided() ? enablePush() : notificationPermission(true);
    asked.catch(() => {}).then(() => syncReminders(loadEvents()));
  };
  const remove = (form) => {
    const current = loadEvents();
    saveEvents(current.filter((e) => e.id !== form.id));
    setEditing(null);
    notifyUndo('Supprimé de l’emploi du temps', {
      description: form.title,
      onUndo: () => saveEvents([...loadEvents().filter((e) => e.id !== form.id), current.find((e) => e.id === form.id)]),
    });
  };

  const addAt = (iso) => (e) => {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const startMin = Math.min(23 * 60, (first + Math.floor(y / HOUR_PX)) * 60);
    setEditing(blank(iso, startMin));
  };

  const step = view === 'week' ? 7 : 1;
  const label = view === 'week' ? `${dayMonth(monday)} – ${dayMonth(addDays(monday, 6))} ${addDays(monday, 6).getFullYear()}` : `${dayName(day, 'long')} ${dayMonth(day)}`;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <IconButton icon={ChevronLeft} label={view === 'week' ? 'Semaine précédente' : 'Jour précédent'} onClick={() => setDay(addDays(day, -step))} />
        <ActionButton onClick={goToday}>Aujourd’hui</ActionButton>
        <IconButton icon={ChevronRight} label={view === 'week' ? 'Semaine suivante' : 'Jour suivant'} onClick={() => setDay(addDays(day, step))} />
        <p className="type-headline first-letter:uppercase" aria-live="polite">
          {label}
        </p>
        <div className="ml-auto flex items-center gap-2">
          <div role="radiogroup" aria-label="Affichage" className="grid grid-cols-2 gap-1 rounded-2xl bg-ui-fill/15 p-1">
            {[
              ['day', 'Jour'],
              ['week', 'Semaine'],
            ].map(([id, name]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={view === id}
                onClick={() => setMode(id)}
                className={cn(
                  'min-h-9 rounded-xl px-3 type-footnote font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                  view === id ? 'bg-ui-surface text-ui-label shadow-sm' : 'text-ui-label-2'
                )}
              >
                {name}
              </button>
            ))}
          </div>
          <ActionButton variant="primary" onClick={() => setEditing(blank(view === 'day' ? toISODate(day) : todayIso, 8 * 60))}>
            <Plus size={18} aria-hidden="true" className="mr-1 inline" />
            Ajouter
          </ActionButton>
        </div>
      </div>

      <ReminderNotice events={events} />

      {timetable?.groups?.length ? (
        <p className="mb-3 type-footnote text-ui-label-2">
          {timetable.groups.map((g) => `${g.name}, ${g.school}`).join(' · ')} : horaire de l’école, modifiable par l’école seulement.
          {closures.length ? <strong className="font-semibold text-ui-label"> Pas de cours : {closures.map(closureText).join(', ')}.</strong> : null}
        </p>
      ) : null}

      {view === 'day' ? (
        <div className="mb-3 grid grid-cols-7 gap-1">
          {week.map((d) => (
            <button
              key={d.iso}
              type="button"
              aria-pressed={d.iso === toISODate(day)}
              onClick={() => setDay(d.date)}
              className={cn(
                'flex min-h-12 flex-col items-center justify-center rounded-xl type-caption outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                d.iso === toISODate(day) ? 'bg-ui-label text-ui-canvas' : 'bg-ui-fill/10 text-ui-label'
              )}
            >
              <span className="capitalize">{dayName(d.date).replace('.', '')}</span>
              <span className="type-footnote font-semibold">{d.date.getDate()}</span>
              <span className={cn('h-1 w-1 rounded-full', d.events.length ? 'bg-brand-500' : 'bg-transparent')} aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
        {view === 'week' ? (
          <div className="flex border-b border-ui-separator/70">
            <span className="w-11 shrink-0" />
            {shown.map((d) => (
              <p key={d.iso} className={cn('min-w-0 flex-1 py-2 text-center type-caption capitalize', d.iso === todayIso ? 'font-bold text-brand-600 dark:text-brand-400' : 'text-ui-label-2')}>
                {dayName(d.date).replace('.', '')} {d.date.getDate()}
              </p>
            ))}
          </div>
        ) : null}
        <div ref={gridRef} data-agenda-grid className="flex overflow-y-auto overscroll-contain" style={{ maxHeight: gridHeight || undefined }}>
          <div className="w-11 shrink-0 self-start" aria-hidden="true">
            {hours.map((h) => (
              <p key={h} className="pr-1.5 pt-0.5 text-right type-caption tabular-nums text-ui-label-2" style={{ height: HOUR_PX }}>
                {h} h
              </p>
            ))}
          </div>
          {shown.map((d) => (
            <div key={d.iso} data-day={d.iso} className="relative min-w-0 flex-1 border-l border-ui-separator/60" style={{ height: hours.length * HOUR_PX }}>
              {/* Fond : toucher une heure libre pour y ajouter quelque chose. */}
              <div className="absolute inset-0 cursor-pointer" onClick={addAt(d.iso)} aria-hidden="true">
                {hours.map((h) => (
                  <div key={h} className="border-b border-ui-separator/40" style={{ height: HOUR_PX }} />
                ))}
              </div>
              {d.iso === todayIso ? (
                <div
                  data-now-line
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-ui-destructive"
                  style={{ top: ((nowMin - first * 60) / 60) * HOUR_PX - 1 }}
                />
              ) : null}
              {layoutDay(d.events).map((e) => {
                const color = kindOf(e.kind).color;
                const height = Math.max(26, ((minutesOf(e.end) - minutesOf(e.start)) / 60) * HOUR_PX - 2);
                return (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => {
                      if (e.school) toast(e.title, { description: [`${e.start} – ${e.end}`, e.place, 'Horaire de l’école'].filter(Boolean).join(' · ') });
                      else if (e.devoirId) navigate(`/?view=devoirs&devoir=${e.devoirId}`);
                      else setEditing(events.find((x) => x.id === e.id));
                    }}
                    aria-label={`${e.title}, ${e.start} à ${e.end}`}
                    className="absolute overflow-hidden rounded-lg border-l-[3px] px-1.5 py-0.5 text-left outline-none transition-transform duration-100 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-brand-500 motion-reduce:transition-none"
                    style={{
                      top: ((minutesOf(e.start) - first * 60) / 60) * HOUR_PX + 1,
                      height,
                      left: `calc(${(e.col / e.cols) * 100}% + 1px)`,
                      width: `calc(${100 / e.cols}% - 2px)`,
                      borderColor: color,
                      background: `linear-gradient(${color}26, ${color}26), hsl(var(--ui-surface))`,
                    }}
                  >
                    <span className={cn('type-caption font-semibold text-ui-label', height > 56 ? 'line-clamp-2 break-words leading-tight' : 'block truncate')}>{e.title}</span>
                    {height > 36 ? (
                      <span className="block truncate type-caption tabular-nums text-ui-label-2">
                        {/* Colonne étroite : l'heure de début seule reste lisible. */}
                        {view === 'week' && e.cols > 1 ? e.start : `${e.start} – ${e.end}`}
                      </span>
                    ) : null}
                    {height > 56 && e.place ? <span className="block truncate type-caption text-ui-label-2">{e.place}</span> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <EventSheet initial={editing} onClose={() => setEditing(null)} onSave={save} onDelete={remove} />
    </div>
  );
};

export default PlanningView;
