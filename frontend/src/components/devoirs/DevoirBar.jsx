import React from 'react';
import { Link } from 'react-router-dom';
import { JOKKONOTE_URL } from '../../lib/roles';
import { useDevoirs, useNow } from '../../lib/devoirs/store';
import { studentState, TONES } from '../../lib/devoirs/status';

/** Sur le cahier d'un devoir : où en est le compte à rebours, et le chemin pour remettre ou noter. */
const DevoirBar = ({ devoir, onSubject, subjectOpen = false }) => {
  const { data } = useDevoirs();
  const now = useNow();
  const correcting = devoir?.kind === 'correction';
  const current = devoir ? data?.learning.find((d) => d.id === devoir.id) : null;
  // Remise ou note : pas sur la copie rendue à l'élève, ni sur son travail une fois corrigé.
  // Les corrections commencées ici avant JokkoNote restent des cahiers ordinaires.
  const action = devoir && !correcting && devoir.kind !== 'corrigee' && !current?.copy?.returned_at;
  if (!action && !onSubject && !correcting) return null;
  const to = action ? `/?view=devoirs&devoir=${devoir.id}` : '';
  const state = action && current ? studentState(current, now) : null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-16 z-30 flex justify-center px-3 pb-[env(safe-area-inset-bottom,0px)]">
      <div data-tone={state?.tone} className={`pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-3xl p-1 ${state ? TONES[state.tone] : 'material-panel text-ui-label'}`}>
        {onSubject ? (
          <button type="button" onClick={onSubject} aria-pressed={subjectOpen} className={`flex min-h-9 shrink-0 items-center rounded-full px-3 type-footnote font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${subjectOpen ? 'bg-ui-surface text-ui-label ring-1 ring-ui-separator' : 'bg-ui-surface/80 text-ui-label'}`}>
            Voir le sujet
          </button>
        ) : null}
        {correcting ? (
          <a href={JOKKONOTE_URL} target="_blank" rel="noreferrer" className="flex min-h-9 items-center rounded-full px-3 type-footnote font-semibold text-brand-600 dark:text-brand-300">
            Les copies se corrigent dans JokkoNote
          </a>
        ) : null}
        {action ? (<>
        {state ? <span className="px-3 type-footnote font-semibold tabular-nums">{state.label}</span> : null}
        <Link to={to} className="flex min-h-9 shrink-0 items-center rounded-full bg-brand-600 px-3 type-footnote font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-brand-300">
          {current?.copy ? 'Ma copie' : current?.archived ? 'Devoir' : 'Remettre'}
        </Link>
        </>) : null}
      </div>
    </div>
  );
};

export default DevoirBar;
