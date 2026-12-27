import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useStudentClass } from '../context/StudentClassContext';
import { useDeadlineItems } from '../hooks/useDeadlineItems';
import DeadlineDoneButton from './DeadlineDoneButton';
import EmptyState from './ui/empty-state';
import { useDevoirs, useNow } from '../lib/devoirs/store';
import { formatDate, pending, studentState, TONES } from '../lib/devoirs/status';
import Icon from './ui/icon';
import { DEADLINE_STYLES, deadlineTone, formatDeadline, formatDeadlineStatus } from '../lib/deadline';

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
      {devoirs.map((d) => {
        const state = studentState(d, now);
        return (
          <Link key={d.id} to={`/?view=devoirs&devoir=${d.id}`} data-tone={state.tone} className={cn('rounded-2xl p-4 outline-none active:brightness-95 focus-visible:ring-2 focus-visible:ring-brand-500', TONES[state.tone])}>
            <span className="block type-headline">{d.title}</span>
            <span className="block type-footnote">{d.class_name} · pour le {formatDate(d.due_at)}</span>
            <span className="mt-2 block type-callout font-semibold tabular-nums">{state.label}</span>
          </Link>
        );
      })}
      {items.map(({ comm, urgency, done }) => {
        const style = DEADLINE_STYLES[urgency];
        const tone = deadlineTone(comm.deadlineAt, done);
        return (
          <div key={comm.id} data-tone={tone} className={cn('overflow-hidden rounded-2xl', TONES[tone])}>
            <div>
              <Link
                to={`/view/${comm.id}`}
                onClick={() => markCommunicationSeen(comm)}
                className="flex items-start gap-2 px-4 pb-2 pt-3 outline-none active:bg-ui-fill/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
              >
                <span className="min-w-0 flex-1">
                  <span className="block type-caption font-semibold uppercase tracking-wide">
                    {style.label}
                  </span>
                  <span className="mt-0.5 block truncate type-headline">{comm.title || 'Travail'}</span>
                  <span className="block truncate type-footnote">{comm.teacherName}</span>
                  <span className="mt-2 block type-title tabular-nums">
                    {formatDeadlineStatus(comm.deadlineAt, done)}
                  </span>
                  <span className="block type-footnote">Pour le {formatDeadline(comm.deadlineAt)}</span>
                </span>
                <Icon icon={ChevronRight} size="menu" className="mt-1" />
              </Link>
              <div className="flex justify-end px-3 pb-3">
                <DeadlineDoneButton commId={comm.id} className="bg-ui-surface text-ui-label active:bg-ui-surface" />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default DeadlineView;
