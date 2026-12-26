import React, { useEffect, useRef, useState } from 'react';
import { ExamIcon } from '../ui/app-icons';
import { toast } from 'sonner';
import { Columns2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import ActionButton from '../ui/action-button';
import ConfirmDialog from '../ui/confirm-dialog';
import { formatClock, remainingMs } from '../../lib/exam/store';

const FIVE_MIN = 5 * 60000;

/** Bandeau de l'épreuve : temps restant, terminer, abandonner. `onExpire` une seule fois à zéro. */
const ExamBar = ({ session, busy, onFinish, onExpire, onAbandon, subjectOpen = false, onToggleSubject }) => {
  const [left, setLeft] = useState(() => remainingMs(session));
  const [confirm, setConfirm] = useState(null); // 'finish' | 'abandon'
  const expired = useRef(false);
  const warned = useRef(false);

  useEffect(() => {
    const tick = () => {
      const ms = remainingMs(session);
      setLeft(ms);
      if (ms <= FIVE_MIN && ms > 0 && !warned.current && session.durationMin > 5) {
        warned.current = true;
        toast.warning('Plus que 5 minutes', { id: 'exam-5' });
      }
      if (ms <= 0 && !expired.current) {
        expired.current = true;
        setConfirm(null);
        onExpire();
      }
    };
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [session, onExpire]);

  const low = left <= FIVE_MIN;
  return (
    <div className="material-bar flex min-h-12 items-center gap-2 px-3 pt-[env(safe-area-inset-top,0px)] shadow-[0_0.5px_0_hsl(var(--ui-separator))]">
      <p
        className={cn('flex items-center gap-1.5 type-headline tabular-nums', low ? 'text-red-600 dark:text-red-400' : 'text-ui-label')}
        role="timer"
        aria-label={`Temps restant ${formatClock(left)}`}
      >
        <ExamIcon size={18} aria-hidden="true" />
        {formatClock(left)}
      </p>
      <p className="min-w-0 flex-1 truncate type-footnote text-ui-label-2">
        {busy ? 'Ta copie est rendue…' : `Examen · ${session.titre}`}
      </p>
      {onToggleSubject ? (
        <ActionButton
          variant={subjectOpen ? 'primary' : 'plain'}
          icon={Columns2}
          aria-pressed={subjectOpen}
          disabled={busy}
          onClick={onToggleSubject}
          data-exam-subject-toggle
        >
          Voir le sujet
        </ActionButton>
      ) : null}
      <ActionButton disabled={busy} onClick={() => setConfirm('abandon')}>
        Abandonner
      </ActionButton>
      <ActionButton variant="primary" disabled={busy} onClick={() => setConfirm('finish')}>
        Terminer
      </ActionButton>
      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={confirm === 'abandon' ? 'Abandonner l’examen ?' : 'Rendre ta copie ?'}
        description={
          confirm === 'abandon'
            ? 'Aucun résultat ne sera gardé. Le cahier reste dans tes cahiers.'
            : 'Le temps s’arrête et tu ne pourras plus reprendre cette épreuve.'
        }
        cancelLabel="Continuer"
        confirmLabel={confirm === 'abandon' ? 'Abandonner' : 'Rendre ma copie'}
        onConfirm={() => (confirm === 'abandon' ? onAbandon() : onFinish())}
      />
    </div>
  );
};

export default ExamBar;
