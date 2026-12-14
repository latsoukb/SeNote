import { getStroke } from 'perfect-freehand';

/**
 * Traits à épaisseur variable (Plume, Pinceau) : signal par point (pression
 * ou vitesse), puis contour rempli calculé par perfect-freehand. Le même
 * chemin SVG sert à l'écran, sur canvas et à l'export (Path2D).
 * Un trait sans `pen` (Bille, traits existants) garde le rendu d'avant.
 */

export const isVariableStroke = (s) => Boolean(s?.pen && !s.shape && s.points?.length && s.type === 'pen');

const round2 = (v) => Math.round(v * 100) / 100;

/** Paramètres perfect-freehand pour un trait (épaisseur de base en unités de page). */
const optionsFor = (pen, base, last) => {
  const f = pen.finesse ?? 0.5;
  const sens = pen.sensitivity ?? 0.5;
  const brush = pen.type === 'pinceau';
  const size = brush ? base * (1.35 - 0.6 * f) : base * (1.05 - 0.45 * f);
  return {
    size,
    thinning: brush ? 0.3 + 0.65 * sens : 0.2 + 0.65 * sens,
    smoothing: 0.6,
    streamline: 0.35,
    simulatePressure: false,
    easing: brush ? (t) => t * t * (3 - 2 * t) : (t) => t,
    // Plume : bouts légèrement effilés ; Pinceau : en pointe.
    start: { cap: true, taper: brush ? size * 5 : size * 2.2 },
    end: { cap: true, taper: brush ? size * 7 : size * 3 },
    last,
  };
};

const avg = (a, b) => (a + b) / 2;

/** Contour (liste de points) → chemin SVG lissé. */
const outlineToPath = (pts) => {
  const len = pts.length;
  if (len < 4) return '';
  let a = pts[0];
  let b = pts[1];
  const c = pts[2];
  let d = `M${round2(a[0])},${round2(a[1])} Q${round2(b[0])},${round2(b[1])} ${round2(avg(b[0], c[0]))},${round2(avg(b[1], c[1]))} T`;
  for (let i = 2; i < len - 1; i++) {
    a = pts[i];
    b = pts[i + 1];
    d += `${round2(avg(a[0], b[0]))},${round2(avg(a[1], b[1]))} `;
  }
  return `${d}Z`;
};

const dotPath = (p, r) => `M${round2(p.x - r)},${round2(p.y)} a${round2(r)},${round2(r)} 0 1,0 ${round2(r * 2)},0 a${round2(r)},${round2(r)} 0 1,0 ${round2(-r * 2)},0`;

const cache = new WeakMap();

/**
 * Chemin SVG du contour d'un trait variable.
 * `live` : trait en cours d'écriture (la fin n'est pas encore effilée).
 */
export const variableStrokePath = (stroke, { live = false } = {}) => {
  if (!live && cache.has(stroke)) return cache.get(stroke);
  const pts = stroke.points;
  const opts = optionsFor(stroke.pen, stroke.thickness || 2.5, !live);
  if (live || stroke.cutEnd) opts.end = { cap: true, taper: 0 };
  if (stroke.cutStart) opts.start = { cap: true, taper: 0 };
  let d;
  const first = pts[0];
  const spread = pts.reduce((m, p) => Math.max(m, Math.abs(p.x - first.x) + Math.abs(p.y - first.y)), 0);
  if (pts.length < 3 && spread < 1.5) {
    d = dotPath(first, opts.size * 0.5);
  } else {
    d = outlineToPath(getStroke(pts.map((p) => [p.x, p.y, p.p ?? 0.5]), opts)) || dotPath(first, opts.size * 0.5);
  }
  if (!live) cache.set(stroke, d);
  return d;
};

/**
 * Signal d'un point (0 à 1) pendant l'écriture : la pression du stylet quand
 * elle varie vraiment, sinon la vitesse (lent = épais, rapide = fin). Lissé.
 */
export const createInkSignal = () => {
  let last = null;
  let value = null;
  let speed = 0;
  const pressures = new Set();
  return {
    /** `ev` : { x, y (page), pressure, pointerType, time (ms) }. Renvoie { p, realPressure }. */
    next({ x, y, pressure, pointerType, time }) {
      if (pointerType === 'pen' && pressure > 0 && pressure < 1) pressures.add(Math.round(pressure * 100));
      const realPressure = pointerType === 'pen' && pressures.size > 1;
      let target;
      if (realPressure) {
        target = Math.pow(pressure, 0.85);
      } else if (last) {
        const dt = Math.max(4, time - last.time);
        const v = Math.hypot(x - last.x, y - last.y) / dt;
        speed = speed * 0.6 + v * 0.4;
        target = Math.min(1, Math.max(0.08, 1 - speed / 1.0));
      } else {
        target = 0.55;
      }
      value = value == null ? target : value * 0.65 + target * 0.35;
      last = { x, y, time };
      return { p: round2(value), realPressure };
    },
  };
};

export const roundPoint = (p) => ({ x: round2(p.x), y: round2(p.y), p: p.p });
