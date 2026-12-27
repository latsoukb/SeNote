import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useStudentClass } from '../context/StudentClassContext';
import { useDeadlineItems } from '../hooks/useDeadlineItems';
import DeadlineDoneButton from './DeadlineDoneButton';
import EmptyState from './ui/empty-state';
import CountdownBadge from './devoirs/CountdownBadge';
import { useDevoirs, useNow } from '../lib/devoirs/store';
import { formatDate, pending, studentState } from '../lib/devoirs/status';
import Icon from './ui/icon';
import { DEADLINE_STYLES, formatDeadline, formatDeadlineStatus } from '../lib/deadline';

/** Couleur d'urgence (sémantique, indépendante de l'accent) : liseré et étiquette. */
const URGENCY_ACCENT = {
  red: { stripe: 'bg-red-500', text: 'text-red-600 dark:text-red-400' },
  yellow: { stripe: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400' },
  green: { stripe: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400' },
  done: { stripe: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400' },
};

/**
 * Échéances (spec section 7) : les communications à rendre, de la plus urgente
 * à la plus lointaine. Le grand titre est affiché par la bibliothèque.
 */
const DeadlineView = () => {
  const { markCommunicationSeen } = useStudentClass();
  const { items } = useDeadlineItems();
  const { data } = useDevoirs();
  const now = useNow();
  const devoirs = pending(data?.learning, now);

  if (items.length === 0 && devoirs.length === 0) {
    return (
      <EmptyState icon={CalendarClock} title="Aucune échéance en cours">
        Quand tu marques un travail comme fait, il disparaît de cette liste.
      </EmptyState>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {devoirs.map((d) => (
        <Link key={d.id} to={`/?view=devoirs&devoir=${d.id}`} className="rounded-2xl bg-ui-surface p-4 shadow-[0_0_0_0.5px_hsl(var(--ui-separator))] outline-none active:bg-ui-fill/10 focus-visible:ring-2 focus-visible:ring-brand-500">
          <CountdownBadge state={studentState(d, now)} />
          <span className="mt-2 block type-headline text-ui-label">{d.title}</span>
          <span className="block type-footnote text-ui-label-2">{d.class_name} · pour le {formatDate(d.due_at)}</span>
        </Link>
      ))}
      {items.map(({ comm, urgency, done }) => {
        const style = DEADLINE_STYLES[urgency];
        const accent = URGENCY_ACCENT[urgency] || URGENCY_ACCENT.green;
        return (
          <div
            key={comm.id}
            className="relative flex overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]"
          >
            <span className={cn('w-1.5 shrink-0', accent.stripe)} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <Link
                to={`/view/${comm.id}`}
                onClick={() => markCommunicationSeen(comm)}
                className="flex items-start gap-2 px-4 pb-2 pt-3 outline-none active:bg-ui-fill/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
              >
                <span className="min-w-0 flex-1">
                  <span className={cn('block type-caption font-semibold uppercase tracking-wide', accent.text)}>
                    {style.label}
                  </span>
                  <span className="mt-0.5 block truncate type-headline text-ui-label">{comm.title || 'Travail'}</span>
                  <span className="block truncate type-footnote text-ui-label-2">{comm.teacherName}</span>
                  <span className="mt-2 block type-title tabular-nums text-ui-label">
                    {formatDeadlineStatus(comm.deadlineAt, done)}
                  </span>
                  <span className="block type-footnote text-ui-label-2">Pour le {formatDeadline(comm.deadlineAt)}</span>
                </span>
                <Icon icon={ChevronRight} size="menu" className="mt-1 text-ui-label-3" />
              </Link>
              <div className="flex justify-end px-3 pb-3">
                <DeadlineDoneButton commId={comm.id} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default DeadlineView;
