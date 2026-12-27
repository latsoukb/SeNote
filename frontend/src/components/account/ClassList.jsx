import React from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { useAccountRole } from '../../context/AccountRoleContext';

// La couleur ne dit jamais tout : une forme et un mot l'accompagnent.
const STATES = {
  accepted: { icon: CheckCircle2, label: 'Accepté', tone: 'text-emerald-700 dark:text-emerald-400' },
  pending: { icon: Clock, label: 'En attente', tone: 'text-amber-700 dark:text-amber-400' },
  rejected: { icon: XCircle, label: 'Refusé', tone: 'text-red-700 dark:text-red-400' },
};

/** Mes classes et l'état de chaque demande d'adhésion : c'est l'enseignant qui accepte ou refuse. */
const ClassList = ({ className = '', accepted = true }) => {
  const { account } = useAccountRole();
  const rows = [
    ...(account?.join_requests || []),
    ...(accepted ? (account?.classes || []).map((name) => ({ name, status: 'accepted' })) : []),
  ];
  if (!rows.length) return null;
  return (
    <ul className={`divide-y divide-ui-separator/60 overflow-hidden rounded-xl bg-ui-fill/10 ${className}`} aria-label="Mes classes">
      {rows.map((row, i) => {
        const { icon: Icon, label, tone } = STATES[row.status] || STATES.pending;
        return (
          <li key={`${row.status}-${row.name}-${i}`} className="flex min-h-11 items-center gap-3 px-3 py-2">
            <span className="min-w-0 flex-1 break-words type-callout">{row.name}</span>
            <span className={`flex shrink-0 items-center gap-1.5 type-footnote font-semibold ${tone}`}>
              <Icon size={16} aria-hidden="true" /> {label}
            </span>
          </li>
        );
      })}
    </ul>
  );
};

export default ClassList;
