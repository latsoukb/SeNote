import React from 'react';
import { useSplit } from '../../context/SplitContext';
import FloatWindow, { useViewport } from './FloatWindow';
import { clampFloat, defaultFloat, roomBeside } from '../../lib/split/geometry';

/**
 * Enveloppe de la zone de travail de l'éditeur. Un document ouvert s'affiche d'une seule façon : une
 * fenêtre flottante posée sur le cahier. Le cahier (enfant) garde sa place : il n'est jamais recréé.
 */
const SplitLayout = ({ children }) => {
  const { reference, tucked, float } = useSplit();
  const vp = useViewport();
  // Le sujet d'une épreuve est posé à côté de la copie : elle se serre pour qu'on lise et écrive sans défiler.
  const room =
    reference?.doc.kind === 'subject' && !tucked ? roomBeside(clampFloat(float || defaultFloat(vp.w, vp.h), vp.w, vp.h), vp.w) : { left: 0, right: 0 };
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1" data-split-root data-split-mode={reference ? 'floating' : 'off'}>
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col" style={{ paddingLeft: room.left, paddingRight: room.right }}>
        {children}
      </div>
      {reference ? <FloatWindow vp={vp} /> : null}
    </div>
  );
};

export default SplitLayout;
