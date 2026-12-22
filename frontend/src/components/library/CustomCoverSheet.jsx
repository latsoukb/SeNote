import React, { useEffect, useState } from 'react';
import BottomSheet from '../ui/bottom-sheet';
import ActionButton from '../ui/action-button';
import ColorPicker from '../ui/color-picker';
import { NotebookCover, coverColor } from './Covers';

/** Couleur de couverture libre d'un cahier existant (édition publique). */
const CustomCoverSheet = ({ open, onOpenChange, notebook, onSave }) => {
  const [color, setColor] = useState(() => coverColor(notebook.cover));
  useEffect(() => {
    if (open) setColor(coverColor(notebook.cover));
  }, [open, notebook.cover]);
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Couleur de la couverture"
      footer={
        <>
          <ActionButton onClick={() => onOpenChange(false)}>Annuler</ActionButton>
          <ActionButton
            variant="primary"
            onClick={() => {
              onSave(color);
              onOpenChange(false);
            }}
          >
            Valider
          </ActionButton>
        </>
      }
    >
      <div className="flex items-start gap-5">
        <div className="w-24 shrink-0">
          <NotebookCover color={color} />
        </div>
        <div className="min-w-0 flex-1">
          <ColorPicker value={color} onChange={setColor} />
        </div>
      </div>
    </BottomSheet>
  );
};

export default CustomCoverSheet;
