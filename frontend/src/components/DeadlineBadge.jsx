import React from 'react';
import { Check, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DEADLINE_STYLES,
  formatDeadline,
  formatDeadlineStatus,
  getDeadlineDisplayUrgency,
} from '../lib/deadline';
import Icon from './ui/icon';

/**
 * Échéance d'une communication. Les couleurs d'urgence (rouge, ambre, vert)
 * sont sémantiques : elles ne dépendent pas de la couleur d'accent.
 */
const DeadlineBadge = ({ deadlineAt, done = false, variant = 'badge' }) => {
  if (!deadlineAt) return null;
  const urgency = getDeadlineDisplayUrgency(deadlineAt, done);
  const style = DEADLINE_STYLES[urgency];
  if (!style) return null;

  if (variant === 'banner') {
    return (
      <div className={cn('flex items-center gap-2 rounded-2xl px-4 py-3 type-callout font-medium', style.banner)}>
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
    <span className={cn('inline-flex h-6 items-center gap-1 rounded-full px-2 type-caption font-semibold', style.badge)}>
      <Icon icon={done ? Check : Clock} size="menu" />
      {formatDeadlineStatus(deadlineAt, done)}
    </span>
  );
};

export default DeadlineBadge;
