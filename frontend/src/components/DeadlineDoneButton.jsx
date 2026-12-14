import React from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { useStudentClass } from '../context/StudentClassContext';
import ActionButton from './ui/action-button';

/** Marquer une échéance comme faite, ou la remettre à faire. */
const DeadlineDoneButton = ({ commId, className }) => {
  const { isCommunicationDone, toggleCommunicationDone } = useStudentClass();
  const done = isCommunicationDone(commId);

  return (
    <ActionButton
      variant="secondary"
      icon={done ? RotateCcw : Check}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleCommunicationDone(commId);
      }}
      aria-label={done ? 'Remettre à faire' : 'Marquer comme fait'}
    >
      {done ? 'À refaire' : 'Fait'}
    </ActionButton>
  );
};

export default DeadlineDoneButton;
