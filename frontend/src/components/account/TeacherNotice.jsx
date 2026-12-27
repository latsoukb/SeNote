import React from 'react';
import { GraduationCap } from 'lucide-react';
import ActionButton from '../ui/action-button';
import { useAccountRole } from '../../context/AccountRoleContext';
import { JOKKONOTE_URL } from '../../lib/roles';

const STATE = {
  approved: 'Connecte-toi à JokkoNote avec ce même compte Google.',
  pending: 'Ton compte est en attente de validation. JokkoNote s’ouvrira dès qu’il sera validé.',
  rejected: 'Ta demande a été refusée. Si c’est une erreur, contacte l’équipe SeNote.',
};

const open = () => window.open(JOKKONOTE_URL, '_blank', 'noopener');

/** Ce qu'un enseignant voit dans SeNote : son bureau est ailleurs. SeNote reste son cahier. */
const TeacherNotice = ({ className = '', children }) => {
  const { account } = useAccountRole();
  return (
    <section className={`rounded-2xl bg-ui-fill/10 p-4 ${className}`} aria-label="JokkoNote">
      <p className="flex items-center gap-2 type-headline">
        <GraduationCap size={20} aria-hidden="true" /> Ton bureau de professeur est JokkoNote
      </p>
      <p className="mt-1 type-body">
        Classes, devoirs, corrections au stylo rouge et notes se font dans JokkoNote. Ici, SeNote reste ton cahier.
      </p>
      <p className="mt-1 type-footnote text-ui-label-2">{STATE[account?.teacher] || STATE.pending}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <ActionButton variant="primary" onClick={open}>Ouvrir JokkoNote</ActionButton>
        {children}
      </div>
      <p className="mt-2 break-all type-caption text-ui-label-2">{JOKKONOTE_URL.replace('https://', '')}</p>
    </section>
  );
};

export default TeacherNotice;
