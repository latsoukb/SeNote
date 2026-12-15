/**
 * Compas verrouillé (.scratch/compas-verrouille) : le cercle se trace en
 * plusieurs arcs, chacun marqué `shape.lockId`. Ce module mesure la part du
 * cercle couverte et fabrique le cercle qui les remplace.
 */

const TAU = Math.PI * 2;
/** Tolérance pour dire le cercle complet (2°) : le dernier raccord au doigt n'est jamais exact. */
export const FULL_TOLERANCE = (2 * Math.PI) / 180;

/** Angle couvert (radians, 0 à 2π) par l'union d'arcs { start, end }. */
export const arcCoverage = (arcs) => {
  const parts = [];
  for (const { start, end } of arcs) {
    const len = Math.abs(end - start);
    if (len >= TAU - 1e-3) return TAU;
    const a = (((Math.min(start, end) % TAU) + TAU) % TAU);
    const b = a + len;
    if (b > TAU) {
      parts.push([a, TAU], [0, b - TAU]);
    } else {
      parts.push([a, b]);
    }
  }
  parts.sort((p, q) => p[0] - q[0]);
  let total = 0;
  let cur = null;
  for (const [a, b] of parts) {
    if (!cur || a > cur[1]) {
      if (cur) total += cur[1] - cur[0];
      cur = [a, b];
    } else {
      cur[1] = Math.max(cur[1], b);
    }
  }
  if (cur) total += cur[1] - cur[0];
  return Math.min(TAU, total);
};

/** Arcs d'un verrouillage, parmi les traits de la page. */
export const lockedArcs = (strokes, lockId) =>
  lockId ? (strokes || []).filter((s) => s.shape?.type === 'arc' && s.shape.lockId === lockId) : [];

export const isFullCoverage = (angle) => angle >= TAU - FULL_TOLERANCE;

/** Cercle parfait qui remplace les arcs d'un verrouillage. */
export const fullCircleShape = ({ cx, cy, r }) => ({ type: 'arc', cx, cy, r, start: 0, end: TAU, ccw: false });
