import React, { useRef } from 'react';
import { PAGE_H, PAGE_W } from '../lib/pageDimensions';
import { MAX_SIZE, MIN_SIZE, editWordBox, scaleWordBox } from '../lib/handwritingLayout';
import { isPalmTouch, isPenSessionActive } from '../lib/pointerInput';
import { inkOn } from '../lib/paper';
import { TEXT_FONTS } from './TextBoxToolbar';

const DRAG_SLOP = 4;

/** Suit un seul pointeur jusqu'à sa levée ; `begin` n'est appelé qu'au premier vrai déplacement. */
const track = (e, { begin, move, end }) => {
  const id = e.pointerId;
  const from = { x: e.clientX, y: e.clientY };
  let moved = false;
  const onMove = (ev) => {
    if (ev.pointerId !== id) return;
    const dx = ev.clientX - from.x;
    const dy = ev.clientY - from.y;
    if (!moved && Math.hypot(dx, dy) < DRAG_SLOP) return;
    if (!moved) begin();
    moved = true;
    move(dx, dy);
  };
  const done = (ev) => {
    if (ev.pointerId !== id) return;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', done);
    window.removeEventListener('pointercancel', done);
    end(moved);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', done);
  window.addEventListener('pointercancel', done);
};

const TextBox = ({
  box,
  tool,
  editing,
  selected,
  onEdit,
  onBlur,
  onChange,
  onSelect,
  onDragStart,
  onPointerActive,
  dark = false,
}) => {
  const busy = useRef(false);
  const interactionScale = (box.scale || 1) * (box.zoom || 1);
  const canEdit = tool === 'text';
  // Sélectionnée, la zone se déplace avec n'importe quel outil (sauf gomme et lasso, qui ont leur geste).
  const showChrome = editing || (selected && tool !== 'eraser' && tool !== 'lasso');
  const font = TEXT_FONTS.find((f) => f.id === box.fontFamily) || TEXT_FONTS[0];
  const words = box.words;

  const grab = (e, move) => {
    if (busy.current || e.button > 0 || isPalmTouch(e) || (e.pointerType === 'touch' && isPenSessionActive())) return;
    e.preventDefault();
    e.stopPropagation();
    busy.current = true;
    const { pointerType } = e;
    onPointerActive?.(true, pointerType);
    track(e, {
      begin: () => onDragStart?.(),
      move,
      end: () => {
        busy.current = false;
        onPointerActive?.(false, pointerType);
      },
    });
  };

  const startDrag = (e) => {
    if (!showChrome) return;
    const { x, y } = box;
    grab(e, (dx, dy) =>
      onChange({
        x: Math.min(PAGE_W - 20, Math.max(0, x + dx / interactionScale)),
        y: Math.min(PAGE_H - 20, Math.max(0, y + dy / interactionScale)),
      })
    );
  };

  const startResize = (e) => {
    const start = { ...box };
    const startW = box.width || 200;
    const startSize = box.size || 16;
    grab(e, (dxScreen) => {
      const dx = dxScreen / interactionScale;
      if (start.words) {
        onChange(scaleWordBox(start, Math.min((PAGE_W - start.x) / startW, Math.max(20, startW + dx) / startW)));
        return;
      }
      onChange({
        width: Math.max(60, startW + dx),
        size: Math.max(MIN_SIZE, Math.min(MAX_SIZE, startSize + dx * 0.04)),
      });
    });
  };

  // Poignée d'environ 44 px à l'écran, quel que soit le zoom.
  const hit = 44 / (interactionScale || 1);

  const width = box.width || Math.max(80, (box.text?.length || 0) * (box.size * 0.55) + 8);

  const lineH = (box.size || 16) * 1.4;
  const lines = Math.max(1, (box.text || '').split('\n').length);
  const minH = Math.max(lineH, lines * lineH);

  return (
    <div
      // Au lasso, un contour peut partir d'un texte : la page reçoit le geste.
      // Non sélectionnée hors de l'outil Texte, la zone laisse écrire et défiler : un appui la sélectionne (PageSheet).
      className={`absolute ${tool !== 'lasso' && (canEdit || showChrome) ? 'pointer-events-auto' : 'pointer-events-none'}`}
      data-text-grab={showChrome ? '' : undefined}
      style={{
        left: box.x,
        top: box.y,
        width: words ? box.width : Math.min(width, PAGE_W - box.x - 8),
        minHeight: words ? box.height : minH,
        touchAction: showChrome ? 'none' : undefined,
      }}
      onPointerDown={(e) => {
        if (canEdit) {
          e.stopPropagation();
          e.preventDefault();
          onSelect?.();
        }
        if (showChrome && !editing) startDrag(e);
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {editing ? (
        <textarea
          autoFocus
          value={box.text}
          wrap={box.nowrap ? 'off' : undefined}
          rows={box.nowrap ? lines : undefined}
          onChange={(e) =>
            onChange(
              words
                ? editWordBox(box, e.target.value)
                : { text: e.target.value, width: Math.max(80, e.target.scrollWidth) }
            )
          }
          onBlur={onBlur}
          onKeyDown={(e) => e.key === 'Escape' && onBlur()}
          className={`bg-transparent outline-none resize-none w-full border-b border-brand-500/60 ${box.nowrap ? 'whitespace-pre' : ''}`}
          style={{
            color: inkOn(box.color, dark),
            fontSize: box.size,
            fontFamily: font.family,
            lineHeight: 1.35,
            minHeight: box.size * 1.4,
          }}
        />
      ) : (
        <div
          onDoubleClick={() => tool === 'text' && onEdit?.()}
          className={`${words ? '' : `${box.nowrap ? 'whitespace-pre' : 'whitespace-pre-wrap'} leading-snug`} relative ${
            showChrome ? 'outline outline-1 outline-brand-400/70 outline-offset-2' : ''
          }`}
          style={{
            color: inkOn(box.color, dark),
            fontSize: box.size,
            fontFamily: font.family,
            cursor: showChrome ? 'grab' : 'default',
            background: 'transparent',
            height: words ? box.height : undefined,
          }}
        >
          {words ? (
            <svg width={box.width} height={box.height} className="block overflow-visible select-none" aria-label={box.text}>
              {words.map((w, i) => (
                <text
                  // eslint-disable-next-line react/no-array-index-key
                  key={i}
                  x={w.dx}
                  y={w.by}
                  fill={inkOn(w.color, dark)}
                  fontSize={w.size}
                  textLength={w.fit ? w.w : undefined}
                  lengthAdjust={w.fit ? 'spacingAndGlyphs' : undefined}
                >
                  {w.t}
                </text>
              ))}
            </svg>
          ) : (
            box.text
          )}
          {showChrome && (
            <div
              onPointerDown={startResize}
              className="absolute flex items-center justify-center cursor-se-resize z-10 pointer-events-auto"
              style={{ width: hit, height: hit, right: -hit / 2, bottom: -hit / 2, touchAction: 'none' }}
              role="slider"
              aria-label="Redimensionner"
              aria-valuenow={Math.round(box.size || 16)}
            >
              <span
                className="rounded-full bg-brand-600 border border-white shadow"
                style={{ width: hit * 0.32, height: hit * 0.32 }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default TextBox;
