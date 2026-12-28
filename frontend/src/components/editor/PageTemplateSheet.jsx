import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { parsePaper } from '../../lib/paper';
import { normalizeTemplateId } from '../../lib/pageTemplates';
import ActionButton from '../ui/action-button';
import BottomSheet from '../ui/bottom-sheet';
import PaperPicker from '../PaperPicker';

const POSITIONS = [
  { id: 'before', label: 'Avant' },
  { id: 'after', label: 'Après' },
  { id: 'end', label: 'À la fin' },
];

/**
 * Choix d'un papier dans une feuille : tout le cahier, une page, ou l'ajout complet d'une page
 * (appui long sur « + ») avec la position. Rien ne change avant le bouton de confirmation.
 */
const PageTemplateSheet = ({
  open,
  onOpenChange,
  title,
  description,
  selected,
  onSelect,
  position,
  onPositionChange,
  confirmLabel = 'Appliquer',
}) => {
  const [choice, setChoice] = useState('seyes');
  const [color, setColor] = useState('white');

  useEffect(() => {
    if (!open) return;
    const id = normalizeTemplateId(selected || 'seyes');
    setChoice(id);
    setColor(parsePaper(id).color);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <>
          <ActionButton onClick={() => onOpenChange(false)}>Annuler</ActionButton>
          <ActionButton variant="primary" onClick={() => onSelect(choice)}>
            {confirmLabel}
          </ActionButton>
        </>
      }
    >
      {onPositionChange ? (
        <div role="radiogroup" aria-label="Position de la nouvelle page" className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-ui-fill/15 p-1">
          {POSITIONS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={position === p.id}
              onClick={() => onPositionChange(p.id)}
              className={cn(
                'min-h-11 rounded-xl type-callout font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                position === p.id ? 'bg-ui-surface text-ui-label shadow-sm' : 'text-ui-label-2'
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      ) : null}
      <PaperPicker value={choice} onChange={setChoice} color={color} onColorChange={setColor} />
    </BottomSheet>
  );
};

export default PageTemplateSheet;
