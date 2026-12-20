import React from 'react';
import { Lock } from 'lucide-react';
import ActionButton from '../ui/action-button';

/** Remplace la barre d'outils d'un cahier verrouillé (gratuit, au-delà de 3 cahiers). */
const LockedNotice = ({ onUpgrade, viewer }) =>
  viewer ? (
    <div className="flex items-center gap-2 px-2">
      <Lock size={16} aria-hidden="true" className="shrink-0 text-ui-label-2" />
      <span className="type-footnote text-ui-label-2">Lecture seule · tu vois les modifications en direct</span>
    </div>
  ) : (
  <div className="flex items-center gap-2 px-2">
    <Lock size={16} aria-hidden="true" className="shrink-0 text-ui-label-2" />
    <span className="type-footnote text-ui-label-2">Lecture seule · l’export PDF reste disponible</span>
    <ActionButton variant="plain" onClick={onUpgrade}>
      Passer à Premium
    </ActionButton>
  </div>
);

export default LockedNotice;
