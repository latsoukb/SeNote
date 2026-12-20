import React from 'react';
import { Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import PresenceFaces, { usePeopleHere } from './PresenceFaces';

/** Sur la couverture d'un cahier partagé : l'icône « partagé » et les visages de ceux qui sont dedans. */
const SharedBadge = ({ notebook }) => {
  const { user } = useAuth();
  const people = usePeopleHere(notebook.id, user?.id);
  return (
    <span className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5 rounded-full bg-black/55 py-1 pl-2 pr-1.5 text-white">
      <Users size={14} aria-label="Cahier partagé" />
      {people.length ? <PresenceFaces people={people} size={20} max={3} /> : null}
    </span>
  );
};

export default SharedBadge;
