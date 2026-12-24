import React from 'react';
import { Pause, Play, Plus, SkipForward, Square } from 'lucide-react';
import { cn } from '@/lib/utils';
import ActionButton from '../ui/action-button';
import { CYCLES_BEFORE_LONG, addMinute, pause, resume, skip, stop } from '../../lib/pomodoro/engine';
import { dispatch } from '../../lib/pomodoro/store';
import { primeSound } from '../../lib/pomodoro/alerts';

/** « 2 sur 4 » : les concentrations terminées avant la pause longue. */
export const CycleDots = ({ session, className }) => {
  const done = session.phase === 'long' ? CYCLES_BEFORE_LONG : session.cycle;
  return (
    <span
      role="img"
      aria-label={`${done} concentration${done > 1 ? 's' : ''} sur ${CYCLES_BEFORE_LONG} avant la pause longue`}
      className={cn('flex gap-1.5', className)}
    >
      {Array.from({ length: CYCLES_BEFORE_LONG }, (_, i) => (
        <span key={i} className={cn('h-1.5 w-1.5 rounded-full', i < done ? 'bg-brand-500' : 'bg-ui-fill/30')} />
      ))}
    </span>
  );
};

/** Pause ou reprise, +1 minute, passer, arrêter : les mêmes dans la pastille et dans la feuille. */
const PomodoroControls = ({ session, compact = false }) => {
  const running = session.status === 'running';
  const primary = running
    ? 'Pause'
    : session.status === 'paused'
      ? 'Reprendre'
      : session.phase === 'focus'
        ? 'Démarrer'
        : 'Lancer la pause';

  return (
    <div className={cn('flex flex-col', compact ? 'gap-2' : 'gap-2.5')}>
      <ActionButton
        variant="primary"
        icon={running ? Pause : Play}
        className="w-full"
        onClick={() => {
          primeSound();
          dispatch(running ? pause : resume);
        }}
      >
        {primary}
      </ActionButton>
      <div className="grid grid-cols-3 gap-2">
        <ActionButton icon={Plus} className="gap-1 px-2" aria-label="Ajouter une minute" onClick={() => dispatch(addMinute)}>
          1 min
        </ActionButton>
        <ActionButton
          icon={SkipForward}
          className="gap-1.5 px-2"
          aria-label={session.phase === 'focus' ? 'Passer à la pause' : 'Passer la pause'}
          onClick={() => dispatch(skip)}
        >
          Passer
        </ActionButton>
        <ActionButton icon={Square} className="gap-1.5 px-2 text-ui-destructive" onClick={() => dispatch(stop)}>
          Arrêter
        </ActionButton>
      </div>
    </div>
  );
};

export default PomodoroControls;
