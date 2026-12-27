import React from 'react';
import { Link } from 'react-router-dom';
import CountdownBadge from './CountdownBadge';
import { useDevoirs, useNow } from '../../lib/devoirs/store';
import { studentState } from '../../lib/devoirs/status';

/** Sur le cahier d'un devoir : où en est le compte à rebours, et le chemin pour remettre ou noter. */
const DevoirBar = ({ devoir, onSubject, subjectOpen = false }) => {
  const { data } = useDevoirs();
  const now = useNow();
  const correcting = devoir?.kind === 'correction';
  const current = devoir ? data?.learning.find((d) => d.id === devoir.id) : null;
  // Remise ou note : pas sur la copie rendue à l'élève, ni sur son travail une fois corrigé.
  const action = devoir && devoir.kind !== 'corrigee' && (correcting || !current?.copy?.returned_at);
  if (!action && !onSubject) return null;
  const to = action ? `/?view=devoirs&devoir=${devoir.id}${correcting ? `&copie=${devoir.studentId}` : ''}` : '';
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-16 z-30 flex justify-center px-3 pb-[env(safe-area-inset-bottom,0px)]">
      <div className="material-panel pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-3xl p-1 text-ui-label">
        {onSubject ? (
          <button type="button" onClick={onSubject} aria-pressed={subjectOpen} className={`flex min-h-9 shrink-0 items-center rounded-full px-3 type-footnote font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${subjectOpen ? 'bg-ui-fill/25' : 'bg-ui-fill/10'}`}>
            Voir le sujet
          </button>
        ) : null}
        {action ? (<>
        {correcting ? <span className="min-w-0 truncate type-footnote">{devoir.name}</span> : null}
        {!correcting && current ? <CountdownBadge state={studentState(current, now)} /> : null}
        <Link to={to} className="flex min-h-9 shrink-0 items-center rounded-full bg-brand-600 px-3 type-footnote font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-brand-300">
          {correcting ? 'Noter' : current?.copy ? 'Ma copie' : current?.archived ? 'Devoir' : 'Remettre'}
        </Link>
        </>) : null}
      </div>
    </div>
  );
};

export default DevoirBar;
