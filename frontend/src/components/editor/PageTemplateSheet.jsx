import React from 'react';
import { cn } from '@/lib/utils';
import { PAGE_TEMPLATES } from '../../mock/mock';
import BottomSheet from '../ui/bottom-sheet';
import PageTemplatePreview from '../PageTemplatePreview';

const POSITIONS = [
  { id: 'before', label: 'Avant' },
  { id: 'after', label: 'Après' },
  { id: 'end', label: 'À la fin' },
];

/**
 * Choix d'un modèle de page dans une feuille : style de tout le cahier,
 * ou ajout complet d'une page (appui long sur « + ») avec la position.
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
}) => (
  <BottomSheet open={open} onOpenChange={onOpenChange} title={title} description={description}>
    {onPositionChange ? (
      <div
        role="radiogroup"
        aria-label="Position de la nouvelle page"
        className="mb-5 grid grid-cols-3 gap-1 rounded-2xl bg-ui-fill/15 p-1"
      >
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
    <div className="grid grid-cols-3 gap-3">
      {PAGE_TEMPLATES.map((t) => (
        <PageTemplatePreview
          key={t.id}
          template={t}
          selected={selected === t.id}
          onClick={() => onSelect(t.id)}
        />
      ))}
    </div>
  </BottomSheet>
);

export default PageTemplateSheet;
