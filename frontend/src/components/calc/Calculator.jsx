import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useDragControls, useMotionValue } from 'framer-motion';
import { Calculator as CalculatorIcon, GripHorizontal, X } from 'lucide-react';
import { startPanelDrag } from '@/lib/panelDrag';
import { SPRING } from '@/lib/motion';
import { cn } from '@/lib/utils';
import IconButton from '../ui/icon-button';
import { CalcError } from '@/lib/calc/math';
import { evaluate } from '@/lib/calc/evaluate';
import { addDatum, DIST_KINDS, EQN_TYPES, MATRIX_OPS, MODES, REG_LABELS, REG_TYPES, runMode, VECTOR_OPS } from '@/lib/calc/run';
import { FORMATS, PALETTES, clampPosition, loadPrefs, savePrefs } from '@/lib/calc/prefs';

const WIDTH = 344;

/** Vibration légère sur appareil tactile uniquement (le stylet compte comme le doigt). */
const buzz = () => {
  if (typeof window === 'undefined' || !window.matchMedia?.('(pointer: coarse)').matches) return;
  navigator.vibrate?.(6);
};

/** Touche : l'enfoncement est visuel dès le contact, l'action part au contact (pas au relâchement). */
const Key = ({ label, onPress, tone = 'num', disabled = false, wide = false, active = false, className = '' }) => {
  const [down, setDown] = useState(false);
  const palette = {
    num: 'bg-white/[0.12] text-white',
    fn: 'bg-white/[0.06] text-[var(--calc-accent)]',
    op: 'bg-[var(--calc-accent)] text-[var(--calc-body)]',
    eq: 'bg-[var(--calc-accent)] text-[var(--calc-body)] font-semibold',
    ctl: 'bg-white/[0.08] text-white/85',
  }[tone];
  return (
    <button
      type="button"
      aria-label={typeof label === 'string' ? label : undefined}
      disabled={disabled}
      onPointerDown={(e) => {
        if (disabled || e.button > 0) return;
        setDown(true);
        buzz();
        onPress();
      }}
      onPointerUp={() => setDown(false)}
      onPointerLeave={() => setDown(false)}
      onPointerCancel={() => setDown(false)}
      onClick={(e) => {
        // Clavier seulement : un clic souris/tactile a déjà agi au contact.
        if (e.detail === 0 && !disabled) onPress();
      }}
      onContextMenu={(e) => e.preventDefault()}
      style={{ transform: down ? 'scale(0.92)' : 'scale(1)', transition: 'transform 90ms ease-out, filter 90ms ease-out', filter: down ? 'brightness(0.82)' : 'none' }}
      className={cn(
        'touch-manipulation select-none rounded-xl py-2.5 text-[15px] font-medium tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:opacity-30',
        active && 'ring-2 ring-[var(--calc-accent)]',
        wide && 'col-span-5',
        palette,
        className
      )}
    >
      {label}
    </button>
  );
};

const FN_KEYS = [
  { k: 'sin', t: 'sin(', s: 'asin(' },
  { k: 'cos', t: 'cos(', s: 'acos(' },
  { k: 'tan', t: 'tan(', s: 'atan(' },
  { k: 'ln', t: 'ln(', s: 'exp(' },
  { k: 'log', t: 'log(', s: '10^(' },
  { k: '√', t: '√(', s: '∛(' },
  { k: 'x²', t: '²', s: '³' },
  { k: 'x⁻¹', t: '⁻¹', s: '!' },
  { k: '^', t: '^', s: 'π' },
  { k: 'π', t: 'π', s: 'e' },
  { k: 'nPr', t: 'nPr', s: 'Pol(' },
  { k: 'nCr', t: 'nCr', s: 'abs(' },
  { k: 'Ran#', t: 'Ran#', s: 'int(' },
  { k: 'ans', t: 'ans', s: 'frac(' },
  { k: '°', t: '°', s: "'" },
  { k: 'Γ', t: 'Gamma(', s: 'Rec(' },
  { k: 'Rec', t: 'Rec(', s: 'Gamma(' },
];
const VAR_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'M', 'X', 'Y'];
// Chiffres et opérateurs : « − » saisi comme « - » (le moteur lit le signe ASCII).
const DIGITS = [
  [{ l: '7' }, { l: '8' }, { l: '9' }, { l: '(' }, { l: ')' }],
  [{ l: '4' }, { l: '5' }, { l: '6' }, { l: '×', t: '×', op: true }, { l: '÷', t: '÷', op: true }],
  [{ l: '1' }, { l: '2' }, { l: '3' }, { l: '+', t: '+', op: true }, { l: '−', t: '-', op: true }],
  [{ l: '0' }, { l: '.' }, { l: ',' }],
];
const INEQ_LABEL = { '<': '<', '<=': '≤', '>': '>', '>=': '≥' };

/** Champs d'un mode, selon le réglage courant. Chaque clé est lue par runMode. */
export const fieldsFor = (mode, s) => {
  switch (mode) {
    case 'COMP':
    case 'CMPLX':
    case 'BASE':
      return [{ key: 'expr', label: 'Expression' }];
    case 'STAT':
      // Loi normale : x (valeur) et p (probabilité pour la loi inverse) ; sinon x et y (régressions).
      return s.statAction === 'norm' ? [{ key: 'x', label: 'x' }, { key: 'p', label: 'p (inverse)' }] : [{ key: 'x', label: 'x' }, { key: 'y', label: 'y (facultatif)' }];
    case 'EQN': {
      const t = EQN_TYPES.find((e) => e.id === s.eqnType) ?? EQN_TYPES[0];
      if (t.id === 'LIN2' || t.id === 'LIN3') {
        const out = [];
        for (let r = 0; r < t.n; r += 1) {
          for (let c = 0; c < t.n; c += 1) out.push({ key: `a${r}${c}`, label: `a${r + 1}${c + 1}` });
          out.push({ key: `b${r}`, label: `b${r + 1}` });
        }
        return out;
      }
      return (t.id === 'QUAD' ? ['a', 'b', 'c'] : ['a', 'b', 'c', 'd']).map((k) => ({ key: k, label: k }));
    }
    case 'MATRIX': {
      const n = s.matrixDim;
      const cells = (name) => Array.from({ length: n * n }, (_, i) => ({ key: `${name}${Math.floor(i / n)}${i % n}`, label: `${name}${Math.floor(i / n) + 1}${(i % n) + 1}` }));
      const binary = ['+', '-', '*'].includes(s.op);
      if (s.op === 'scale') return [...cells(s.matrix), { key: 'k', label: 'k' }];
      return binary ? [...cells(s.matrix), ...cells(s.matrixOther)] : cells(s.matrix);
    }
    case 'VECTOR': {
      const n = s.vectorDim;
      const vec = (name) => Array.from({ length: n }, (_, i) => ({ key: `${name}${i}`, label: `${name}${i + 1}` }));
      if (s.op === 'scale') return [...vec(s.vector), { key: 'k', label: 'k' }];
      return ['+', '-', 'dot', 'cross'].includes(s.op) ? [...vec(s.vector), ...vec(s.vectorOther)] : vec(s.vector);
    }
    case 'TABLE':
      return [{ key: 'expr', label: 'f(X)' }, { key: 'start', label: 'Début' }, { key: 'end', label: 'Fin' }, { key: 'step', label: 'Pas' }];
    case 'INEQ':
      return s.ineqDeg === 3
        ? [{ key: 'a', label: 'a (x³)' }, { key: 'b', label: 'b (x²)' }, { key: 'c', label: 'c (x)' }, { key: 'd', label: 'd' }]
        : [{ key: 'a', label: 'a (x²)' }, { key: 'b', label: 'b (x)' }, { key: 'c', label: 'c' }];
    case 'VERIF':
      return [{ key: 'lhs', label: 'Membre gauche' }, { key: 'rhs', label: 'Membre droit' }, { key: 'x', label: 'X' }];
    case 'DIST': {
      const kind = DIST_KINDS.find((d) => d.id === s.distKind) ?? DIST_KINDS[1];
      return kind.args.map((label, i) => ({ key: `p${i + 1}`, label }));
    }
    default:
      return [];
  }
};

const Chip = ({ active, onPress, children, label }) => (
  <button
    type="button"
    aria-pressed={active}
    aria-label={label}
    onPointerDown={(e) => {
      if (e.button > 0) return;
      buzz();
      onPress();
    }}
    onClick={(e) => e.detail === 0 && onPress()}
    className={cn(
      'touch-manipulation select-none whitespace-nowrap rounded-full px-3 py-1 text-[12px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-white/70',
      active ? 'bg-[var(--calc-accent)] text-[var(--calc-body)]' : 'bg-white/[0.1] text-white/85'
    )}
  >
    {children}
  </button>
);

const Calculator = ({ open, onOpenChange }) => {
  const [prefs, setPrefs] = useState(() => loadPrefs());
  const [mode, setMode] = useState(prefs.mode ?? 'COMP');
  const [st, setSt] = useState({
    fields: {},
    active: null,
    shift: false,
    storeArmed: false,
    memory: { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, M: 0, X: 0, Y: 0, ans: 0 },
    base: 'DEC',
    regType: 'LIN',
    eqnType: 'LIN2',
    matrix: 'A',
    matrixDim: 2,
    matrixOther: 'B',
    op: 'det',
    vector: 'a',
    vectorDim: 3,
    vectorOther: 'b',
    distKind: 'NORM_CDF',
    ineqOp: '>',
    ineqDeg: 2,
    statAction: 'stats',
    data: [],
  });
  const [result, setResult] = useState({ lines: [], error: null });
  const [pos, setPos] = useState(() => ({ x: prefs.x ?? 0, y: prefs.y ?? 0 }));
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const dragControls = useDragControls();
  const card = useRef(null);

  const fieldList = fieldsFor(mode, st);
  const active = fieldList.some((f) => f.key === st.active) ? st.active : fieldList[0]?.key;
  const format = FORMATS.find((f) => f.id === prefs.format) ?? FORMATS[0];
  const palette = PALETTES.find((p) => p.id === prefs.palette) ?? PALETTES[0];

  const setPref = (patch) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    savePrefs(next);
  };

  // Position initiale : coin haut droit, ou dernière position enregistrée, toujours dans l'écran.
  useEffect(() => {
    if (!open) return;
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const size = { width: WIDTH, height: Math.min(640, viewport.height - 16) };
    const start = prefs.x === null ? { x: viewport.width - WIDTH - 16, y: 72 } : { x: prefs.x, y: prefs.y };
    setPos(clampPosition(start, size, viewport));
    // La position se règle à l'ouverture seulement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const escape = (e) => e.key === 'Escape' && onOpenChange(false);
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open, onOpenChange]);

  const setField = (key, value) => setSt((s) => ({ ...s, fields: { ...s.fields, [key]: value } }));

  /** Insère un texte dans le champ actif (ou le remplace par un nouveau caractère de variable). */
  const press = (text) => {
    if (!active) return;
    if (st.storeArmed && VAR_KEYS.includes(text)) {
      const value = st.memory.ans;
      setSt((s) => ({ ...s, storeArmed: false, memory: { ...s.memory, [text]: value } }));
      return;
    }
    setSt((s) => ({ ...s, shift: false, fields: { ...s.fields, [active]: (s.fields[active] ?? '') + text } }));
  };

  const evalNow = () => {
    try {
      const r = runMode(mode, st, { unit: prefs.unit, format, memory: st.memory });
      setResult({ lines: r.lines, error: null });
      if (r.ans !== undefined) setSt((s) => ({ ...s, memory: { ...s.memory, ans: r.ans } }));
    } catch (e) {
      setResult({ lines: [], error: e instanceof CalcError ? e.message : 'Math ERROR' });
    }
  };

  const backspace = () => {
    if (!active) return;
    setSt((s) => ({ ...s, fields: { ...s.fields, [active]: (s.fields[active] ?? '').slice(0, -1) } }));
  };

  const clearActive = () => {
    if (!active) return;
    setField(active, '');
    setResult({ lines: [], error: null });
  };

  const addCurrentDatum = () => {
    try {
      const unit = prefs.unit;
      const xv = evaluate(st.fields.x ?? '', { unit, vars: st.memory });
      const yt = (st.fields.y ?? '').trim();
      const yv = yt === '' ? null : evaluate(yt, { unit, vars: st.memory });
      setSt((s) => ({ ...s, data: addDatum(s.data, xv, yv), fields: { ...s.fields, x: '', y: '' } }));
      setResult({ lines: [`Donnée ajoutée (n = ${st.data.length + 1})`], error: null });
    } catch (e) {
      setResult({ lines: [], error: e instanceof CalcError ? e.message : 'Math ERROR' });
    }
  };

  const endDrag = () => {
    const next = clampPosition(
      { x: pos.x + x.get(), y: pos.y + y.get() },
      { width: WIDTH, height: card.current?.offsetHeight ?? 400 },
      { width: window.innerWidth, height: window.innerHeight }
    );
    x.set(0);
    y.set(0);
    setPos(next);
    setPref({ x: next.x, y: next.y });
  };

  const isBase = mode === 'BASE';
  const hex = isBase && st.base === 'HEX';

  const panel = (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="calc"
          ref={card}
          role="dialog"
          aria-label="Calculatrice"
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.12 } }}
          transition={SPRING}
          drag
          dragListener={false}
          dragControls={dragControls}
          dragMomentum={false}
          onDragEnd={endDrag}
          style={{
            position: 'fixed',
            left: pos.x,
            top: pos.y,
            x,
            y,
            width: WIDTH,
            maxHeight: 'calc(100vh - 16px)',
            zIndex: 60,
            background: palette.body,
            '--calc-accent': palette.accent,
            '--calc-body': palette.body,
          }}
          className="flex flex-col overflow-hidden rounded-3xl text-white shadow-2xl ring-1 ring-white/10 select-none"
        >
          {/* Poignée : seule zone qui déplace la calculatrice. */}
          <div
            onPointerDown={startPanelDrag(dragControls)}
            className="flex cursor-grab touch-none items-center gap-2 px-3 pt-2.5 pb-1 active:cursor-grabbing"
          >
            <GripHorizontal size={18} aria-hidden="true" className="text-white/50" />
            <span className="flex-1 text-[13px] font-semibold text-white/80">Calculatrice</span>
            <button
              type="button"
              aria-label="Fermer la calculatrice"
              onPointerDown={(e) => e.button === 0 && onOpenChange(false)}
              onClick={(e) => e.detail === 0 && onOpenChange(false)}
              className="grid h-8 w-8 place-items-center rounded-full bg-white/10 outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-col gap-2 overflow-y-auto px-3 pb-3">
            {/* Mode et réglages */}
            <div className="flex items-center gap-2">
              <select
                aria-label="Mode"
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value);
                  setPref({ mode: e.target.value });
                  setResult({ lines: [], error: null });
                  // Chaque mode a sa propre opération par défaut.
                  setSt((s) => ({ ...s, active: null, op: e.target.value === 'MATRIX' ? 'det' : e.target.value === 'VECTOR' ? 'norm' : s.op }));
                }}
                className="min-w-0 flex-1 rounded-xl bg-white/[0.12] px-2.5 py-2 text-[14px] font-medium text-white outline-none"
              >
                {MODES.map((m) => (
                  <option key={m.id} value={m.id} className="text-black">{m.label}</option>
                ))}
              </select>
              <div className="flex gap-1" role="group" aria-label="Unité d’angle">
                {['DEG', 'RAD', 'GRAD'].map((u) => (
                  <Chip key={u} active={prefs.unit === u} label={`Angles en ${u}`} onPress={() => setPref({ unit: u })}>{u}</Chip>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1" role="group" aria-label="Format d’affichage">
                {FORMATS.map((f) => (
                  <Chip key={f.id} active={prefs.format === f.id} label={`Affichage ${f.label}`} onPress={() => setPref({ format: f.id })}>{f.label}</Chip>
                ))}
              </div>
              <div className="flex gap-1.5" role="group" aria-label="Couleur de la calculatrice">
                {PALETTES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-label={`Couleur ${p.label}`}
                    aria-pressed={prefs.palette === p.id}
                    onPointerDown={(e) => e.button === 0 && setPref({ palette: p.id })}
                    onClick={(e) => e.detail === 0 && setPref({ palette: p.id })}
                    style={{ background: p.body, boxShadow: `inset 0 0 0 2px ${p.accent}` }}
                    className={cn('h-6 w-6 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/70', prefs.palette === p.id && 'ring-2 ring-white')}
                  />
                ))}
              </div>
            </div>

            {/* Affichage */}
            <div className="rounded-2xl bg-black/35 px-3 py-2.5 text-right tabular-nums" aria-live="polite">
              <p className="min-h-4 truncate text-[12px] text-white/55">{active ? `${fieldList.find((f) => f.key === active)?.label ?? ''} : ${st.fields[active] ?? ''}` : ' '}</p>
              {result.error ? (
                <p className="truncate text-[20px] font-semibold text-rose-300">{result.error}</p>
              ) : (
                result.lines.map((line, i) => (
                  <p key={i} className={cn('truncate', i === 0 ? 'text-[24px] font-semibold' : 'text-[13px] text-white/75')}>{line}</p>
                ))
              )}
              {mode === 'STAT' && <p className="text-[12px] text-white/55">{st.data.length} donnée(s)</p>}
            </div>

            {/* Options propres au mode */}
            {mode === 'BASE' && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Base">
                {['DEC', 'HEX', 'BIN', 'OCT'].map((b) => (
                  <Chip key={b} active={st.base === b} label={`Base ${b}`} onPress={() => setSt((s) => ({ ...s, base: b }))}>{b}</Chip>
                ))}
              </div>
            )}
            {mode === 'STAT' && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Type d’analyse">
                <Chip active={st.statAction !== 'norm'} label="Statistiques et régressions" onPress={() => setSt((s) => ({ ...s, statAction: 'stats', fields: {} }))}>Stats</Chip>
                <Chip active={st.statAction === 'norm'} label="Loi normale sur les données" onPress={() => setSt((s) => ({ ...s, statAction: 'norm', fields: {} }))}>Loi normale</Chip>
              </div>
            )}
            {mode === 'STAT' && st.statAction !== 'norm' && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Régression">
                {REG_TYPES.map((t) => (
                  <Chip key={t} active={st.regType === t} label={`Régression ${REG_LABELS[t]}`} onPress={() => setSt((s) => ({ ...s, regType: t }))}>{REG_LABELS[t]}</Chip>
                ))}
              </div>
            )}
            {mode === 'EQN' && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Type d’équation">
                {EQN_TYPES.map((t) => (
                  <Chip key={t.id} active={st.eqnType === t.id} label={t.label} onPress={() => setSt((s) => ({ ...s, eqnType: t.id, fields: {} }))}>{t.label}</Chip>
                ))}
              </div>
            )}
            {(mode === 'MATRIX' || mode === 'VECTOR') && (
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Objet et opération">
                {mode === 'MATRIX'
                  ? ['A', 'B', 'C'].map((n) => <Chip key={n} active={st.matrix === n} label={`Matrice ${n}`} onPress={() => setSt((s) => ({ ...s, matrix: n, matrixOther: n === s.matrixOther ? (n === 'A' ? 'B' : 'A') : s.matrixOther }))}>{n}</Chip>)
                  : ['a', 'b', 'c'].map((n) => <Chip key={n} active={st.vector === n} label={`Vecteur ${n}`} onPress={() => setSt((s) => ({ ...s, vector: n, vectorOther: n === s.vectorOther ? (n === 'a' ? 'b' : 'a') : s.vectorOther }))}>{n}</Chip>)}
                {[2, 3].map((d) => (
                  <Chip key={d} active={(mode === 'MATRIX' ? st.matrixDim : st.vectorDim) === d} label={`Dimension ${d}`} onPress={() => setSt((s) => (mode === 'MATRIX' ? { ...s, matrixDim: d } : { ...s, vectorDim: d }))}>{d}{d === 2 ? ' ×2' : ' ×3'}</Chip>
                ))}
                {(mode === 'MATRIX' ? MATRIX_OPS : VECTOR_OPS).map((o) => (
                  <Chip key={o} active={st.op === o} label={`Opération ${o}`} onPress={() => setSt((s) => ({ ...s, op: o }))}>{o === 'scale' ? 'k·' : o}</Chip>
                ))}
              </div>
            )}
            {mode === 'INEQ' && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Degré">
                {[2, 3].map((d) => (
                  <Chip key={d} active={st.ineqDeg === d} label={`Degré ${d}`} onPress={() => setSt((s) => ({ ...s, ineqDeg: d, fields: {} }))}>{`Degré ${d}`}</Chip>
                ))}
              </div>
            )}
            {mode === 'INEQ' && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Signe">
                {['<', '<=', '>', '>='].map((o) => (
                  <Chip key={o} active={st.ineqOp === o} label={`Signe ${o}`} onPress={() => setSt((s) => ({ ...s, ineqOp: o }))}>{INEQ_LABEL[o]}</Chip>
                ))}
              </div>
            )}
            {mode === 'DIST' && (
              <select
                aria-label="Loi"
                value={st.distKind}
                onChange={(e) => setSt((s) => ({ ...s, distKind: e.target.value, fields: {} }))}
                className="rounded-xl bg-white/[0.12] px-2.5 py-2 text-[14px] text-white outline-none"
              >
                {DIST_KINDS.map((d) => <option key={d.id} value={d.id} className="text-black">{d.label}</option>)}
              </select>
            )}

            {/* Champs */}
            <div
              className="grid gap-1.5"
              style={{ gridTemplateColumns: `repeat(${mode === 'MATRIX' ? st.matrixDim : mode === 'VECTOR' ? 3 : mode === 'EQN' ? Math.min(4, fieldList.length) : 2}, minmax(0, 1fr))` }}
            >
              {fieldList.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  aria-label={`Champ ${f.label}`}
                  aria-pressed={f.key === active}
                  onPointerDown={(e) => e.button === 0 && setSt((s) => ({ ...s, active: f.key }))}
                  onClick={(e) => e.detail === 0 && setSt((s) => ({ ...s, active: f.key }))}
                  className={cn(
                    'min-w-0 rounded-lg px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-white/70',
                    f.key === active ? 'bg-white/[0.2] ring-1 ring-[var(--calc-accent)]' : 'bg-white/[0.08]'
                  )}
                >
                  <span className="block text-[10px] text-white/55">{f.label}</span>
                  <span className="block truncate text-[14px] tabular-nums">{st.fields[f.key] ?? ''}</span>
                </button>
              ))}
            </div>

            {mode === 'STAT' && (
              <div className="grid grid-cols-2 gap-1.5">
                <Key label="DATA" tone="fn" onPress={addCurrentDatum} />
                <Key label="CLR" tone="ctl" onPress={() => setSt((s) => ({ ...s, data: [] }))} />
              </div>
            )}

            {/* Clavier */}
            {!isBase && (
              <div className="grid grid-cols-5 gap-1.5" aria-label="Fonctions">
                {FN_KEYS.map((k) => (
                  <Key
                    key={k.k}
                    label={st.shift ? k.s : k.k}
                    tone="fn"
                    onPress={() => press(st.shift ? k.s : k.t)}
                    className="text-[13px]"
                  />
                ))}
                <Key label="SHIFT" tone="ctl" active={st.shift} onPress={() => setSt((s) => ({ ...s, shift: !s.shift }))} className="col-span-2" />
                <Key label={st.storeArmed ? 'STO…' : 'STO'} tone="ctl" active={st.storeArmed} onPress={() => setSt((s) => ({ ...s, storeArmed: !s.storeArmed }))} className="col-span-3" />
              </div>
            )}
            {!isBase && (
              <div className="grid grid-cols-5 gap-1.5" aria-label="Variables">
                {VAR_KEYS.map((v) => (
                  <Key key={v} label={v} tone="fn" onPress={() => press(v)} />
                ))}
                {mode === 'CMPLX' && <Key label="i" tone="fn" onPress={() => press('i')} />}
              </div>
            )}
            {isBase && (
              <div className="grid grid-cols-5 gap-1.5" aria-label="Opérateurs logiques">
                {['and', 'or', 'xor', 'not', 'DEL'].map((k) => (
                  <Key key={k} label={k} tone="fn" onPress={() => (k === 'DEL' ? backspace() : press(k))} />
                ))}
                {['A', 'B', 'C', 'D', 'E', 'F'].map((h) => (
                  <Key key={h} label={h} tone="fn" disabled={!hex} onPress={() => press(h)} />
                ))}
              </div>
            )}
            <div className="grid grid-cols-5 gap-1.5">
              {DIGITS.flatMap((row, r) =>
                row.map((d, c) => (
                  <Key
                    key={`${r}-${c}`}
                    label={d.l}
                    tone={d.op ? 'op' : 'num'}
                    onPress={() => press(d.t ?? d.l)}
                  />
                ))
              )}
              <Key label="DEL" tone="ctl" onPress={backspace} />
              <Key label="AC" tone="ctl" onPress={clearActive} />
              <Key label="=" tone="eq" wide onPress={evalNow} />
            </div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  return createPortal(panel, document.body);
};

/** Entrée dans l'éditeur : un bouton, et la calculatrice déplaçable qui s'ouvre au-dessus du cahier. */
export const CalculatorLauncher = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon={CalculatorIcon} label="Calculatrice" onClick={() => setOpen(true)} />
      <Calculator open={open} onOpenChange={setOpen} />
    </>
  );
};

export default Calculator;
