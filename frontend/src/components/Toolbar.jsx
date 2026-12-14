import React, { useState } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import * as SliderPrimitive from '@radix-ui/react-slider';
import { motion } from 'framer-motion';
import { Eraser, Highlighter, Pen, Ruler, Type } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PRESS_SCALE, SPRING_PRESS } from '@/lib/motion';
import { paletteForTool, THICKNESS_RANGE } from '../lib/toolFavorites';
import IconButton from './ui/icon-button';
import { Menu, MenuContent, MenuHeader, MenuItem, MenuTrigger } from './ui/menu';

/** Les outils, dans l'ordre de GoodNotes (spec section 4). */
const TOOLS = [
  { id: 'pen', label: 'Stylo', icon: Pen },
  { id: 'eraser', label: 'Gomme', icon: Eraser },
  { id: 'highlighter', label: 'Surligneur', icon: Highlighter },
  { id: 'text', label: 'Texte', icon: Type },
];

const INSTRUMENTS = [
  { kind: 'ruler', size: 30, label: 'Règle 30 cm' },
  { kind: 'ruler', size: 10, label: 'Règle 10 cm' },
  { kind: 'setSquare', size: 10, label: 'Équerre 10 cm' },
];

/** La zone des favoris garde toujours la place de 6 éléments de 44 px. */
const FAVORITES_SLOTS = 6;

const pressable = { whileTap: { scale: PRESS_SCALE }, transition: SPRING_PRESS };

const popoverClass =
  'material-panel z-50 rounded-2xl p-3 text-ui-label outline-none origin-[--radix-popover-content-transform-origin] ' +
  'duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 ' +
  'data-[state=closed]:fade-out-0 data-[state=open]:zoom-in-90 data-[state=closed]:zoom-out-95 motion-reduce:data-[state=open]:zoom-in-100';

/**
 * Un favori : un tap le sélectionne ; un second tap sur le favori déjà
 * sélectionné ouvre son réglage (palette ou curseur), ancré sur lui.
 */
const FavoriteSlot = ({ label, selected, onSelect, children, panel }) => {
  const [open, setOpen] = useState(false);
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Anchor asChild>
        <motion.button
          type="button"
          {...pressable}
          aria-label={label}
          aria-pressed={selected}
          onClick={() => (selected ? setOpen(true) : onSelect())}
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
            selected && 'bg-brand-500/15 dark:bg-brand-400/20'
          )}
        >
          {children}
        </motion.button>
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content side="bottom" sideOffset={8} collisionPadding={12} className={popoverClass}>
          {panel(() => setOpen(false))}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
};

/** Pastille de couleur de 28 px (blanc : liseré pour rester visible). */
const Swatch = ({ color, selected, size = 28 }) => (
  <span
    className={cn(
      // Liseré : sombre en clair, clair en sombre (l'encre noire reste visible sur la barre sombre).
      'block rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.14)] dark:shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.35)]',
      selected && 'ring-2 ring-brand-500 ring-offset-2 ring-offset-[hsl(var(--ui-bar))]'
    )}
    style={{ width: size, height: size, background: color }}
  />
);

/** Aperçu d'une épaisseur : un point (stylo), une bande de la couleur du surligneur, un cercle (gomme). */
const ThicknessDot = ({ tool, value, color }) => {
  const { min, max } = THICKNESS_RANGE[tool];
  // Racine carrée : les petites épaisseurs, les plus utilisées, restent distinctes.
  const ratio = Math.sqrt(Math.max(0, (value - min) / (max - min)));
  if (tool === 'eraser') {
    const d = Math.round(8 + ratio * 16);
    return (
      <span
        className="block rounded-full border-2 border-ui-label-2 bg-ui-surface"
        style={{ width: d, height: d }}
      />
    );
  }
  if (tool === 'highlighter') {
    const h = Math.round(4 + ratio * 12);
    return <span className="block w-6 rounded-[3px] opacity-80" style={{ height: h, background: color }} />;
  }
  // Couleur du texte de l'interface : reste visible quelle que soit l'encre (noire en sombre, blanche en clair).
  const d = Math.round(4 + ratio * 16);
  return <span className="block rounded-full bg-ui-label" style={{ width: d, height: d }} />;
};

const formatThickness = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1)).replace('.', ',');

const ThicknessPanel = ({ tool, value, onChange }) => {
  const { min, max, step } = THICKNESS_RANGE[tool];
  return (
    <div className="w-60">
      <div className="mb-3 flex items-baseline justify-between">
        <p className="type-footnote font-semibold">
          {tool === 'eraser' ? 'Taille de la gomme' : 'Épaisseur'}
        </p>
        <span className="type-footnote tabular-nums text-ui-label-2">{formatThickness(value)}</span>
      </div>
      <SliderPrimitive.Root
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={([v]) => onChange(v)}
        className="relative flex h-11 w-full touch-none select-none items-center"
        aria-label={tool === 'eraser' ? 'Taille de la gomme' : 'Épaisseur'}
      >
        <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-ui-fill/25">
          <SliderPrimitive.Range className="absolute h-full bg-brand-600" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb className="block h-7 w-7 rounded-full bg-white shadow-[0_1px_4px_rgb(0_0_0/0.3),0_0_0_0.5px_rgb(0_0_0/0.1)] outline-none focus-visible:ring-2 focus-visible:ring-brand-500" />
      </SliderPrimitive.Root>
    </div>
  );
};

const PalettePanel = ({ tool, value, onPick }) => {
  const palette = paletteForTool(tool);
  return (
    <div className="w-[13.5rem]">
      <p className="mb-2 px-1 type-footnote font-semibold">Couleur du favori</p>
      <div className="grid grid-cols-5 gap-0.5" role="radiogroup" aria-label="Palette">
        {palette.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={c.toLowerCase() === value.toLowerCase()}
            aria-label={`Couleur ${c}`}
            onClick={() => onPick(c)}
            className="flex h-10 w-10 items-center justify-center rounded-xl outline-none active:bg-ui-fill/15 focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <Swatch color={c} size={26} selected={c.toLowerCase() === value.toLowerCase()} />
          </button>
        ))}
      </div>
    </div>
  );
};

/**
 * Barre d'outils de l'écran d'écriture (spec section 4) : les outils, puis
 * les favoris de l'outil actif dans une zone de largeur fixe (rien ne bouge
 * quand on change d'outil).
 */
const Toolbar = ({
  tool,
  setTool,
  colorFavorites,
  thicknessFavorites,
  onSelectColor,
  onReplaceColor,
  onSelectThickness,
  onSetThickness,
  onAddInstrument,
  instrumentsActive,
}) => {
  const colorEntry = colorFavorites[tool];
  const thicknessEntry = thicknessFavorites[tool];
  const activeColor = colorEntry
    ? colorEntry.favorites[colorEntry.selected]
    : colorFavorites.pen.favorites[colorFavorites.pen.selected];

  const slots = [];
  if (colorEntry) {
    colorEntry.favorites.forEach((c, i) =>
      slots.push(
        <FavoriteSlot
          key={`c${i}`}
          label={`Couleur ${i + 1}`}
          selected={colorEntry.selected === i}
          onSelect={() => onSelectColor(tool, i)}
          panel={(close) => (
            <PalettePanel
              tool={tool}
              value={c}
              onPick={(next) => {
                onReplaceColor(tool, i, next);
                close();
              }}
            />
          )}
        >
          <Swatch color={c} />
        </FavoriteSlot>
      )
    );
  }
  if (thicknessEntry) {
    thicknessEntry.favorites.forEach((v, i) =>
      slots.push(
        <FavoriteSlot
          key={`t${i}`}
          label={tool === 'eraser' ? `Taille ${i + 1}` : `Épaisseur ${i + 1}`}
          selected={thicknessEntry.selected === i}
          onSelect={() => onSelectThickness(tool, i)}
          panel={() => (
            <ThicknessPanel tool={tool} value={v} onChange={(next) => onSetThickness(tool, i, next)} />
          )}
        >
          <ThicknessDot tool={tool} value={v} color={activeColor} />
        </FavoriteSlot>
      )
    );
  }

  return (
    <div className="flex min-w-0 items-center" role="toolbar" aria-label="Outils d'écriture">
      <div className="flex shrink-0 items-center gap-0.5">
        {TOOLS.map((t) => (
          <IconButton
            key={t.id}
            icon={t.icon}
            size="tool"
            label={t.label}
            active={tool === t.id}
            onClick={() => setTool(t.id)}
          />
        ))}
        <Menu>
          <MenuTrigger asChild>
            <IconButton icon={Ruler} size="tool" label="Instruments de géométrie" active={instrumentsActive} />
          </MenuTrigger>
          <MenuContent align="center" className="w-[15rem]">
            <MenuHeader>Dimensions réelles (A4)</MenuHeader>
            {INSTRUMENTS.map((inst) => (
              <MenuItem key={inst.label} onSelect={() => onAddInstrument(inst.kind, inst.size)}>
                {inst.label}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      </div>
      <span className="mx-1.5 h-6 w-px shrink-0 bg-ui-separator" aria-hidden="true" />
      <div
        className="flex shrink-0 items-center gap-0"
        style={{ width: FAVORITES_SLOTS * 44 }}
        aria-label="Favoris de l'outil"
      >
        {slots}
      </div>
    </div>
  );
};

export default Toolbar;
