import React, { useEffect, useRef, useState } from 'react';
import { PEN_COLORS } from '../mock/mock';
import { MAX_SIZE, scaleWordBox } from '../lib/handwritingLayout';
import { recolorText } from '../lib/lasso';
import { readRecentFontIds, recordFontUse, sortFontsByRecent } from '../lib/textFontRecent';

// Seule Baltime (Khurasan Studio) est libre pour usage commercial : voir public/fonts/Baltime-LICENSE.txt.
export const TEXT_FONTS = [
  { id: 'sans', label: 'Sans', family: 'Inter, system-ui, -apple-system, sans-serif' },
  { id: 'serif', label: 'Serif', family: 'Georgia, "Times New Roman", serif' },
  { id: 'mono', label: 'Mono', family: 'ui-monospace, "SF Mono", monospace' },
  { id: 'hand', label: 'Écriture', family: '"Segoe Print", "Comic Sans MS", cursive' },
  { id: 'baltime', label: 'Baltime', family: 'Baltime, Georgia, serif' },
];

const FontPicker = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const [order, setOrder] = useState(TEXT_FONTS);
  const wrapRef = useRef(null);
  const current = TEXT_FONTS.find((f) => f.id === value) || TEXT_FONTS[0];

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const toggle = () => {
    if (!open) setOrder(sortFontsByRecent(TEXT_FONTS, readRecentFontIds()));
    setOpen((o) => !o);
  };

  const choose = (id) => {
    recordFontUse(id);
    onChange({ fontFamily: id });
    setOpen(false);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Police"
        className="text-[10px] h-6 rounded border border-slate-200 dark:border-chrome-700 bg-transparent px-1 max-w-[96px] truncate"
        style={{ fontFamily: current.family }}
      >
        {current.label}
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label="Polices"
          className="absolute left-0 top-7 z-50 w-56 max-h-72 overflow-y-auto rounded-lg bg-white dark:bg-chrome-900 shadow-lg border border-slate-200 dark:border-chrome-700 py-1"
        >
          {order.map((f) => (
            <li key={f.id} role="option" aria-selected={f.id === current.id}>
              <button
                type="button"
                data-id={f.id}
                onClick={() => choose(f.id)}
                className={`w-full flex items-baseline gap-2 px-2 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-chrome-800 ${
                  f.id === current.id ? 'bg-slate-100 dark:bg-chrome-800' : ''
                }`}
              >
                <span className="text-base leading-none w-8 shrink-0" style={{ fontFamily: f.family }}>
                  Aa
                </span>
                <span className="text-sm truncate" style={{ fontFamily: f.family }}>
                  Bonjour le monde
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const TextBoxToolbar = ({ box, onChange, scale = 1 }) => {
  const font = TEXT_FONTS.find((f) => f.id === box.fontFamily) || TEXT_FONTS[0];

  return (
    <div
      className="absolute z-40 flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-chrome-900 shadow-lg border border-slate-200 dark:border-chrome-700 pointer-events-auto"
      style={{
        left: box.x * scale,
        top: Math.max(0, box.y * scale - 36),
        transform: 'translateX(-4px)',
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <FontPicker value={box.fontFamily || 'sans'} onChange={onChange} />
      <input
        type="number"
        min={8}
        max={MAX_SIZE}
        value={Math.round(box.size || 16)}
        onChange={(e) => {
          const size = Math.max(8, Math.min(MAX_SIZE, Number(e.target.value) || 16));
          onChange(box.words ? scaleWordBox(box, size / box.size) : { size });
        }}
        className="w-10 h-6 text-[10px] text-center rounded border border-slate-200 dark:border-chrome-700 bg-transparent"
        aria-label="Taille"
      />
      <div className="flex gap-0.5">
        {PEN_COLORS.slice(0, 6).map((c) => (
          <button
            key={c}
            onClick={() => onChange(recolorText(box, c))}
            className={`w-4 h-4 rounded-full border shrink-0 ${
              box.color === c ? 'border-brand-600 ring-1 ring-brand-400' : 'border-slate-300'
            }`}
            style={{ background: c }}
            aria-label={`Couleur ${c}`}
          />
        ))}
      </div>
      <span className="text-[9px] text-slate-400 hidden sm:inline" style={{ fontFamily: font.family }}>
        Aa
      </span>
    </div>
  );
};

export default TextBoxToolbar;
