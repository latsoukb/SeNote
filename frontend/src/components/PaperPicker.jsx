import React, { useId } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PAPER_COLORS, PAPER_TYPES, paperId, paperUrl, parsePaper } from '../lib/paper';
import { getTemplateImageUrl, getTemplateThumbUrl } from '../lib/pageDimensions';
import { normalizeTemplateId } from '../lib/pageTemplates';

// Musique : lignes trop fines dans la vignette compressée, on montre la page entière.
const previewOf = (id) => paperUrl(id) || (id === 'music' ? getTemplateImageUrl(id) : getTemplateThumbUrl(id));

/** Coin de page agrandi : le papier se reconnaît d'un coup d'œil, même sur un petit écran. */
const Sheet = ({ template }) => (
  <span className="relative block aspect-[4/5] w-full overflow-hidden rounded-lg shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.2),0_1px_3px_rgb(0_0_0/0.12)]">
    <img src={previewOf(template)} alt="" draggable={false} className="absolute left-0 top-0 h-[226%] w-[200%] max-w-none select-none" />
    <span className="absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_0.5px_rgb(128_128_128/0.45)]" />
  </span>
);

/**
 * Choix d'un papier : le type d'abord, puis sa couleur quand elle a un sens. Les vignettes prennent
 * tout de suite la couleur choisie. `value` et `onChange` parlent en identifiant de modèle (`grid-black`).
 */
const PaperPicker = ({ value, onChange, color, onColorChange }) => {
  const labelId = useId();
  const { type } = parsePaper(normalizeTemplateId(value));
  const colorable = PAPER_TYPES.find((t) => t.id === type)?.colors;
  const pickColor = (c) => {
    onColorChange(c);
    onChange(paperId(type, c));
  };

  return (
    <div>
      <div role="radiogroup" aria-label="Type de papier" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {PAPER_TYPES.map((t) => {
          const selected = t.id === type;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(paperId(t.id, color))}
              className={cn(
                'relative flex min-w-0 flex-col gap-1.5 rounded-2xl p-2 text-left outline-none transition-transform duration-100 active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-brand-500',
                selected ? 'bg-brand-500/12 shadow-[inset_0_0_0_2px_hsl(var(--brand-500))]' : 'bg-ui-fill/10'
              )}
            >
              <Sheet template={paperId(t.id, color)} />
              {selected ? (
                <span className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-white shadow" aria-hidden="true">
                  <Check size={14} strokeWidth={3} />
                </span>
              ) : null}
              <span className={cn('flex min-h-8 items-center justify-center text-center type-caption leading-tight', selected ? 'font-semibold text-ui-label' : 'text-ui-label-2')}>
                {t.name}
              </span>
            </button>
          );
        })}
      </div>

      <div className="sticky -bottom-4 -mx-6 mt-3 flex min-h-16 items-center justify-between gap-3 bg-[hsl(var(--ui-panel)/0.92)] px-6 py-2 backdrop-blur-xl">
        <p id={labelId} className="type-footnote text-ui-label-2">
          {colorable ? 'Couleur du papier' : 'Ce papier existe en blanc.'}
        </p>
        {colorable ? (
          <div role="radiogroup" aria-labelledby={labelId} className="flex gap-1">
            {PAPER_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={color === c.id}
                onClick={() => pickColor(c.id)}
                className={cn(
                  'flex min-h-11 items-center gap-1.5 rounded-xl px-2 type-footnote outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                  color === c.id ? 'bg-ui-fill/15 font-semibold text-ui-label' : 'text-ui-label-2'
                )}
              >
                <span
                  className={cn(
                    'h-6 w-6 rounded-full shadow-[inset_0_0_0_1px_rgb(128_128_128/0.5)]',
                    color === c.id && 'ring-2 ring-brand-500 ring-offset-2 ring-offset-[hsl(var(--ui-panel))]'
                  )}
                  style={{ background: c.swatch }}
                />
                {c.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default PaperPicker;
