import React from 'react';
import { Check, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { deadlineTone, formatDeadline, formatDeadlineStatus } from '../lib/deadline';
import { TONES } from '../lib/devoirs/status';
import Icon from './ui/icon';

/** Échéance d'une communication : une ligne de texte dans sa carte, ou un bandeau entier de la couleur de son état. */
const DeadlineBadge = ({ deadlineAt, done = false, variant = 'line' }) => {
  if (!deadlineAt) return null;

  if (variant === 'banner') {
    return (
      <div className={cn('flex items-center gap-2 rounded-2xl px-4 py-3 type-callout font-medium', TONES[deadlineTone(deadlineAt, done)])}>
        <Icon icon={done ? Check : Clock} size="bar" />
        <span>
          {done
            ? `Travail terminé, échéance le ${formatDeadline(deadlineAt)}`
            : `Échéance le ${formatDeadline(deadlineAt)} · ${formatDeadlineStatus(deadlineAt, false)}`}
        </span>
      </div>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 type-caption font-semibold text-ui-label">
      <Icon icon={done ? Check : Clock} size="menu" />
      {formatDeadlineStatus(deadlineAt, done)}
    </span>
  );
};

export default DeadlineBadge;
