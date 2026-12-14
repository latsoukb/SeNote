import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { project, rubberband } from '@/lib/motion';
import FloatingPills from '../components/editor/FloatingPills';

/**
 * PROTOTYPE JETABLE (lot 5, ADR 0001) : tourner la page au doigt sur la tablette.
 * Accessible en développement seulement, à /prototype-tourner-page.
 * Il sert à régler la sensation du geste sur la vraie tablette, avec les
 * curseurs du panneau, AVANT de l'intégrer dans NativeSinglePageView.
 * À supprimer une fois le geste intégré.
 */

const GAP = 24;
const RATIO = 297 / 210;
const DEFAULTS = { decel: 0.998, distance: 0.25, bounce: 0.2, duration: 0.45, resistance: 0.55, edgePull: 120 };
const ZOOM = 1.6;

/** Page factice : lignes Seyès simplifiées et grand numéro. */
const FakePage = ({ number, ghost }) => (
  <div
    className={`relative h-full w-full overflow-hidden rounded-md ${
      ghost ? 'border-2 border-dashed border-ui-label-3/60 bg-transparent' : 'bg-white shadow-[0_2px_10px_rgb(0_0_0/0.18)]'
    }`}
    style={
      ghost
        ? undefined
        : {
            backgroundImage:
              'linear-gradient(90deg, transparent 12%, #f87171 12%, #f87171 calc(12% + 1.5px), transparent calc(12% + 1.5px)), repeating-linear-gradient(0deg, transparent 0 31px, #93c5fd 31px 32px)',
          }
    }
  >
    <span
      className={`absolute inset-0 flex items-center justify-center font-semibold ${
        ghost ? 'text-ui-label-2 type-title' : 'text-[7rem] text-slate-300'
      }`}
    >
      {ghost ? 'Nouvelle page' : number}
    </span>
  </div>
);

/** Une page placée à `k` pages de la page courante, décalée de `offset`. */
const Slot = ({ k, offset, step, vertical, w, h, children }) => {
  const pos = useTransform(offset, (v) => v + k * step);
  return (
    <motion.div
      className="absolute left-1/2 top-1/2"
      style={{
        width: w,
        height: h,
        marginLeft: -w / 2,
        marginTop: -h / 2,
        ...(vertical ? { y: pos } : { x: pos }),
      }}
    >
      {children}
    </motion.div>
  );
};

const Range = ({ label, value, min, max, step, onChange, format = (v) => v }) => (
  <label className="flex items-center gap-3 type-footnote">
    <span className="w-44 shrink-0 text-ui-label-2">{label}</span>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="h-11 flex-1 accent-[hsl(var(--brand-600))]"
    />
    <span className="w-14 text-right tabular-nums">{format(value)}</span>
  </label>
);

const PageTurnPrototype = () => {
  const stageRef = useRef(null);
  const [stage, setStage] = useState({ w: 800, h: 1000 });
  const [count, setCount] = useState(12);
  const [idx, setIdx] = useState(0);
  const [vertical, setVertical] = useState(true);
  const [zoomed, setZoomed] = useState(false);
  const [autoAdd, setAutoAdd] = useState(true);
  const [params, setParams] = useState(DEFAULTS);
  const [panelOpen, setPanelOpen] = useState(true);
  const [status, setStatus] = useState('Glissez au doigt pour tourner la page.');

  const offset = useMotionValue(0); // déplacement de la pile de pages (px)
  const pan = useMotionValue(0); // déplacement dans la page zoomée (px)
  const controlsRef = useRef(null);
  const dragRef = useRef(null);

  useLayoutEffect(() => {
    const el = stageRef.current;
    const ro = new ResizeObserver(() => setStage({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Taille de la page : elle tient dans la scène avec une marge.
  const pageW = Math.min(stage.w - 32, (stage.h - 32) / RATIO);
  const pageH = pageW * RATIO;
  const step = (vertical ? pageH : pageW) + GAP;
  // Page zoomée : longueur visible et plage de déplacement le long de l'axe.
  const viewLen = vertical ? stage.h : stage.w;
  const zoomedLen = (vertical ? pageH : pageW) * ZOOM;
  const minPan = Math.min(0, viewLen - zoomedLen - 32);
  // Distance d'un changement de page : une page (normal) ou toute la scène (zoomée).
  const turnStep = zoomed ? viewLen + GAP : step;

  const set = (key) => (v) => setParams((p) => ({ ...p, [key]: v }));
  const spring = (velocity) => ({ type: 'spring', bounce: params.bounce, duration: params.duration, velocity });

  const turnTo = useCallback(
    (direction, velocity) => {
      // direction : +1 page suivante, -1 page précédente, 0 revenir en place.
      controlsRef.current?.stop();
      const addsPage = direction === 1 && idx === count - 1;
      controlsRef.current = animate(offset, -direction * turnStep, {
        ...spring(velocity),
        onComplete: () => {
          if (direction !== 0) {
            if (addsPage) setCount((c) => c + 1);
            setIdx((i) => i + direction);
            offset.set(0);
            pan.set(direction === 1 ? 0 : minPan);
          }
        },
      });
    },
    [idx, count, turnStep, offset, pan, minPan, params] // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    offset.set(0);
    pan.set(0);
  }, [vertical, zoomed, offset, pan]);

  const axis = (e) => (vertical ? e.clientY : e.clientX);

  const onPointerDown = (e) => {
    if (e.pointerType === 'pen') {
      setStatus('Stylet : il écrit, il ne tourne jamais la page.');
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    controlsRef.current?.stop(); // interruptible : on reprend depuis la position affichée
    dragRef.current = {
      id: e.pointerId,
      start: axis(e),
      offset: offset.get(),
      pan: pan.get(),
      history: [{ t: performance.now(), p: axis(e) }],
      overshoot: 0,
    };
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = axis(e);
    d.history.push({ t: performance.now(), p });
    if (d.history.length > 8) d.history.shift();
    const delta = p - d.start;

    if (zoomed) {
      // Zoomée : le doigt déplace la page ; au bord, il faut tirer contre une résistance.
      const total = d.pan + delta;
      const clamped = Math.min(0, Math.max(minPan, total));
      pan.set(clamped);
      d.overshoot = total - clamped;
      offset.set(rubberband(d.overshoot, turnStep, params.resistance));
      return;
    }

    let raw = d.offset + delta;
    // Première page : résistance vers l'arrière. Dernière page sans ajout auto : résistance vers l'avant.
    if (idx === 0 && raw > 0) raw = rubberband(raw, step, params.resistance);
    if (idx === count - 1 && !autoAdd && raw < 0) raw = rubberband(raw, step, params.resistance);
    offset.set(raw);
  };

  const onPointerUp = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    // Vitesse au relâchement : sur les ~100 dernières ms.
    const now = performance.now();
    const recent = d.history.filter((h) => now - h.t < 100);
    const first = recent[0] || d.history[0];
    const last = d.history[d.history.length - 1];
    const dt = Math.max(1, last.t - first.t);
    const velocity = ((last.p - first.p) / dt) * 1000;

    if (zoomed) {
      const pulled = Math.abs(d.overshoot) > params.edgePull;
      const dir = d.overshoot < 0 ? 1 : -1;
      const allowed = dir === 1 ? idx < count - 1 || autoAdd : idx > 0;
      if (pulled && allowed) {
        setStatus(`Bord tiré de ${Math.round(Math.abs(d.overshoot))} px : la page tourne.`);
        turnTo(dir, velocity);
      } else {
        setStatus(`Bord tiré de ${Math.round(Math.abs(d.overshoot))} px (seuil ${params.edgePull}) : retour.`);
        turnTo(0, velocity);
      }
      return;
    }

    // L'élan décide : on projette où le geste aurait mené, puis on compare au seuil.
    const current = offset.get();
    const projected = current + project(velocity, params.decel);
    const threshold = params.distance * step;
    let dir = 0;
    if (projected < -threshold && (idx < count - 1 || autoAdd)) dir = 1;
    else if (projected > threshold && idx > 0) dir = -1;
    setStatus(
      `Vitesse ${Math.round(velocity)} px/s · position ${Math.round(current)} · projetée ${Math.round(projected)} · seuil ±${Math.round(threshold)} → ${
        dir === 1 ? (idx === count - 1 ? 'nouvelle page' : 'page suivante') : dir === -1 ? 'page précédente' : 'retour'
      }`
    );
    turnTo(dir, velocity);
  };

  const panStyle = vertical ? { y: pan } : { x: pan };

  return (
    <div className="flex h-dvh flex-col bg-ui-canvas text-ui-label">
      <div className="material-bar z-20 flex min-h-14 flex-wrap items-center gap-2 px-4 py-2 shadow-[0_0.5px_0_hsl(var(--ui-separator))]">
        <p className="mr-auto type-headline">Prototype : tourner la page</p>
        {[
          ['Vertical', vertical, () => setVertical((v) => !v)],
          ['Page zoomée', zoomed, () => setZoomed((v) => !v)],
          ['Ajout auto', autoAdd, () => setAutoAdd((v) => !v)],
          ['Réglages', panelOpen, () => setPanelOpen((v) => !v)],
        ].map(([label, on, toggle]) => (
          <button
            key={label}
            type="button"
            onClick={toggle}
            aria-pressed={on}
            className={`min-h-11 rounded-full px-4 type-footnote font-semibold ${
              on ? 'bg-brand-600 text-white' : 'bg-ui-fill/15 text-ui-label'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        ref={stageRef}
        className="relative min-h-0 flex-1 overflow-hidden"
        style={{ touchAction: 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {zoomed ? (
          <>
            {idx > 0 ? (
              <Slot k={-1} offset={offset} step={turnStep} vertical={vertical} w={pageW} h={pageH}>
                <FakePage number={idx} />
              </Slot>
            ) : null}
            <motion.div
              className="absolute inset-0"
              style={vertical ? { y: offset } : { x: offset }}
            >
              <motion.div
                className="absolute left-4 top-4"
                style={{ width: pageW * ZOOM, height: pageH * ZOOM, ...panStyle }}
              >
                <FakePage number={idx + 1} />
              </motion.div>
            </motion.div>
            {idx < count - 1 || autoAdd ? (
              <Slot k={1} offset={offset} step={turnStep} vertical={vertical} w={pageW} h={pageH}>
                <FakePage number={idx + 2} ghost={idx === count - 1} />
              </Slot>
            ) : null}
          </>
        ) : (
          [-1, 0, 1].map((k) => {
            const n = idx + k;
            if (n < 0) return null;
            const ghost = n >= count;
            if (ghost && !autoAdd) return null;
            return (
              <Slot key={n} k={k} offset={offset} step={step} vertical={vertical} w={pageW} h={pageH}>
                <FakePage number={n + 1} ghost={ghost} />
              </Slot>
            );
          })
        )}
        <FloatingPills pageIndex={idx} pageCount={count} activity={0} zoom={1} onResetZoom={() => {}} />
      </div>

      {panelOpen ? (
        <div className="material-panel z-20 m-2 grid gap-1 rounded-2xl px-4 py-3">
          <p className="mb-1 type-footnote text-ui-label-2">{status}</p>
          <Range label="Seuil (part de la page)" value={params.distance} min={0.05} max={0.6} step={0.01} onChange={set('distance')} format={(v) => `${Math.round(v * 100)} %`} />
          <Range label="Élan (décélération)" value={params.decel} min={0.99} max={0.999} step={0.0005} onChange={set('decel')} format={(v) => v.toFixed(4)} />
          <Range label="Rebond" value={params.bounce} min={0} max={0.5} step={0.05} onChange={set('bounce')} />
          <Range label="Durée du ressort (s)" value={params.duration} min={0.2} max={0.8} step={0.05} onChange={set('duration')} />
          <Range label="Résistance au bord" value={params.resistance} min={0.2} max={0.9} step={0.05} onChange={set('resistance')} />
          <Range label="Tirage au bord, zoomée (px)" value={params.edgePull} min={40} max={240} step={10} onChange={set('edgePull')} />
          <button
            type="button"
            onClick={() => setParams(DEFAULTS)}
            className="mt-1 min-h-11 justify-self-start rounded-full bg-ui-fill/15 px-4 type-footnote font-semibold"
          >
            Revenir aux valeurs par défaut
          </button>
        </div>
      ) : null}
    </div>
  );
};

export default PageTurnPrototype;
