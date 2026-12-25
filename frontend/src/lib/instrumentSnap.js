import { cmToPx } from './pageDimensions';
import { makeId } from './id';

const rotatePoint = (x, y, cx, cy, rad) => {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = x - cx;
  const dy = y - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
};

/** Largeur visible de la règle / équerre (~1,3 cm sur la page) */
export const RULER_THICKNESS = 56;

export const getRulerLengthPx = (ruler) => {
  if (ruler.lengthCm != null) return cmToPx(ruler.lengthCm);
  return ruler.length || cmToPx(30);
};


export const getRulerSegment = (ruler) => {
  const rad = ((ruler.rotation || 0) * Math.PI) / 180;
  const len = getRulerLengthPx(ruler);
  const cx = ruler.x;
  const cy = ruler.y;
  return {
    a: rotatePoint(cx - len / 2, cy, cx, cy, rad),
    b: rotatePoint(cx + len / 2, cy, cx, cy, rad),
    cx,
    cy,
    rad,
    len,
  };
};

const projectOnSegment = (pos, a, b, thickness, threshold, meta = {}) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return null;

  let t = ((pos.x - a.x) * dx + (pos.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx2 = a.x + t * dx;
  const cy2 = a.y + t * dy;

  const rad = Math.atan2(dy, dx);
  const nx = -Math.sin(rad);
  const ny = Math.cos(rad);
  const half = thickness / 2;

  const top = { x: cx2 + nx * half, y: cy2 + ny * half };
  const bottom = { x: cx2 - nx * half, y: cy2 - ny * half };

  const dTop = Math.hypot(pos.x - top.x, pos.y - top.y);
  const dBottom = Math.hypot(pos.x - bottom.x, pos.y - bottom.y);
  const dCenter = Math.hypot(pos.x - cx2, pos.y - cy2);

  if (Math.min(dTop, dBottom, dCenter) > threshold) return null;

  const useTop = dTop <= dBottom;
  const edge = useTop ? top : bottom;
  return {
    x: edge.x,
    y: edge.y,
    t,
    onRuler: true,
    edge: useTop ? 'top' : 'bottom',
    ...meta,
  };
};

/** Projette sur la ligne centrale puis accroche au bord le plus proche (haut ou bas) */
export const projectOnRuler = (pos, ruler, threshold = 30) => {
  const { a, b } = getRulerSegment(ruler);
  return projectOnSegment(pos, a, b, RULER_THICKNESS, threshold, { leg: null });
};

/* ── Équerre (géométrie, spec section 2) ───────────────────────────── */

/** Côtés de l'angle droit (cm) : A le long de la rotation, B à +90°. */
export const SET_SQUARE_VARIANTS = {
  '45': { a: 10, b: 10, label: 'Équerre 45°' },
  '30-60': { a: 10, b: 10 / Math.sqrt(3), label: 'Équerre 30°/60°' },
};
export const setSquareVariant = (sq) => (SET_SQUARE_VARIANTS[sq?.variant] ? sq.variant : '45');
export const setSquareLegsCm = (sq) => SET_SQUARE_VARIANTS[setSquareVariant(sq)];

/** Sommets dans la page : O (angle droit), A, B. `pose` remplace position et rotation. */
export const setSquareVertices = (sq, pose = sq) => {
  const { a, b } = setSquareLegsCm(sq);
  const La = cmToPx(a);
  const Lb = cmToPx(b);
  const rad = ((pose.rotation || 0) * Math.PI) / 180;
  const O = { x: pose.x, y: pose.y };
  const A = { x: O.x + La * Math.cos(rad), y: O.y + La * Math.sin(rad) };
  const B = { x: O.x - Lb * Math.sin(rad), y: O.y + Lb * Math.cos(rad) };
  return { O, A, B, La, Lb };
};

/** Les trois côtés, avec le sommet opposé (pour savoir de quel côté est l'équerre). */
export const setSquareEdges = (sq, pose = sq) => {
  const { O, A, B } = setSquareVertices(sq, pose);
  return [
    { id: 'a', p: O, q: A, third: B },
    { id: 'b', p: O, q: B, third: A },
    { id: 'h', p: A, q: B, third: O },
  ];
};

/** Projection sur un côté, sans décalage : le trait suit exactement le bord, et s'arrête aux sommets. */
const projectOnEdge = (pos, a, b, threshold, meta) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return null;
  const t = Math.max(0, Math.min(1, ((pos.x - a.x) * dx + (pos.y - a.y) * dy) / len2));
  const x = a.x + t * dx;
  const y = a.y + t * dy;
  if (Math.hypot(pos.x - x, pos.y - y) > threshold) return null;
  return { x, y, t, onRuler: true, edge: 'line', ...meta };
};

export const projectOnSetSquare = (pos, sq, threshold = 30) =>
  setSquareEdges(sq)
    .map((e) => projectOnEdge(pos, e.p, e.q, threshold, { leg: e.id }))
    .filter(Boolean);

const STICK_DISTANCE = cmToPx(0.3); // l'équerre se colle à moins de 3 mm de la règle
const STICK_ANGLE = 5; // et à moins de 5° de parallélisme
export const UNSTICK_DISTANCE = cmToPx(0.8); // on la décolle en tirant de plus de 8 mm

/**
 * Équerre contre la règle (spec section 2) : si un côté de l'équerre, à la pose
 * `pose`, est presque parallèle et tout proche d'un bord de la règle, renvoie
 * la pose collée (côté sur le bord, équerre à l'extérieur de la règle), avec
 * la direction du bord `d` et la normale sortante `n`. Sinon null.
 */
export const stickSetSquareToRuler = (sq, pose, ruler) => {
  if (!ruler) return null;
  const { cx, cy, rad, len } = getRulerSegment(ruler);
  const d = { x: Math.cos(rad), y: Math.sin(rad) };
  const nR = { x: -Math.sin(rad), y: Math.cos(rad) };
  const dot = (u, v) => u.x * v.x + u.y * v.y;
  let best = null;
  setSquareEdges(sq, pose).forEach((edge) => {
    const ex = edge.q.x - edge.p.x;
    const ey = edge.q.y - edge.p.y;
    const elen = Math.hypot(ex, ey);
    const e = { x: ex / elen, y: ey / elen };
    let delta = Math.atan2(d.x * e.y - d.y * e.x, dot(d, e)); // angle de d vers e
    if (delta > Math.PI / 2) delta -= Math.PI;
    if (delta < -Math.PI / 2) delta += Math.PI;
    if (Math.abs((delta * 180) / Math.PI) > STICK_ANGLE) return;
    const mid = { x: (edge.p.x + edge.q.x) / 2, y: (edge.p.y + edge.q.y) / 2 };
    if (Math.abs(dot({ x: mid.x - cx, y: mid.y - cy }, d)) > len / 2 + cmToPx(1)) return;
    [1, -1].forEach((side) => {
      const n = { x: nR.x * side, y: nR.y * side };
      const line = { x: cx + n.x * (RULER_THICKNESS / 2), y: cy + n.y * (RULER_THICKNESS / 2) };
      // Distance au bord mesurée au point du côté le plus proche (côté un peu incliné).
      const dp = dot({ x: edge.p.x - line.x, y: edge.p.y - line.y }, n);
      const dq = dot({ x: edge.q.x - line.x, y: edge.q.y - line.y }, n);
      const dist = Math.abs(dp) < Math.abs(dq) ? dp : dq;
      if (Math.abs(dist) > STICK_DISTANCE) return;
      if (dot({ x: edge.third.x - line.x, y: edge.third.y - line.y }, n) <= 0) return; // équerre côté règle
      if (!best || Math.abs(dist) < Math.abs(best.dist)) best = { edge, delta, dist, n, mid };
    });
  });
  if (!best) return null;
  // On tourne l'équerre autour du milieu du côté pour le rendre parallèle, puis on le pose sur le bord.
  const c = Math.cos(-best.delta);
  const s = Math.sin(-best.delta);
  const ox = pose.x - best.mid.x;
  const oy = pose.y - best.mid.y;
  const rotated = { x: best.mid.x + ox * c - oy * s, y: best.mid.y + ox * s + oy * c };
  const rotation = (pose.rotation || 0) - (best.delta * 180) / Math.PI;
  const line = { x: cx + best.n.x * (RULER_THICKNESS / 2), y: cy + best.n.y * (RULER_THICKNESS / 2) };
  const dist = dot({ x: best.mid.x - line.x, y: best.mid.y - line.y }, best.n);
  return {
    x: rotated.x - best.n.x * dist,
    y: rotated.y - best.n.y * dist,
    rotation: Math.round(rotation * 100) / 100,
    d,
    n: best.n,
  };
};

/* ── Rapporteur (géométrie, spec section 4) ─────────────────────────── */

export const PROTRACTOR_RADIUS = cmToPx(5); // 10 cm de diamètre

/** Direction (page) d'un angle du rapporteur : 0° le long de la base, 90° vers le haut de l'instrument. */
export const protractorDirection = (pr, deg) => {
  const r = ((pr.rotation || 0) * Math.PI) / 180;
  const t = (deg * Math.PI) / 180;
  const u = { x: Math.cos(r), y: Math.sin(r) };
  const w = { x: Math.sin(r), y: -Math.cos(r) };
  return { x: u.x * Math.cos(t) + w.x * Math.sin(t), y: u.y * Math.cos(t) + w.y * Math.sin(t) };
};

/** L'aiguille : du centre jusqu'au-delà du bord, le stylo s'y accroche pour tracer le second côté. */
export const protractorNeedleSegment = (pr) => {
  const d = protractorDirection(pr, pr.needle ?? 60);
  const len = PROTRACTOR_RADIUS + cmToPx(4);
  return { a: { x: pr.x, y: pr.y }, b: { x: pr.x + d.x * len, y: pr.y + d.y * len } };
};

/** Bord courbe du rapporteur : le stylet s'y accroche comme au bord de la règle. */
export const PROTRACTOR_CURVE_KEY = 'curve-arc';

/**
 * Projection sur le bord courbe (demi-cercle de rayon PROTRACTOR_RADIUS). Avec un
 * seuil, il faut être près du bord, au-dessus de la base ; sans seuil (trait
 * déjà accroché), seul l'angle compte, même si le stylet dévie.
 */
export const projectOnProtractorCurve = (pos, pr, threshold = Infinity) => {
  const u = protractorDirection(pr, 0);
  const w = protractorDirection(pr, 90);
  const vx = pos.x - pr.x;
  const vy = pos.y - pr.y;
  if (Number.isFinite(threshold) && Math.abs(Math.hypot(vx, vy) - PROTRACTOR_RADIUS) > threshold) return null;
  let deg = (Math.atan2(vx * w.x + vy * w.y, vx * u.x + vy * u.y) * 180) / Math.PI;
  if (Number.isFinite(threshold) && (deg < -2 || deg > 182)) return null;
  if (deg < 0) deg = deg < -90 ? 180 : 0; // sous la base : on reste au bout le plus proche
  deg = Math.min(180, deg);
  const d = protractorDirection(pr, deg);
  return {
    x: pr.x + d.x * PROTRACTOR_RADIUS,
    y: pr.y + d.y * PROTRACTOR_RADIUS,
    onRuler: true,
    leg: 'curve',
    edge: 'arc',
    deg,
  };
};

/** Arc parfait le long du bord courbe, de l'angle deg0 à deg1 (degrés du rapporteur). */
export const protractorArcShape = (pr, deg0, deg1) => {
  const rot = ((pr.rotation || 0) * Math.PI) / 180;
  const start = rot - (deg0 * Math.PI) / 180;
  const end = rot - (deg1 * Math.PI) / 180;
  return { type: 'arc', cx: pr.x, cy: pr.y, r: PROTRACTOR_RADIUS, start, end, ccw: end < start };
};

export const createProtractor = (cx = 450, cy = 700) => ({
  id: makeId('inst'),
  type: 'protractor',
  x: cx,
  y: cy,
  rotation: 0,
  needle: 60,
});

const edgeKey = (hit) => (hit.leg ? `${hit.leg}-${hit.edge}` : hit.edge);

export const snapToInstruments = (pos, instruments, threshold = 30) => {
  let best = null;
  let bestD = threshold;

  const ruler = instruments?.find((i) => i.type === 'ruler');
  if (ruler) {
    const hit = projectOnRuler(pos, ruler, threshold);
    if (hit) {
      const d = Math.hypot(pos.x - hit.x, pos.y - hit.y);
      if (d < bestD) {
        best = hit;
        bestD = d;
      }
    }
  }

  const sq = instruments?.find((i) => i.type === 'setSquare');
  if (sq) {
    for (const hit of projectOnSetSquare(pos, sq, threshold)) {
      const d = Math.hypot(pos.x - hit.x, pos.y - hit.y);
      if (d < bestD) {
        best = hit;
        bestD = d;
      }
    }
  }

  const pr = instruments?.find((i) => i.type === 'protractor');
  if (pr) {
    const { a, b } = protractorNeedleSegment(pr);
    const hit = projectOnEdge(pos, a, b, threshold, { leg: 'needle' });
    if (hit) {
      const d = Math.hypot(pos.x - hit.x, pos.y - hit.y);
      if (d < bestD) {
        best = hit;
        bestD = d;
      }
    }
    const curve = projectOnProtractorCurve(pos, pr, threshold);
    if (curve) {
      const d = Math.hypot(pos.x - curve.x, pos.y - curve.y);
      if (d < bestD) {
        best = curve;
        bestD = d;
      }
    }
  }

  if (best) return { ...best, pressure: pos.pressure };
  return { ...pos, onRuler: false };
};

export const instrumentEdgeKey = edgeKey;

/** Largeur, en coordonnées de page (~2,5 mm), de la bande de bord où le stylet trace. */
export const PEN_EDGE_BAND = 10;

/**
 * Le stylet posé à `pos` sur un instrument : au bord gradué il trace le long ;
 * ailleurs il prend l'instrument, comme le doigt, sans rien écrire.
 */
export const isOnTracingEdge = (pos, inst) => {
  if (inst.type === 'ruler') {
    const { cx, cy, rad } = getRulerSegment(inst);
    const across = -(pos.x - cx) * Math.sin(rad) + (pos.y - cy) * Math.cos(rad);
    return Math.abs(across) >= RULER_THICKNESS / 2 - PEN_EDGE_BAND;
  }
  return snapToInstruments(pos, [inst], PEN_EDGE_BAND).onRuler;
};

/** Teste si le point est sur le corps de la règle (pas seulement le bord) */
export const hitRulerBody = (pos, ruler) => {
  const { a, b } = getRulerSegment(ruler);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return false;
  let t = ((pos.x - a.x) * dx + (pos.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const px = a.x + t * dx;
  const py = a.y + t * dy;
  const d = Math.hypot(pos.x - px, pos.y - py);
  return d < RULER_THICKNESS / 2 + 6;
};

export const createRuler = (lengthCm = 30, cx = 450, cy = 640) => ({
  id: makeId('inst'),
  type: 'ruler',
  x: cx,
  y: cy,
  rotation: 0,
  lengthCm,
});

export const createSetSquare = (variant = '45', cx = 330, cy = 470) => ({
  id: makeId('inst'),
  type: 'setSquare',
  variant: SET_SQUARE_VARIANTS[variant] ? variant : '45',
  x: cx,
  y: cy,
  rotation: 0,
});

export const createCompass = (cx = 450, cy = 620) => ({
  id: makeId('inst'),
  type: 'compass',
  x: cx,
  y: cy,
  radius: cmToPx(4),
  rotation: 0,
});

/** @deprecated utiliser createRuler */
export const defaultRuler = () => createRuler(30);

/**
 * Sommet commun de deux côtés de l'équerre (clés de bord « a-line », « b-line »,
 * « h-line ») : le trait guidé y tourne sans lever le stylet. null si les deux
 * bords ne sont pas deux côtés voisins de l'équerre.
 */
export const setSquareCorner = (fromKey, toKey, instruments) => {
  const sq = instruments?.find((i) => i.type === 'setSquare');
  if (!sq || !fromKey || !toKey || fromKey === toKey) return null;
  const side = (key) => (/^[abh]-/.test(key) ? key[0] : null);
  const from = side(fromKey);
  const to = side(toKey);
  if (!from || !to) return null;
  const { O, A, B } = setSquareVertices(sq);
  const ends = { a: [O, A], b: [O, B], h: [A, B] };
  return ends[from].find((v) => ends[to].includes(v)) || null;
};

/**
 * Points d'un trait guidé qui a tourné des coins : chaque sommet est doublé,
 * pour que le lissage du tracé garde un coin net.
 */
export const guidedPolyline = (vertices) =>
  vertices.flatMap((v, i) => (i > 0 && i < vertices.length - 1 ? [v, v] : [v]));
