import React, { useState } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import * as SliderPrimitive from '@radix-ui/react-slider';
import { motion } from 'framer-motion';
import { Eraser, Highlighter, MousePointer2, Pen, Plus, Ruler, ScanText, Type } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PRESS_SCALE, SPRING_PRESS } from '@/lib/motion';
import { paletteForTool, THICKNESS_RANGE } from '../lib/toolFavorites';
import { hasSeenPressure, PEN_TYPES, savePenStyle, usePenStyle } from '../lib/penStyle';
import { variableStrokePath } from '../lib/inkOutline';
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
  { kind: 'setSquare', size: '45', label: 'Équerre 45°' },
  { kind: 'setSquare', size: '30-60', label: 'Équerre 30°/60°' },
  { kind: 'compass', size: null, label: 'Compas' },
  { kind: 'protractor', size: null, label: 'Rapporteur' },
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

/** Curseur commun aux panneaux (même allure que celui de l'épaisseur). */
const PanelSlider = ({ label, value, onChange, min = 0, max = 1, step = 0.05 }) => (
  <div>
    <p className="type-footnote font-semibold">{label}</p>
    <SliderPrimitive.Root
      value={[value]}
      min={min}
      max={max}
      step={step}
      onValueChange={([v]) => onChange(v)}
      className="relative flex h-11 w-full touch-none select-none items-center"
      aria-label={label}
    >
      <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-ui-fill/25">
        <SliderPrimitive.Range className="absolute h-full bg-brand-600" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb className="block h-7 w-7 rounded-full bg-white shadow-[0_1px_4px_rgb(0_0_0/0.3),0_0_0_0.5px_rgb(0_0_0/0.1)] outline-none focus-visible:ring-2 focus-visible:ring-brand-500" />
    </SliderPrimitive.Root>
  </div>
);

/** Boucles d'écriture pour l'aperçu, avec un signal qui imite une vraie main. */
const PREVIEW_POINTS = Array.from({ length: 90 }, (_, i) => {
  const u = i / 89;
  const a = 2 * Math.PI * 3 * u;
  return {
    x: 30 + 180 * u - 20 * Math.sin(a),
    y: 38 - 16 * Math.cos(a) + 3 * Math.sin(Math.PI * u),
    p: Math.round((0.55 + 0.38 * Math.sin(a + 1.2)) * 100) / 100,
  };
});

const PenPreview = ({ style, color, thickness }) => {
  const scale = 1.6; // l'aperçu est petit : on grossit un peu le trait
  const base = thickness * scale;
  const pen = style.type === 'bille' ? null : { type: style.type, ...style.settings[style.type] };
  const d = pen
    ? variableStrokePath({ type: 'pen', pen, thickness: base, points: PREVIEW_POINTS }, { live: true })
    : null;
  return (
    <svg viewBox="0 0 240 72" className="h-[4.5rem] w-full rounded-xl bg-white shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.12)]" aria-label="Aperçu du trait" role="img">
      {pen ? (
        <path d={d} fill={color} />
      ) : (
        <polyline
          points={PREVIEW_POINTS.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={color}
          strokeWidth={base * 0.675}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
};

/** Panneau Stylo (second tap) : type, aperçu en direct, réglages. */
const PenPanel = ({ color, thickness }) => {
  const style = usePenStyle();
  const settings = style.settings[style.type];
  const setSetting = (key, value) =>
    savePenStyle({ ...style, settings: { ...style.settings, [style.type]: { ...settings, [key]: value } } });
  return (
    <div className="w-72 space-y-3">
      <p className="type-footnote font-semibold">Stylo</p>
      <div role="radiogroup" aria-label="Type de stylo" className="grid grid-cols-3 gap-0.5 rounded-xl bg-ui-fill/15 p-0.5">
        {PEN_TYPES.map((t) => {
          const on = style.type === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => savePenStyle({ ...style, type: t.id })}
              className={cn(
                'h-9 rounded-[0.625rem] type-footnote outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                on ? 'bg-ui-surface font-semibold shadow-[0_1px_3px_rgb(0_0_0/0.15)]' : 'text-ui-label-2'
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <PenPreview style={style} color={color} thickness={thickness} />
      {settings ? (
        <>
          <PanelSlider label="Finesse de la pointe" value={settings.finesse} onChange={(v) => setSetting('finesse', v)} />
          <PanelSlider
            label="Sensibilité à la pression"
            value={settings.sensitivity}
            onChange={(v) => setSetting('sensitivity', v)}
          />
          {!hasSeenPressure() ? (
            <p className="type-caption text-ui-label-2">
              Ton stylet ne transmet pas la pression : l’effet suit la vitesse du trait.
            </p>
          ) : null}
        </>
      ) : (
        <p className="type-caption text-ui-label-2">Épaisseur constante, bouts ronds.</p>
      )}
    </div>
  );
};

/** Outil Stylo : un tap le sélectionne ; un second tap ouvre le panneau Stylo. */
const PenToolButton = ({ tool, setTool, color, thickness }) => {
  const [open, setOpen] = useState(false);
  const active = tool === 'pen';
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Anchor asChild>
        <IconButton
          icon={Pen}
          size="tool"
          label="Stylo"
          active={active}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => (active ? setOpen(true) : setTool('pen'))}
        />
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="bottom"
          sideOffset={8}
          collisionPadding={12}
          className={popoverClass}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <PenPanel color={color} thickness={thickness} />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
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
  onInsert,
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
    <div className="flex min-w-0 items-center overflow-x-auto thin-scroll" role="toolbar" aria-label="Outils d'écriture">
      <div className="flex shrink-0 items-center gap-0.5">
        {TOOLS.map((t) =>
          t.id === 'pen' ? (
            <PenToolButton
              key={t.id}
              tool={tool}
              setTool={setTool}
              color={colorFavorites.pen.favorites[colorFavorites.pen.selected]}
              thickness={thicknessFavorites.pen.favorites[thicknessFavorites.pen.selected]}
            />
          ) : (
          <IconButton
            key={t.id}
            icon={t.icon}
            size="tool"
            label={t.label}
            active={tool === t.id}
            onClick={() => setTool(t.id)}
          />
          )
        )}
        {onInsert ? (
          <>
            <IconButton icon={MousePointer2} size="tool" label="Objets : déplacer, redimensionner" active={tool === 'select'} onClick={() => setTool('select')} />
            <IconButton icon={ScanText} size="tool" label="Écriture en texte : entoure ce que tu as écrit" active={tool === 'convert'} onClick={() => setTool('convert')} />
            <IconButton icon={Plus} size="tool" label="Insérer : image, sticker, cache, marge" onClick={onInsert} />
          </>
        ) : null}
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
