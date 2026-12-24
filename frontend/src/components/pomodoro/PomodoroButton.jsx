import React, { useState } from 'react';
import { Timer } from 'lucide-react';
import IconButton from '../ui/icon-button';
import ActionButton from '../ui/action-button';
import PomodoroSheet from './PomodoroSheet';
import { formatClock, remainingMs } from '../../lib/pomodoro/engine';
import { useNow, usePomodoro } from '../../lib/pomodoro/store';

/** L'entrée de la Bibliothèque : une icône, et le temps restant quand une session tourne. */
const PomodoroButton = () => {
  const { session } = usePomodoro();
  const [open, setOpen] = useState(false);
  const now = useNow(session?.status === 'running');
  const clock = session ? formatClock(remainingMs(session, now)) : null;

  return (
    <>
      {session ? (
        <ActionButton
          variant="plain"
          icon={Timer}
          className="gap-1.5 px-3 tabular-nums"
          aria-label={`Pomodoro, ${clock} restantes`}
          onClick={() => setOpen(true)}
        >
          {clock}
        </ActionButton>
      ) : (
        <IconButton icon={Timer} label="Pomodoro" onClick={() => setOpen(true)} />
      )}
      <PomodoroSheet open={open} onOpenChange={setOpen} />
    </>
  );
};

export default PomodoroButton;
