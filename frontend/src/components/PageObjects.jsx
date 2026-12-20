import React, { useRef } from 'react';
import { Check, Eye, EyeOff, Trash2 } from 'lucide-react';
import { PAGE_H, PAGE_W } from '../lib/pageDimensions';
import { usePageImageSrc } from '../lib/pageImages';
import { marginBand, moveObject, resizeObject } from '../lib/pageObjects';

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
      const dx = (ev.clientX - start.x) / scale;
      const dy = (ev.clientY - start.y) / scale;
      if (!start.moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
      if (!start.began) {
        start.began = true;
        onBegin?.();
      }
      start.moved = true;
      apply(kind === 'resize' ? resizeObject(obj, dx, dy, obj.src != null) : moveObject(obj, dx, dy));
    };
    const up = () => {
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

/**
 * Au-dessus de l'encre : les caches de révision (un toucher les lève ou les remet) et, avec l'outil
 * « Objets », la sélection, le déplacement, le redimensionnement et la suppression des images et des caches.
 */
export const PageObjectsOverlay = ({ page, scale, tool, selectedId, onSelect, onChange, onBegin }) => {
  const images = page?.images || [];
  const masks = page?.masks || [];
  const objectsTool = tool === 'select';
  const gesture = useGesture(scale, onBegin);
  if (!images.length && !masks.length) return null;

  const setImage = (id) => (next) => onChange({ images: images.map((i) => (i.id === id ? next : i)) });
  const setMask = (id) => (next) => onChange({ masks: masks.map((m) => (m.id === id ? next : m)) });
  const handle = scale * 22;

  const selectionChrome = (o, kind, remove) => {
    const k = Math.max(1, 1 / scale);
    return (
      <div
        className="absolute pointer-events-none"
        style={{ left: o.x, top: o.y, width: o.w, height: o.h, outline: `${2 * k}px solid #2563eb`, outlineOffset: 0 }}
      >
        <div style={{ transform: `scale(${1 / scale})`, transformOrigin: 'top left', width: 0, height: 0 }}>
          <Chip label="Supprimer" onClick={remove} className="" >
            <Trash2 size={18} />
          </Chip>
        </div>
        <div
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
            role="button"
            tabIndex={0}
            aria-label={covered ? 'Cache : toucher pour révéler' : 'Cache révélé : toucher pour masquer'}
            aria-pressed={!covered}
            onPointerDown={(e) => {
              if (objectsTool) onSelect(m.id);
              gesture(
                e,
                'move',
                m,
                setMask(m.id),
                objectsTool ? undefined : () => onChange({ masks: masks.map((x) => (x.id === m.id ? { ...x, hidden: !covered } : x)) })
              );
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') onChange({ masks: masks.map((x) => (x.id === m.id ? { ...x, hidden: !covered } : x)) });
            }}
            className="pointer-events-auto absolute touch-none select-none rounded-md"
            style={{
              left: m.x,
              top: m.y,
              width: m.w,
              height: m.h,
              background: covered ? m.color || '#4f46e5' : 'transparent',
              border: covered ? 'none' : `2px dashed ${m.color || '#4f46e5'}`,
              opacity: covered ? 1 : 0.75,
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
            if (im) return selectionChrome(im, 'image', () => { onChange({ images: images.filter((i) => i.id !== im.id) }); onSelect(null); });
            const mk = masks.find((i) => i.id === selectedId);
            if (mk) return selectionChrome(mk, 'mask', () => { onChange({ masks: masks.filter((i) => i.id !== mk.id) }); onSelect(null); });
            return null;
          })()
        : null}
    </div>
  );
};

// Icônes réexportées pour la feuille d'insertion (évite un import en double).
export { Check, Eye };
