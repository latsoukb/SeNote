import React from 'react';
import { useSplit } from '../../context/SplitContext';
import FloatWindow, { useViewport } from './FloatWindow';

/**
 * Enveloppe de la zone de travail de l'éditeur. Un document ouvert s'affiche d'une seule façon : une
 * fenêtre flottante posée sur le cahier. Le cahier (enfant) garde sa place : il n'est jamais recréé.
 */
const SplitLayout = ({ children }) => {
  const { reference } = useSplit();
  const vp = useViewport();
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1" data-split-root data-split-mode={reference ? 'floating' : 'off'}>
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
      {reference ? <FloatWindow vp={vp} /> : null}
    </div>
  );
};

export default SplitLayout;
