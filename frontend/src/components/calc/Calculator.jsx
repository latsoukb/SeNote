import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, animate, motion, useDragControls, useMotionValue, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { startPanelDrag } from '@/lib/panelDrag';
import { FADE, PRESS_SCALE, SPRING, SPRING_MOMENTUM, SPRING_PRESS, project } from '@/lib/motion';
import { COLS, ROWS, dotsPath, renderLcd } from '@/lib/calc/lcd';
import { initialState, press, prefsOf } from '@/lib/calc/machine';
import { SHELLS, clampPosition, loadPrefs, savePrefs } from '@/lib/calc/prefs';
import { BODY, FACE } from './faceplate';
import './calculator.css';

const MAX_WIDTH = 372;
/** Sous cette largeur, les touches deviennent trop petites pour le doigt : la coque dépasse alors de l'écran et se fait glisser. */
const MIN_WIDTH = 280;
/** Marge autour de la coque : la croix dépasse du coin. */
const MARGIN = 12;
const REPEATS = new Set(['del', 'left', 'right', 'up', 'down']);
const KEYBOARD = {
  '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '.': 'dot', ',': 'dot', '(': 'open', ')': 'close', '^': 'pow',
  '=': 'eq', Enter: 'eq', Backspace: 'del', Delete: 'ac', ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
};

const u = (n) => `calc(var(--u) * ${n})`;

const fitSize = () => {
  const { innerWidth: vw, innerHeight: vh } = window;
  const ideal = Math.min(MAX_WIDTH, vw - 2 * MARGIN, ((vh - 2 * MARGIN) * BODY.w) / BODY.h);
  const width = Math.round(Math.max(ideal, Math.min(MIN_WIDTH, vw - 2 * MARGIN)));
  return { width, height: Math.round((width * BODY.h) / BODY.w) };
};

const keepVisible = (pos, size) => {
  const inside = clampPosition(
    { x: pos.x - MARGIN, y: pos.y - MARGIN },
    size,
    { width: window.innerWidth - 2 * MARGIN, height: window.innerHeight - 2 * MARGIN }
  );
  return { x: inside.x + MARGIN, y: inside.y + MARGIN };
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
    e.currentTarget.setPointerCapture?.(e.pointerId);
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

const Calculator = ({ open, onOpenChange }) => {
  const [saved] = useState(loadPrefs);
  const [state, setState] = useState(() => initialState(saved));
  const [size, setSize] = useState(fitSize);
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
    savePrefs({ ...JSON.parse(prefsKey), x: spot.current?.x ?? null, y: spot.current?.y ?? null });
  }, [prefsKey]);
  useEffect(remember, [remember]);

  // SHIFT puis AC (OFF) range la calculatrice ; elle se rallume à la prochaine ouverture.
  useEffect(() => {
    if (!state.off) return;
    onOpenChange(false);
    setState((s) => ({ ...s, off: false }));
  }, [state.off, onOpenChange]);

  // Ouverture, rotation, fenêtre redimensionnée : toujours à la bonne taille et dans l'écran.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const next = fitSize();
      setSize(next);
      const at = keepVisible(spot.current ?? { x: window.innerWidth - next.width - 24, y: 64 }, next);
      x.stop();
      y.stop();
      x.set(at.x);
      y.set(at.y);
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, x, y]);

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
    const target = keepVisible(
      { x: x.get() + glide * project(info.velocity.x, 0.99), y: y.get() + glide * project(info.velocity.y, 0.99) },
      size
    );
    spot.current = target;
    remember();
    animate(x, target.x, calm ? FADE : { ...SPRING_MOMENTUM, velocity: info.velocity.x });
    animate(y, target.y, calm ? FADE : { ...SPRING_MOMENTUM, velocity: info.velocity.y });
  };

  // Le portail remonte ses évènements React jusqu'au cahier : on arrête l'appui ici, sinon il écrirait dessous.
  // Les mouvements, eux, doivent passer : le glissement les suit depuis la fenêtre.
  const stop = (e) => e.stopPropagation();

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          key="calc"
          ref={panel}
          role="dialog"
          aria-label="Calculatrice"
          tabIndex={-1}
          data-shell={state.shell}
          initial={{ opacity: 0, scale: calm ? 1 : 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: calm ? 1 : 0.9, transition: { duration: 0.14 } }}
          transition={calm ? FADE : SPRING}
          drag
          dragListener={false}
          dragControls={dragControls}
          dragMomentum={false}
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
          className={`cc-body${held ? ' is-held' : ''}`}
          style={{ x, y, width: size.width, height: size.height, originX: 1, originY: 0, '--u': `${size.width / BODY.w}px` }}
        >
          <span className="cc-shell" aria-hidden="true" />
          <span className="cc-brand" aria-hidden="true">SeNote</span>
          <div className="cc-colors" role="group" aria-label="Couleur de la calculatrice">
            {SHELLS.map((shell) => (
              <button
                key={shell.id}
                type="button"
                data-shell={shell.id}
                aria-label={`Couleur ${shell.label}`}
                aria-pressed={state.shell === shell.id}
                onPointerDown={(e) => {
                  if (e.button > 0) return;
                  buzz(e);
                  setState((s) => ({ ...s, shell: shell.id }));
                }}
                onClick={(e) => e.detail === 0 && setState((s) => ({ ...s, shell: shell.id }))}
              />
            ))}
          </div>
          <span className="cc-solar" aria-hidden="true" />
          <Lcd state={state} />
          <Keypad onPress={onPress} />
          <button type="button" aria-label="Fermer la calculatrice" className="cc-close" onClick={() => onOpenChange(false)}>
            <X size={15} strokeWidth={2.6} aria-hidden="true" />
          </button>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
};

/** Petite calculatrice dessinée, lisible sur une page blanche comme sur une page sombre. */
const LauncherIcon = () => (
  <svg viewBox="0 0 28 34" width="24" height="29" aria-hidden="true">
    <rect x="1" y="1" width="26" height="32" rx="5" fill="#303030" stroke="#fff" strokeWidth="1.4" />
    <rect x="5" y="5" width="18" height="7.5" rx="1.5" fill="#d4e2e3" />
    {[16, 21, 26].map((cy, r) => [5, 11.5, 18].map((cx, c) => (
      <rect key={`${cy}-${cx}`} x={cx} y={cy} width="5" height="3.6" rx="1" fill={r === 0 && c === 2 ? '#9dba3c' : '#8f8f8f'} />
    )))}
  </svg>
);

/** Entrée dans l'éditeur : un bouton, et la calculatrice déplaçable qui s'ouvre au-dessus du cahier. */
export const CalculatorLauncher = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <motion.button
        type="button"
        aria-label="Calculatrice"
        aria-expanded={open}
        whileTap={{ scale: PRESS_SCALE }}
        transition={SPRING_PRESS}
        onClick={() => setOpen((o) => !o)}
        className="cc-launcher"
      >
        <LauncherIcon />
      </motion.button>
      <Calculator open={open} onOpenChange={setOpen} />
    </>
  );
};

export default Calculator;
