import React, { useEffect, useRef } from 'react';
import { Check, Eye, EyeOff, Trash2 } from 'lucide-react';
import { PAGE_H, PAGE_W } from '../lib/pageDimensions';
import { usePageImageSrc } from '../lib/pageImages';
import { marginBand, moveObject, resizeObject } from '../lib/pageObjects';

/** Jeu toléré avant qu'un appui devienne un glissement : un stylet ou un doigt posé tremble. */
const TAP_SLOP = 12;

const frame = (scale) => ({
  position: 'absolute',
  inset: 0,
  width: PAGE_W,
  height: PAGE_H,
  transform: `scale(${scale})`,
  transformOrigin: 'top left',
  pointerEvents: 'none',
});

const PageImage = ({ image }) => {
  const src = usePageImageSrc(image.src);
  return (
    <img
      src={src || undefined}
      alt=""
      draggable={false}
      className="absolute select-none"
      style={{ left: image.x, top: image.y, width: image.w, height: image.h, objectFit: 'fill' }}
    />
  );
};

/** Sous l'encre : la marge (bande teintée) et les images. Rien d'interactif ici. */
export const PageUnderlay = ({ page, scale }) => {
  const band = marginBand(page?.margin);
  const images = page?.images || [];
  if (!band && !images.length) return null;
  return (
    <div style={frame(scale)} aria-hidden="true">
      {band ? (
        <div
          className="absolute"
          style={{
            left: band.x,
            top: 0,
            width: band.w,
            height: band.h,
            background: 'rgba(79,70,229,0.06)',
            [page.margin === 'left' ? 'borderRight' : 'borderLeft']: '2px solid rgba(79,70,229,0.28)',
          }}
        />
      ) : null}
      {images.map((im) => (
        <PageImage key={im.id} image={im} />
      ))}
    </div>
  );
};

/** Déplacement et redimensionnement au doigt ou au stylet, 1:1 avec le pointeur. */
const useGesture = (scale, onBegin) => {
  const live = useRef(null);
  return (e, kind, obj, apply, onTap) => {
    e.preventDefault();
    e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY, moved: false, began: false };
    live.current = start;
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return; // la paume posée à côté ne déplace rien
      const dx = (ev.clientX - start.x) / scale;
      const dy = (ev.clientY - start.y) / scale;
      if (!start.moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < TAP_SLOP) return;
      if (!start.began) {
        start.began = true;
        onBegin?.();
      }
      start.moved = true;
      apply(kind === 'resize' ? resizeObject(obj, dx, dy, obj.src != null) : moveObject(obj, dx, dy));
    };
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (!start.moved) onTap?.();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
};

const Chip = ({ label, onClick, children, className = '' }) => (
  <button
    type="button"
    aria-label={label}
    onPointerDown={(e) => e.stopPropagation()}
    onClick={onClick}
    className={`pointer-events-auto absolute flex h-11 w-11 items-center justify-center rounded-full bg-white text-slate-800 shadow-[0_2px_8px_rgb(0_0_0/0.28)] outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${className}`}
  >
    {children}
  </button>
);

/** Actions du cache touché, au-dessus de lui (dessous s'il est en haut de la page), à taille d'écran. */
const MaskBar = ({ mask, scale, onToggle, onRemove }) => {
  const covered = mask.hidden !== false;
  const below = mask.y * scale < 60;
  return (
    <div
      data-mask-bar
      className="absolute"
      style={{ left: mask.x + mask.w / 2, top: below ? mask.y + mask.h : mask.y, width: 0, height: 0 }}
    >
      <div style={{ transform: `scale(${1 / scale})`, transformOrigin: 'top left' }}>
        <div className={`absolute left-0 flex -translate-x-1/2 gap-2 ${below ? 'top-2' : 'bottom-2'}`}>
          <Chip label={covered ? 'Révéler ce cache' : 'Masquer ce cache'} onClick={onToggle} className="!static">
            {covered ? <Eye size={18} /> : <EyeOff size={18} />}
          </Chip>
          <Chip label="Supprimer ce cache" onClick={onRemove} className="!static">
            <Trash2 size={18} />
          </Chip>
        </div>
      </div>
    </div>
  );
};

/**
 * Au-dessus de l'encre : les caches de révision (un toucher les lève ou les remet, avec tous les outils, et
 * montre « Révéler / Masquer » et « Supprimer ») et, avec l'outil « Objets », la sélection, le déplacement,
 * le redimensionnement et la suppression des images et des caches.
 */
export const PageObjectsOverlay = ({ page, scale, tool, selectedId, onSelect, onChange, onBegin }) => {
  const images = page?.images || [];
  const masks = page?.masks || [];
  const objectsTool = tool === 'select';
  const gesture = useGesture(scale, onBegin);
  const activeMask = masks.find((m) => m.id === selectedId) || null;
  const activeId = activeMask?.id || null;

  // Toucher ailleurs (écrire, changer d'outil, un bouton) range les actions du cache.
  useEffect(() => {
    if (!activeId) return undefined;
    const away = (e) => {
      if (!e.target.closest?.(`[data-mask-id="${activeId}"], [data-mask-bar], [data-mask-handle]`)) onSelect(null);
    };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [activeId, onSelect]);

  if (!images.length && !masks.length) return null;

  const setImage = (id) => (next) => onChange({ images: images.map((i) => (i.id === id ? next : i)) });
  const setMask = (id) => (next) => onChange({ masks: masks.map((m) => (m.id === id ? next : m)) });
  const handle = scale * 22;
  // Chaque changement d'un cache peut être annulé.
  const toggleMask = (m) => {
    onBegin?.();
    onChange({ masks: masks.map((x) => (x.id === m.id ? { ...x, hidden: m.hidden === false } : x)) });
    onSelect(m.id);
  };
  const removeMask = (m) => {
    onBegin?.();
    onChange({ masks: masks.filter((x) => x.id !== m.id) });
    onSelect(null);
  };

  const selectionChrome = (o, kind, remove) => {
    const k = Math.max(1, 1 / scale);
    return (
      <div
        className="absolute pointer-events-none"
        style={{ left: o.x, top: o.y, width: o.w, height: o.h, outline: `${2 * k}px solid #2563eb`, outlineOffset: 0 }}
      >
        {remove ? (
          <div style={{ transform: `scale(${1 / scale})`, transformOrigin: 'top left', width: 0, height: 0 }}>
            <Chip label="Supprimer" onClick={remove} className="">
              <Trash2 size={18} />
            </Chip>
          </div>
        ) : null}
        <div
          data-mask-handle={kind === 'mask' ? '' : undefined}
          onPointerDown={(e) => gesture(e, 'resize', o, kind === 'image' ? setImage(o.id) : setMask(o.id))}
          className="pointer-events-auto absolute touch-none rounded-full border-2 border-white bg-blue-600 shadow-md"
          style={{ width: handle / scale, height: handle / scale, right: -handle / scale / 2, bottom: -handle / scale / 2 }}
          role="slider"
          aria-label="Redimensionner"
          aria-valuenow={Math.round(o.w)}
        />
      </div>
    );
  };

  return (
    <div style={{ ...frame(scale), zIndex: 25 }}>
      {objectsTool
        ? images.map((im) => (
            <div
              key={im.id}
              onPointerDown={(e) => {
                onSelect(im.id);
                gesture(e, 'move', im, setImage(im.id));
              }}
              className="pointer-events-auto absolute touch-none"
              style={{ left: im.x, top: im.y, width: im.w, height: im.h, cursor: 'move' }}
              role="button"
              aria-label="Image"
            />
          ))
        : null}
      {masks.map((m) => {
        const covered = m.hidden !== false;
        return (
          <div
            key={m.id}
            data-mask-id={m.id}
            role="button"
            tabIndex={0}
            aria-label={covered ? 'Cache : toucher pour révéler' : 'Cache révélé : toucher pour masquer'}
            aria-pressed={!covered}
            onPointerDown={(e) => {
              if (objectsTool) onSelect(m.id);
              gesture(e, 'move', m, setMask(m.id), () => toggleMask(m));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') toggleMask(m);
              if (e.key === 'Delete' || e.key === 'Backspace') removeMask(m);
            }}
            className="pointer-events-auto absolute touch-none select-none rounded-md"
            style={{
              left: m.x,
              top: m.y,
              width: m.w,
              height: m.h,
              background: covered ? m.color || '#4f46e5' : 'transparent',
              border: covered ? 'none' : `${activeId === m.id ? 2 : 1}px dashed ${m.color || '#4f46e5'}`,
              opacity: covered ? 1 : activeId === m.id ? 0.9 : 0.4,
              transition: 'background-color 160ms ease, opacity 160ms ease',
              cursor: 'pointer',
            }}
          >
            {covered ? (
              <span className="absolute inset-0 flex items-center justify-center text-white/80" aria-hidden="true">
                <EyeOff size={Math.min(26, m.h * 0.5)} />
              </span>
            ) : null}
          </div>
        );
      })}
      {objectsTool && selectedId
        ? (() => {
            const im = images.find((i) => i.id === selectedId);
            if (im) return selectionChrome(im, 'image', () => { onBegin?.(); onChange({ images: images.filter((i) => i.id !== im.id) }); onSelect(null); });
            return activeMask ? selectionChrome(activeMask, 'mask', null) : null;
          })()
        : null}
      {activeMask ? (
        <MaskBar mask={activeMask} scale={scale} onToggle={() => toggleMask(activeMask)} onRemove={() => removeMask(activeMask)} />
      ) : null}
    </div>
  );
};

// Icônes réexportées pour la feuille d'insertion (évite un import en double).
export { Check, Eye };
