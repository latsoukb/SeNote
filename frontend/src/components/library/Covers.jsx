import React from 'react';
import { Check, Plus, Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import { COVER_TEMPLATES } from '../../mock/mock';
import Icon from '../ui/icon';

/** Couleur d'une couverture : un modèle (`cover-blue`…) ou une couleur libre « #rrggbb ». */
export const coverColor = (coverId) =>
  /^#[0-9a-f]{6}$/i.test(coverId || '')
    ? coverId
    : (COVER_TEMPLATES.find((c) => c.id === coverId) || COVER_TEMPLATES[0]).color;

/** Ombre douce commune aux couvertures et aux chemises. */
const COVER_SHADOW = '0 1px 2px rgb(0 0 0 / 0.10), 0 10px 20px -10px rgb(0 0 0 / 0.40)';

/**
 * Couverture de cahier : mate, unie, sans texte (spec section 2).
 * Un dos discret à gauche et une ombre douce suffisent à en faire un objet.
 */
export const NotebookCover = ({ color, favorite = false, className }) => (
  <div
    className={cn(
      'relative aspect-[3/4] w-full overflow-hidden rounded-r-[7px] rounded-l-[3px]',
      className
    )}
    style={{ background: color, boxShadow: COVER_SHADOW }}
  >
    {/* Dos du cahier */}
    <div
      className="absolute inset-y-0 left-0 w-[8%]"
      style={{
        background:
          'linear-gradient(90deg, rgb(0 0 0 / 0.20), rgb(0 0 0 / 0.07) 70%, rgb(255 255 255 / 0.10))',
      }}
    />
    {/* Liseré pour les couvertures claires (Papier) sur fond clair */}
    <div className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.12)]" />
    {favorite ? (
      <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-white/95 text-amber-500 shadow-sm">
        <Icon icon={Star} size="menu" className="h-3.5 w-3.5" fill="currentColor" />
      </span>
    ) : null}
  </div>
);

/** Encre de l'icône : foncée sur une chemise claire, blanche sinon. */
const symbolInk = (color) => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color || '');
  if (!m) return 'rgb(255 255 255 / 0.92)';
  const [r, g, b] = m.slice(1).map((c) => parseInt(c, 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 168 ? 'rgb(0 0 0 / 0.62)' : 'rgb(255 255 255 / 0.92)';
};

/**
 * Dossier : une chemise à onglet de la même taille qu'une couverture de
 * cahier, mate, dans la couleur du dossier. Les feuilles qui dépassent
 * n'apparaissent que si le dossier contient au moins un cahier (`filled`).
 */
export const FolderCover = ({ color, symbol: Symbol = null, filled = false, className }) => (
  <div
    className={cn('relative aspect-[3/4] w-full', className)}
    // Les couleurs de dossier enregistrées sont vives : on les rend mates.
    style={{ filter: 'saturate(0.78) brightness(0.94)' }}
    aria-hidden="true"
  >
    {/* Dos de la chemise, avec son onglet */}
    <div
      className="absolute inset-x-0 bottom-0 top-[14%] rounded-[8px] rounded-tl-none"
      style={{ background: color, boxShadow: COVER_SHADOW }}
    >
      <div className="absolute inset-0 rounded-[inherit] bg-black/20" />
      <div
        className="absolute -top-[9%] left-0 h-[10%] w-[42%] rounded-t-[7px]"
        style={{ background: color }}
      >
        <div className="absolute inset-0 rounded-[inherit] bg-black/20" />
      </div>
    </div>
    {/* Feuilles rangées dans la chemise : seulement si le dossier n'est pas vide */}
    {filled ? (
      <>
        <div className="absolute inset-x-[7%] bottom-[6%] top-[21%] rounded-[4px] bg-white shadow-[0_0_0_0.5px_rgb(0_0_0/0.10)]" />
        <div className="absolute inset-x-[11%] bottom-[6%] top-[25%] rounded-[4px] bg-[#f4f4f6] shadow-[0_0_0_0.5px_rgb(0_0_0/0.08)]" />
      </>
    ) : null}
    {/* Rabat avant */}
    <div
      className="absolute inset-x-0 bottom-0 top-[32%] flex items-center justify-center rounded-[8px]"
      style={{ background: color, boxShadow: '0 -1px 0 rgb(255 255 255 / 0.18) inset' }}
    >
      {Symbol ? <Symbol className="h-auto w-[36%]" style={{ color: symbolInk(color) }} focusable="false" /> : null}
    </div>
  </div>
);

/** Carte « Nouveau » : même taille qu'une couverture, contour en pointillés. */
export const NewCover = ({ className }) => (
  <div
    className={cn(
      'flex aspect-[3/4] w-full items-center justify-center rounded-[7px] border-2 border-dashed border-ui-label-3/50 text-ui-label-2',
      className
    )}
  >
    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ui-fill/15">
      <Icon icon={Plus} size="tool" />
    </span>
  </div>
);

/** Coche de sélection posée sur une couverture (mode Sélectionner). */
export const SelectionCheck = ({ selected }) => (
  <span
    className={cn(
      'absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full shadow-md',
      selected ? 'bg-brand-600 text-white' : 'bg-white/90 ring-1 ring-black/15'
    )}
    aria-hidden="true"
  >
    {selected ? <Icon icon={Check} size="menu" /> : null}
  </span>
);
