import React from 'react';
import ActionButton from '../ui/action-button';
import BottomSheet from '../ui/bottom-sheet';
import { useSync } from '../../context/SyncContext';

/** Proposée une fois par compte sur l'appareil, sur « Mes cahiers ». La fermer = « Plus tard ». */
const DrivePrompt = () => {
  const { showPrompt, connect, dismissPrompt, connecting } = useSync();
  return (
    <BottomSheet
      open={Boolean(showPrompt)}
      onOpenChange={(open) => !open && dismissPrompt()}
      title="Garde tes cahiers sur ton Google Drive"
      description="Tu les retrouves sur tes autres appareils."
      footer={
        <>
          <ActionButton variant="plain" onClick={dismissPrompt}>
            Plus tard
          </ActionButton>
          <ActionButton variant="primary" onClick={connect} disabled={connecting}>
            Connecter Google Drive
          </ActionButton>
        </>
      }
    >
      <ul className="space-y-2 pb-2 type-callout text-ui-label-2">
        <li>SeNote crée un dossier « SeNote » et ne voit que ses propres fichiers, pas le reste de ton Drive.</li>
        <li>Sans Drive, tout fonctionne aussi, mais tes cahiers restent seulement sur cet appareil.</li>
        <li>Les cahiers déjà enregistrés sur ton compte SeNote sont copiés sur ton Drive.</li>
      </ul>
    </BottomSheet>
  );
};

export default DrivePrompt;
