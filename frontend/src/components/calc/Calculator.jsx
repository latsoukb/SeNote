import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { animate, motion, useDragControls, useMotionValue, useReducedMotion } from 'framer-motion';
import { Calculator as CalculatorIcon, Minus, Palette, Plus, X } from 'lucide-react';
import { startPanelDrag } from '@/lib/panelDrag';
import { FADE, PRESS_SCALE, SPRING_MOMENTUM, SPRING_PRESS, project } from '@/lib/motion';
import { COLS, ROWS, dotsPath, renderLcd } from '@/lib/calc/lcd';
import { initialState, press, prefsOf, wake } from '@/lib/calc/machine';
import { SHELLS, clampPosition, loadPrefs, savePrefs } from '@/lib/calc/prefs';
import { dockSide, fitSize, roomForDock, stepScale } from '@/lib/calc/layout';
import { BODY, FACE } from './faceplate';
import './calculator.css';
import { capture } from '../../lib/pointer';

/** En haut et à droite, la croix dépasse du coin avec son contour et son ombre : elle garde sa place. */
const CLOSE_MARGIN = 20;
/** Marge autour de la coque. */
const MARGIN = 12;
const REPEATS = new Set(['del', 'left', 'right', 'up', 'down']);
const KEYBOARD = {
  '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '.': 'dot', ',': 'dot', '(': 'open', ')': 'close', '^': 'pow',
  '=': 'eq', Enter: 'eq', Backspace: 'del', Delete: 'ac', ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
};

const u = (n) => `calc(var(--u) * ${n})`;

const screen = () => ({ width: window.innerWidth, height: window.innerHeight });

const keepVisible = (pos, size) => {
  const inside = clampPosition(
    { x: pos.x - MARGIN, y: pos.y - CLOSE_MARGIN },
    size,
    { width: window.innerWidth - MARGIN - CLOSE_MARGIN, height: window.innerHeight - MARGIN - CLOSE_MARGIN }
  );
  // Au pixel près : une position fractionnaire rendrait les inscriptions floues.
  return { x: Math.round(inside.x + MARGIN), y: Math.round(inside.y + CLOSE_MARGIN) };
};
/** Place où se poser : dans l'écran, en laissant si possible un côté libre pour les réglages. */
const settle = (pos, size) => keepVisible(roomForDock(keepVisible(pos, size), size, screen()), size);
/** Positions permises pendant le glissement : la croix ne sort jamais de l'écran. */
const limits = (size) => {
  const min = keepVisible({ x: -1e6, y: -1e6 }, size);
  const max = keepVisible({ x: 1e6, y: 1e6 }, size);
  return { left: min.x, top: min.y, right: max.x, bottom: max.y };
};

/** Vibration légère au contact du doigt ou du stylet (sans effet sur les appareils qui ne vibrent pas). */
const buzz = (e) => {
  if (e.pointerType !== 'mouse') navigator.vibrate?.(8);
};

const Legend = ({ legend, wide }) => (
  <span className={`cc-legend${legend.length === 1 ? ' cc-legend-one' : ''}${wide ? ' cc-legend-wide' : ''}`} aria-hidden="true">
    {legend.map(({ c, t, hook }, i) => (
      <span key={i} className={`cc-ink-${c}${hook ? ` cc-hook cc-hook-${hook}` : ''}`}>{t}</span>
    ))}
  </span>
);

/** Touche : s'enfonce et agit dès le contact, comme un vrai bouton. */
const Key = memo(({ def, onPress }) => {
  const [down, setDown] = useState(false);
  const timers = useRef({});
  const release = useCallback(() => {
    clearTimeout(timers.current.repeat);
    // Un appui très bref reste visible le temps d'une image ou deux.
    timers.current.up = setTimeout(() => setDown(false), Math.max(0, 70 - (Date.now() - (timers.current.at ?? 0))));
  }, []);
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

  const start = (e) => {
    if (e.button > 0) return;
    capture(e.currentTarget, e.pointerId);
    clearTimeout(timers.current.up);
    timers.current.at = Date.now();
    setDown(true);
    buzz(e);
    onPress(def.id);
    if (REPEATS.has(def.id)) {
      const again = () => {
        onPress(def.id);
        timers.current.repeat = setTimeout(again, 90);
      };
      timers.current.repeat = setTimeout(again, 450);
    }
  };

  return (
    <button
      type="button"
      data-key={def.id}
      aria-label={def.name}
      onPointerDown={start}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onClick={(e) => e.detail === 0 && onPress(def.id)}
      onContextMenu={(e) => e.preventDefault()}
      className={`cc-key cc-${def.kind}${def.corner ? ` cc-corner-${def.corner}` : ''}${down ? ' is-down' : ''}`}
      style={{ left: u(def.x - def.w / 2), top: u(def.y - def.h / 2), width: u(def.w), height: u(def.h) }}
    >
      {def.legend?.length ? <Legend legend={def.legend} wide={def.id === 'mode' || def.id === 'ans' || def.id === 'dot'} /> : null}
      <span className="cc-cap"><span className="cc-face">{def.face}</span></span>
    </button>
  );
});
Key.displayName = 'Key';

const Keypad = memo(({ onPress }) => (
  <>
    <span className="cc-rail" style={{ left: u(80), top: u(706), width: u(216), height: u(78) }} aria-hidden="true" />
    <span className="cc-rail" style={{ left: u(607), top: u(706), width: u(216), height: u(78) }} aria-hidden="true" />
    <span className="cc-well" style={{ left: u(343), top: u(722), width: u(216), height: u(168) }} aria-hidden="true" />
    {FACE.map((def) => <Key key={def.id} def={def} onPress={onPress} />)}
  </>
));
Keypad.displayName = 'Keypad';

const Lcd = memo(({ state }) => {
  const { on, cursor, status, lines } = useMemo(() => renderLcd(state), [state]);
  const path = useMemo(() => dotsPath(on), [on]);
  const st = status ?? {};
  return (
    <div className="cc-window">
      <div className="cc-glass">
        <div className="cc-status" aria-hidden="true">
          <span className={st.S ? 'cc-flag' : 'cc-flag cc-hidden'}>S</span>
          <span className={st.A ? 'cc-flag' : 'cc-flag cc-hidden'}>A</span>
          <span>{st.M ? 'M' : ''}</span>
          <span>{st.STO ? 'STO' : st.RCL ? 'RCL' : st.mode ?? ''}</span>
          {status ? <span className="cc-flag">{st.unit}</span> : <span />}
          <span>{st.fmt ?? ''}</span>
          <span>{st.math ? 'Math' : ''}</span>
          <span>{st.note ?? ''}</span>
          <span className="cc-arrows">{st.left ? '◀' : ''}{st.up ? '▲' : ''}{st.down ? '▼' : ''}{st.right ? '▶' : ''}</span>
        </div>
        <span className="cc-glare" aria-hidden="true" />
        <svg className="cc-dots" viewBox={`0 0 ${COLS} ${ROWS}`} aria-hidden="true">
          <path d={path} className="cc-dots-shadow" transform="translate(.45 .55)" />
          <path d={path} />
          {cursor && !state.off ? <rect key={`${cursor.x},${cursor.y},${state.buf.length}`} className="cc-cursor" x={cursor.x} y={cursor.y} width={cursor.w} height={cursor.h} /> : null}
        </svg>
      </div>
      <p role="status" aria-label="Écran de la calculatrice" className="sr-only" data-testid="calc-screen">{lines.join('\n')}</p>
    </div>
  );
});
Lcd.displayName = 'Lcd';

/**
 * Réglages posés à côté de la coque, jamais dessus : taille et couleur. Les couleurs ne s'affichent
 * que le temps d'en choisir une. Sur un écran sans aucune place, ils tiennent sur l'arête du haut.
 */
const Dock = ({ side, top, size, shell, onScale, onShell }) => {
  const [choosing, setChoosing] = useState(false);
  return (
    <div className={`cc-dock cc-dock-${side}`} style={side === 'below' || side === 'above' ? undefined : { top }} role="group" aria-label="Réglages de la calculatrice">
      {choosing ? (
        SHELLS.map((s) => (
          <button
            key={s.id}
            type="button"
            data-shell={s.id}
            className="cc-swatch"
            aria-label={`Couleur ${s.label}`}
            aria-pressed={shell === s.id}
            onClick={() => {
              onShell(s.id);
              setChoosing(false);
            }}
          />
        ))
      ) : (
        <>
          <button type="button" className="cc-tool" aria-label="Couleur de la calculatrice" aria-expanded={false} onClick={() => setChoosing(true)}>
            <Palette aria-hidden="true" />
          </button>
          <button type="button" className="cc-tool" aria-label="Réduire la calculatrice" disabled={!size.canShrink} onClick={() => onScale(-1)}>
            <Minus aria-hidden="true" />
          </button>
          <button type="button" className="cc-tool" aria-label="Agrandir la calculatrice" disabled={!size.canGrow} onClick={() => onScale(1)}>
            <Plus aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
};

const Calculator = ({ open, onOpenChange }) => {
  const [saved] = useState(loadPrefs);
  const [state, setState] = useState(() => initialState(saved));
  const [scale, setScale] = useState(saved.scale);
  const [size, setSize] = useState(() => fitSize(screen(), saved.scale));
  const [dock, setDock] = useState({ side: 'left', top: 40 });
  /** La taille et le côté affichés, pour garder les boutons sous le doigt quand la taille change. */
  const shown = useRef({ size: null, side: null });
  const [held, setHeld] = useState(false);
  const spot = useRef(saved.x === null || saved.y === null ? null : { x: saved.x, y: saved.y });
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const dragControls = useDragControls();
  const panel = useRef(null);
  const calm = useReducedMotion();

  const onPress = useCallback((id) => setState((s) => press(s, id)), []);

  // Tout réglage changé (couleur, unité, mode…) est gardé avec la position.
  const prefs = prefsOf(state);
  const prefsKey = JSON.stringify(prefs);
  const remember = useCallback(() => {
    savePrefs({ ...JSON.parse(prefsKey), scale, x: spot.current?.x ?? null, y: spot.current?.y ?? null });
  }, [prefsKey, scale]);
  useEffect(remember, [remember]);

  // SHIFT puis AC (OFF) range la calculatrice. Elle ne se rallume qu'à la prochaine ouverture :
  // rallumé pendant la fermeture, l'écran clignoterait. Chaque ouverture repart en mode COMP.
  useEffect(() => {
    if (state.off) onOpenChange(false);
  }, [state.off, onOpenChange]);
  useLayoutEffect(() => {
    if (open) setState(wake);
  }, [open]);

  /** Choisit le côté des réglages pour la coque posée en `at`. */
  const park = useCallback((at, next) => {
    const side = dockSide(at, next, screen(), shown.current.side);
    shown.current.side = side;
    // Coque plus haute que l'écran et remontée : les réglages restent visibles.
    setDock({ side, top: side === 'corner' ? Math.max(-9, 4 - at.y) : Math.max(40, 12 - at.y) });
  }, []);

  // Ouverture, changement de taille, rotation : toujours à la bonne taille et dans l'écran.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const next = fitSize(screen(), scale);
      setSize(next);
      const old = shown.current.size;
      shown.current.size = next;
      let from = spot.current ?? { x: window.innerWidth - next.width - 24, y: 64 };
      // Changement de taille : le bord qui porte les réglages ne bouge pas.
      if (old && old.width !== next.width) {
        from = {
          x: x.get() + (shown.current.side === 'right' ? old.width - next.width : 0),
          y: y.get() + (shown.current.side === 'below' ? old.height - next.height : 0),
        };
      }
      const at = settle(from, next);
      if (old && old.width !== next.width) spot.current = at;
      x.stop();
      y.stop();
      x.set(at.x);
      y.set(at.y);
      park(at, next);
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, scale, x, y, park]);

  const rescale = (direction) => setScale(stepScale(size.scale, direction));

  useEffect(() => {
    if (!open) return undefined;
    panel.current?.focus({ preventScroll: true });
    const escape = (e) => e.key === 'Escape' && onOpenChange(false);
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open, onOpenChange]);

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Sur une touche atteinte au clavier (Tab), Entrée l'actionne au lieu de valider.
    if (e.key === 'Enter' && e.target !== panel.current) return;
    const id = /^[0-9]$/.test(e.key) ? e.key : KEYBOARD[e.key];
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    onPress(id);
  };

  /** Lâchée avec de l'élan, elle glisse encore un peu, puis s'arrête dans l'écran. */
  const drop = (_, info) => {
    setHeld(false);
    const glide = calm ? 0 : 1;
    const target = settle(
      { x: x.get() + glide * project(info.velocity.x, 0.99), y: y.get() + glide * project(info.velocity.y, 0.99) },
      size
    );
    spot.current = target;
    remember();
    park(target, size);
    const { left, right, top, bottom } = limits(size);
    // Lancée contre un bord, elle s'y pose sans le dépasser.
    const slide = (value, to, velocity, min, max) =>
      animate(value, to, {
        ...(calm ? FADE : { ...SPRING_MOMENTUM, velocity }),
        onUpdate: (v) => {
          if (v >= min && v <= max) return;
          value.stop();
          value.set(Math.min(max, Math.max(min, v)));
        },
      });
    slide(x, target.x, info.velocity.x, left, right);
    slide(y, target.y, info.velocity.y, top, bottom);
  };

  // Le portail remonte ses évènements React jusqu'au cahier : on arrête l'appui ici, sinon il écrirait dessous.
  // Les mouvements, eux, doivent passer : le glissement les suit depuis la fenêtre.
  const stop = (e) => e.stopPropagation();

  return createPortal(
    <motion.div
      ref={panel}
      role="dialog"
      aria-label="Calculatrice"
      tabIndex={-1}
      data-shell={state.shell}
      inert={!open}
      drag
      dragListener={false}
      dragControls={dragControls}
      dragMomentum={false}
      dragConstraints={limits(size)}
      dragElastic={0}
      onDragStart={() => setHeld(true)}
      onDragEnd={drop}
      onPointerDown={(e) => {
        stop(e);
        // Rattrapée en plein élan, elle s'arrête sous le doigt.
        x.stop();
        y.stop();
        startPanelDrag(dragControls)(e);
      }}
      onTouchStart={stop}
      onWheel={stop}
      onClick={stop}
      // Le focus reste sur la calculatrice : le clavier de l'ordinateur y tape des chiffres.
      onMouseDown={(e) => {
        stop(e);
        if (e.target !== panel.current) {
          e.preventDefault();
          panel.current?.focus({ preventScroll: true });
        }
      }}
      onKeyDown={onKeyDown}
      className={`cc-body${open ? ' is-open' : ''}${held ? ' is-held' : ''}`}
      style={{ x, y, width: size.width, height: size.height, '--u': `${size.width / BODY.w}px` }}
    >
      <div className="cc-pop">
        <span className="cc-shell" aria-hidden="true" />
        <span className="cc-brand" aria-hidden="true">SeNote</span>
        <span className="cc-solar" aria-hidden="true" />
        <Lcd state={state} />
        <Keypad onPress={onPress} />
        <button type="button" aria-label="Fermer la calculatrice" className="cc-close" onClick={() => onOpenChange(false)}>
          <X size={15} strokeWidth={2.6} aria-hidden="true" />
        </button>
        <Dock
          key={open ? 'open' : 'closed'}
          side={dock.side}
          top={dock.top}
          size={size}
          shell={state.shell}
          onScale={rescale}
          onShell={(id) => setState((st) => ({ ...st, shell: id }))}
        />
      </div>
    </motion.div>,
    document.body
  );
};

/** Entrée dans l'éditeur : un bouton, et la calculatrice déplaçable qui s'ouvre au-dessus du cahier. */
export const CalculatorLauncher = ({ hidden = false }) => {
  const [open, setOpen] = useState(false);

  // SeNia ouverte : la calculatrice se range et son bouton laisse la place.
  useEffect(() => {
    if (hidden) setOpen(false);
  }, [hidden]);
  const [ready, setReady] = useState(false);

  // Construite d'avance, cachée, dans un moment calme : l'ouverture n'a plus que son animation à faire.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 600));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const id = idle(() => setReady(true), { timeout: 2500 });
    return () => cancel(id);
  }, []);

  return (
    <>
      {hidden ? null : (
        <motion.button
          type="button"
          aria-label="Calculatrice"
          aria-expanded={open}
          whileTap={{ scale: PRESS_SCALE }}
          transition={SPRING_PRESS}
          onClick={() => setOpen((o) => !o)}
          className="cc-launcher material-panel text-ui-label"
        >
          <CalculatorIcon size={20} strokeWidth={1.9} aria-hidden="true" />
        </motion.button>
      )}
      {ready || open ? <Calculator open={open && !hidden} onOpenChange={setOpen} /> : null}
    </>
  );
};

export default Calculator;
