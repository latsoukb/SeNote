import React, { createContext, useEffect, useRef, useState } from 'react';
import { Copy, Palette, ScanText, Trash2 } from 'lucide-react';
import { PEN_COLORS } from '../mock/mock';
import { PAGE_H, PAGE_W } from '../lib/pageDimensions';
import { isPalmTouch, isPenSessionActive } from '../lib/pointerInput';
import { capture } from '../lib/pointer';

/** `onTranscribe(pageId, ids, dataDePage)` quand la transcription est disponible, sinon null. */
export const LassoContext = createContext({ onTranscribe: null });

const SLOP = 6;
const PAD = 8;
const MIN_TOUCH = 44;
/** Sous cette hauteur à l'écran, le menu (sous les barres) passe sous la sélection. */
const TOP_CLEARANCE = 190;

/** Parts égales de la rangée : le libellé est tronqué plutôt que de dépasser du menu. */
const Action = ({ icon: Icon, label, onClick, danger, expanded }) => (
  <button
    type="button"
    onClick={onClick}
    aria-expanded={expanded}
    aria-label={label}
    className={`flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-medium outline-none transition-transform duration-100 active:scale-[0.96] active:bg-ui-fill/20 focus-visible:ring-2 focus-visible:ring-brand-500 ${danger ? 'text-red-600' : 'text-ui-label'}`}
  >
    <Icon size={18} aria-hidden="true" />
    <span className="block max-w-full truncate leading-tight">{label}</span>
  </button>
);

/**
 * Cadre de la sélection : glisser dedans la déplace (doigt ou stylet), un appui ouvre les options.
 * `cancelRef` reçoit de quoi abandonner le glissement (pincement à deux doigts).
 */
const LassoSelection = ({ bounds, scale, colorable, onDragStart, onDrag, onDrop, onCopy, onDelete, onColor, onTranscribe, cancelRef }) => {
  const drag = useRef(null);
  const [menu, setMenu] = useState(null); // null | { below }
  const [colors, setColors] = useState(false);
  const [pressed, setPressed] = useState(false);

  const stop = (commit) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setPressed(false);
    onDrop(commit && d.moved ? d.last : null, d.pointerType);
  };
  if (cancelRef) cancelRef.current = () => stop(false);
  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => () => stopRef.current(false), []);

  const down = (e) => {
    if (drag.current || isPalmTouch(e) || (e.pointerType === 'touch' && isPenSessionActive()) || e.button > 0) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      capture(e.currentTarget, e.pointerId);
    } catch {
      /* pointeur déjà levé */
    }
    drag.current = { id: e.pointerId, pointerType: e.pointerType, x: e.clientX, y: e.clientY, moved: false, last: null };
    setPressed(true);
    onDragStart(e.pointerType);
  };

  const move = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < SLOP) return;
    if (!d.moved) {
      d.moved = true;
      setMenu(null);
      setColors(false);
    }
    // Pixels écran → unités de page, quelle que soit l'échelle appliquée par la vue.
    const k = e.currentTarget.offsetWidth ? e.currentTarget.getBoundingClientRect().width / e.currentTarget.offsetWidth : 1;
    d.last = { dx: (e.clientX - d.x) / (scale * (k || 1)), dy: (e.clientY - d.y) / (scale * (k || 1)) };
    onDrag(d.last);
  };

  const up = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    e.stopPropagation();
    if (!d.moved) {
      const below = e.currentTarget.getBoundingClientRect().top < TOP_CLEARANCE;
      setColors(false);
      setMenu((m) => (m ? null : { below }));
    }
    stop(true);
  };

  const w = Math.max(MIN_TOUCH, (bounds.w + PAD * 2) * scale);
  const h = Math.max(MIN_TOUCH, (bounds.h + PAD * 2) * scale);
  const left = (bounds.x + bounds.w / 2) * scale - w / 2;
  const top = (bounds.y + bounds.h / 2) * scale - h / 2;
  const pageW = PAGE_W * scale;
  const pageH = PAGE_H * scale;
  // Le menu ne dépasse jamais la page, même sur petit écran.
  const menuW = Math.min(320, Math.max(200, pageW - 8));
  const menuH = colors ? 116 : 60;
  const center = Math.min(Math.max(left + w / 2, menuW / 2 + 4), Math.max(menuW / 2 + 4, pageW - menuW / 2 - 4));
  let menuTop = menu?.below || top - menuH - 8 < 4 ? top + h + 8 : top - menuH - 8;
  if (menuTop + menuH > pageH - 4) menuTop = Math.max(4, top - menuH - 8);

  return (
    <>
      <div
        data-lasso-box
        role="button"
        tabIndex={0}
        aria-label="Sélection : glisser pour déplacer, appuyer pour les options"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => stop(false)}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setMenu((m) => (m ? null : { below: false }));
          }
        }}
        className={`absolute cursor-move touch-none select-none rounded-lg border-2 border-dashed border-brand-600 outline-none ${pressed ? 'bg-brand-500/15' : 'bg-brand-500/5'}`}
        style={{ left, top, width: w, height: h, zIndex: 35 }}
      />
      {menu ? (
        <div
          role="toolbar"
          aria-label="Options de la sélection"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="material-panel absolute flex -translate-x-1/2 flex-col items-center gap-1 rounded-2xl p-1.5 shadow-lg duration-150 animate-in fade-in-0 zoom-in-95 motion-reduce:zoom-in-100"
          style={{ left: center, top: menuTop, zIndex: 36, width: menuW, touchAction: 'none' }}
        >
          <div className="flex w-full gap-0.5">
            {onTranscribe ? <Action icon={ScanText} label="Transcrire" onClick={onTranscribe} /> : null}
            <Action icon={Copy} label="Copier" onClick={onCopy} />
            {colorable ? <Action icon={Palette} label="Couleur" expanded={colors} onClick={() => setColors((v) => !v)} /> : null}
            <Action icon={Trash2} label="Supprimer" danger onClick={onDelete} />
          </div>
          {colors && colorable ? (
            <div className="flex flex-wrap justify-center" role="group" aria-label="Couleurs">
              {PEN_COLORS.slice(0, 6).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Couleur ${c}`}
                  onClick={() => onColor(c)}
                  className="flex h-11 w-10 items-center justify-center rounded-full outline-none active:scale-90 focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <span className="h-7 w-7 rounded-full ring-1 ring-black/20" style={{ background: c }} />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
};

export default LassoSelection;
