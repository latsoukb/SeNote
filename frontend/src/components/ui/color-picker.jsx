import React, { useEffect, useRef, useState } from 'react';
import * as SliderPrimitive from '@radix-ui/react-slider';
import { hexToHsv, hsvToHex, normalizeHex } from '../../lib/color';
import { capture } from '../../lib/pointer';

const clamp = (v) => Math.min(1, Math.max(0, v));
const HUES = 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)';

/**
 * Sélecteur de couleur libre : surface saturation / luminosité, teinte, code hexadécimal.
 * (Le sélecteur natif `type="color"` n'est pas fiable dans la WebView Android.)
 * `onChange(hex)` suit le doigt en direct.
 */
const ColorPicker = ({ value, onChange }) => {
  const [hsv, setHsv] = useState(() => hexToHsv(value));
  const [text, setText] = useState(() => normalizeHex(value) || '#000000');
  const last = useRef(normalizeHex(value));
  const area = useRef(null);

  // La couleur vient d'ailleurs (autre pastille) : on suit, sans perdre la teinte d'un noir ou d'un gris.
  useEffect(() => {
    const hex = normalizeHex(value);
    if (!hex || hex === last.current) return;
    last.current = hex;
    setHsv(hexToHsv(hex));
    setText(hex);
  }, [value]);

  const apply = (next) => {
    const hex = hsvToHex(next);
    last.current = hex;
    setHsv(next);
    setText(hex);
    onChange(hex);
  };

  const pick = (e) => {
    const r = area.current.getBoundingClientRect();
    if (!r.width || !r.height) return;
    apply({ ...hsv, s: clamp((e.clientX - r.left) / r.width), v: clamp(1 - (e.clientY - r.top) / r.height) });
  };

  const onKeyDown = (e) => {
    const step = { ArrowLeft: ['s', -0.05], ArrowRight: ['s', 0.05], ArrowDown: ['v', -0.05], ArrowUp: ['v', 0.05] }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation(); // dans un menu, les flèches ne doivent pas changer d'élément
    apply({ ...hsv, [step[0]]: clamp(hsv[step[0]] + step[1]) });
  };

  return (
    <div className="space-y-3">
      <div
        ref={area}
        role="slider"
        tabIndex={0}
        aria-label="Saturation et luminosité"
        aria-valuetext={`Saturation ${Math.round(hsv.s * 100)} %, luminosité ${Math.round(hsv.v * 100)} %`}
        aria-valuenow={Math.round(hsv.s * 100)}
        onPointerDown={(e) => {
          capture(e.currentTarget, e.pointerId);
          pick(e);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture?.(e.pointerId) && pick(e)}
        onKeyDown={onKeyDown}
        className="relative h-36 w-full cursor-crosshair touch-none rounded-xl shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.2)] outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        style={{ background: `linear-gradient(0deg,#000,transparent), linear-gradient(90deg,#fff,hsl(${hsv.h} 100% 50%))` }}
      >
        <span
          className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.35)]"
          style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hsvToHex(hsv) }}
        />
      </div>
      <SliderPrimitive.Root
        value={[Math.round(hsv.h)]}
        min={0}
        max={359}
        step={1}
        onValueChange={([h]) => apply({ ...hsv, h, s: hsv.s || 1, v: hsv.v || 1 })}
        className="relative flex h-9 w-full touch-none select-none items-center"
      >
        <SliderPrimitive.Track className="relative h-3 w-full grow rounded-full" style={{ background: HUES }} />
        <SliderPrimitive.Thumb
          aria-label="Teinte"
          className="block h-7 w-7 rounded-full border-2 border-white shadow-[0_1px_4px_rgb(0_0_0/0.4)] outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          style={{ background: `hsl(${hsv.h} 100% 50%)` }}
        />
      </SliderPrimitive.Root>
      <label className="flex items-center gap-2">
        <span
          className="h-9 w-9 shrink-0 rounded-lg shadow-[inset_0_0_0_1px_rgb(128_128_128/0.45)]"
          style={{ background: hsvToHex(hsv) }}
          aria-hidden="true"
        />
        <span className="sr-only">Code de la couleur</span>
        <input
          value={text}
          spellCheck={false}
          autoCapitalize="characters"
          maxLength={7}
          onChange={(e) => {
            setText(e.target.value);
            const hex = /^#?[0-9a-f]{6}$/i.test(e.target.value.trim()) && normalizeHex(e.target.value);
            if (hex) {
              last.current = hex;
              setHsv(hexToHsv(hex));
              onChange(hex);
            }
          }}
          onBlur={() => setText(hsvToHex(hsv))}
          onKeyDown={(e) => e.stopPropagation()}
          className="h-9 w-full min-w-0 rounded-lg bg-ui-fill/10 px-2.5 font-mono type-footnote text-ui-label outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        />
      </label>
    </div>
  );
};

export default ColorPicker;
