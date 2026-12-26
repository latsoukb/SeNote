import React, { useRef } from 'react';
import { motion } from 'framer-motion';
import { Camera, EyeOff, Eye, Image as ImageIcon, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PRESS_SCALE, SPRING_PRESS } from '@/lib/motion';
import { STICKERS, svgToDataUrl } from '../../lib/stickers';
import BottomSheet from '../ui/bottom-sheet';
import Icon from '../ui/icon';

const Tile = ({ icon, label, onClick, disabled }) => (
  <motion.button
    type="button"
    onClick={onClick}
    disabled={disabled}
    whileTap={{ scale: PRESS_SCALE }}
    transition={SPRING_PRESS}
    className="flex min-h-[4.5rem] flex-1 select-none flex-col items-center justify-center gap-1.5 rounded-2xl bg-ui-fill/10 px-3 py-3 type-footnote font-semibold text-ui-label outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-40"
  >
    <Icon icon={icon} size="tool" />
    {label}
  </motion.button>
);

const Title = ({ children }) => <h3 className="px-1 pb-2 pt-4 type-footnote font-semibold uppercase tracking-wide text-ui-label-2">{children}</h3>;

const Segmented = ({ value, onChange, options, label }) => (
  <div role="radiogroup" aria-label={label} className="inline-flex rounded-full bg-ui-fill/15 p-0.5">
    {options.map((o) => {
      const on = value === o.id;
      return (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={on}
          onClick={() => onChange(o.id)}
          className={cn(
            'min-h-10 select-none rounded-full px-4 type-footnote font-semibold outline-none transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-brand-500',
            on ? 'bg-[hsl(var(--ui-surface))] text-ui-label shadow-[0_1px_3px_rgb(0_0_0/0.18)]' : 'text-ui-label-2'
          )}
        >
          {o.label}
        </button>
      );
    })}
  </div>
);

/**
 * « Insérer » (Notes+) : photo, appareil photo, stickers, cache de révision et marge.
 * Les actions viennent de l'éditeur ; cette feuille ne garde aucun état de page.
 */
const InsertSheet = ({ open, onClose, page, actions }) => {
  const libraryRef = useRef(null);
  const cameraRef = useRef(null);
  const masks = page?.masks || [];
  const margin = page?.margin || 'none';
  const pick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      onClose();
      actions.addImageFile(file);
    }
  };

  return (
    <BottomSheet open={open} onOpenChange={(o) => !o && onClose()} title="Insérer" description="Sur la page ouverte.">
      <input ref={libraryRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pick} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pick} />
      <div className="pb-3">
        <Title>Image</Title>
        <div className="flex gap-2">
          <Tile icon={ImageIcon} label="Photothèque" onClick={() => libraryRef.current?.click()} />
          <Tile icon={Camera} label="Appareil photo" onClick={() => cameraRef.current?.click()} />
        </div>

        <Title>Stickers</Title>
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
          {STICKERS.map((s) => (
            <motion.button
              key={s.id}
              type="button"
              aria-label={s.label}
              whileTap={{ scale: PRESS_SCALE }}
              transition={SPRING_PRESS}
              onClick={() => {
                onClose();
                actions.addSticker(s);
              }}
              className="flex aspect-square min-h-14 items-center justify-center rounded-2xl bg-ui-fill/10 p-2 outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <img src={svgToDataUrl(s.svg)} alt="" draggable={false} className="h-full w-full object-contain" />
            </motion.button>
          ))}
        </div>

        <Title>Réviser</Title>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Tile
            icon={Plus}
            label="Ajouter un cache"
            onClick={() => {
              onClose();
              actions.addMask();
            }}
          />
          <Tile icon={EyeOff} label="Tout masquer" disabled={!masks.length} onClick={() => actions.setMasks(true)} />
          <Tile icon={Eye} label="Tout révéler" disabled={!masks.length} onClick={() => actions.setMasks(false)} />
          <Tile
            icon={Trash2}
            label="Tout supprimer"
            disabled={!masks.length}
            onClick={() => {
              onClose();
              actions.removeMasks();
            }}
          />
        </div>
        <p className="px-1 pt-2 type-footnote text-ui-label-2">Pose un cache sur une réponse, puis touche-le pour le lever ou le remettre. Les boutons au-dessus du cache le suppriment ; Annuler le ramène.</p>

        <Title>Marge</Title>
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <Segmented
            label="Marge de la page"
            value={margin}
            onChange={(v) => actions.setMargin(v === 'none' ? null : v, false)}
            options={[
              { id: 'none', label: 'Aucune' },
              { id: 'left', label: 'Gauche' },
              { id: 'right', label: 'Droite' },
            ]}
          />
          <button
            type="button"
            onClick={() => actions.setMargin(page?.margin || 'right', true)}
            className="min-h-11 rounded-full px-3 type-footnote font-semibold text-brand-600 outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            Appliquer à tout le cahier
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};

export default InsertSheet;
