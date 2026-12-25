const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const pointNearEraser = (p, eraserPts, radius) => {
  for (let i = 0; i < eraserPts.length; i++) {
    if (dist(p, eraserPts[i]) < radius) return true;
  }
  return false;
};

const sampleShapePoints = (stroke, count = 48) => {
  if (!stroke.shape) return stroke.points || [];
  const pts = stroke.points || [];
  if (pts.length >= 8) return pts;
  const sh = stroke.shape;
  const out = [];
  if (sh.type === 'circle') {
    const rx = sh.rx ?? sh.r;
    const ry = sh.ry ?? sh.r;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      out.push({ x: sh.cx + Math.cos(a) * rx, y: sh.cy + Math.sin(a) * ry });
    }
    return out;
  }
  if (sh.type === 'rect') {
    const { x, y, w, h } = sh;
    return [
      { x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h },
    ];
  }
  if (sh.type === 'triangle') {
    return [
      { x: sh.x1, y: sh.y1 }, { x: sh.x2, y: sh.y2 }, { x: sh.x3, y: sh.y3 },
    ];
  }
  if (sh.type === 'line') {
    return [{ x: sh.x1, y: sh.y1 }, { x: sh.x2, y: sh.y2 }];
  }
  return pts;
};

const fragmentStroke = (stroke, eraserPts, radius) => {
  const pts = sampleShapePoints(stroke);
  if (!pts.length) return [stroke];

  const kept = pts.map((p) => !pointNearEraser(p, eraserPts, radius));
  const anyErased = kept.some((k) => !k);
  const allErased = kept.every((k) => !k);

  if (stroke.shape) {
    return allErased ? [] : anyErased ? [] : [stroke];
  }

  if (!stroke.points?.length) return [stroke];

  const pointKept = stroke.points.map((p) => !pointNearEraser(p, eraserPts, radius));
  const fragments = [];
  let current = [];

  // Plume, Pinceau : un bout coupé par la gomme n'est pas effilé.
  let startIdx = 0;
  const fragment = (pts, from, to) => {
    const f = { ...stroke, id: `${stroke.id}-f${fragments.length}`, points: pts };
    if (stroke.pen) {
      if (from > 0) f.cutStart = true;
      if (to < stroke.points.length - 1) f.cutEnd = true;
    }
    return f;
  };
  stroke.points.forEach((p, i) => {
    if (pointKept[i]) {
      if (!current.length) startIdx = i;
      current.push(p);
    } else if (current.length > 1) {
      fragments.push(fragment([...current], startIdx, i - 1));
      current = [];
    } else {
      current = [];
    }
  });
  if (current.length > 1) {
    fragments.push(fragment(current, startIdx, stroke.points.length - 1));
  }
  return fragments.length ? fragments : [];
};

export const eraseStrokes = (strokes, eraserPts, radius) => {
  const out = [];
  strokes.forEach((s) => {
    out.push(...fragmentStroke(s, eraserPts, radius));
  });
  return out;
};

/** Efface uniquement les traits ciblés (gribouillage) — les autres restent intacts */
export const eraseSelectedStrokes = (strokes, targetIds, eraserPts, radius) => {
  const targets = new Set(targetIds);
  const out = [];
  strokes.forEach((s) => {
    if (targets.has(s.id)) {
      out.push(...fragmentStroke(s, eraserPts, radius));
    } else {
      out.push(s);
    }
  });
  return out;
};

const boxHitByEraser = (box, eraserPts, radius) => {
  const w = box.width || Math.max(60, (box.text?.length || 0) * (box.size || 16) * 0.5);
  const lines = Math.max(1, (box.text || '').split('\n').length);
  const h = Math.max((box.size || 16) * 1.4, lines * (box.size || 16) * 1.35);
  const x = box.x;
  const y = box.y;

  return eraserPts.some((p) => {
    const cx = Math.max(x, Math.min(p.x, x + w));
    const cy = Math.max(y, Math.min(p.y, y + h));
    return dist(p, { x: cx, y: cy }) < radius;
  });
};

export const eraseTextBoxes = (boxes, eraserPts, radius) => {
  return (boxes || []).filter((b) => !boxHitByEraser(b, eraserPts, radius));
};

/** La gomme ne touche plus les instruments : seul « Retirer » les enlève (géométrie, décision 5). */
// eslint-disable-next-line no-unused-vars
export const eraseInstruments = (instruments, eraserPts, radius) => {
  return instruments || [];
};

/** Plus petit qu'un mot de deux lettres : on écrit, on ne raye pas. */
const MIN_SCRIBBLE_SPAN = 24;

/**
 * Rayer pour effacer, et non écrire. Un mot en cursive a autant de boucles et de
 * demi-tours qu'un gribouillis, mais il avance ; un gribouillis repasse sur place,
 * d'un bout à l'autre, dans une direction qui peut être penchée.
 */
/** Un aller couvre au moins cette part de l'étendue, dans la direction du gribouillis. */
const SWEEP_MIN_SPAN = 0.5;
/** À plat ou penché : 4 passages (3 demi-tours), de quoi exclure le « Z ». */
const FLAT = {
  angles: [0, 15, -15, 30, -30, 45],
  sweeps: 4,
  bend: 1.15,
  advance: 0.12,
  turn: Math.PI * 3,
  /** Les passages font presque tout le tracé (un « B » a aussi un grand jambage). */
  cover: 0.75,
};
/**
 * Debout, la même forme s'écrit (« mm », « uu ») : il en faut plus, pointus, et
 * serrés (la pointe avance de moins d'un dixième d'un aller à chaque passage).
 */
const STEEP = { angles: [60, 75, 90, 105, 120], sweeps: 7, bend: 1.12, advance: 0.1, turn: Math.PI * 2, cover: 0 };
/** Entourer plusieurs fois laisse le milieu vide ; rayer le traverse. */
const MIN_CENTER_SHARE = 0.06;

/** Le tracé repris à pas régulier : un geste rapide (peu de points) se juge comme un lent. */
const resample = (points, step) => {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const n = Math.max(1, Math.ceil(dist(a, b) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
};

const spanOf = (values) => {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, size: max - min };
};

/** Indices où la pointe repart dans l'autre sens, le long de `u`, d'au moins `back`. */
const turningPoints = (u, back) => {
  const turns = [];
  let dir = 0;
  let far = 0;
  for (let i = 1; i < u.length; i++) {
    if (!dir) {
      if (Math.abs(u[i] - u[0]) >= back) {
        dir = Math.sign(u[i] - u[0]);
        turns.push(0);
        far = i;
      }
    } else if ((u[i] - u[far]) * dir > 0) {
      far = i;
    } else if ((u[far] - u[i]) * dir >= back) {
      turns.push(far);
      dir = -dir;
      far = i;
    }
  }
  if (dir) turns.push(far);
  return turns;
};

/** Somme signée des virages, demi-tours francs exclus (leur sens ne veut rien dire). */
const netTurning = (points, step) => {
  let total = 0;
  let last = points[0];
  let lastAngle = null;
  for (const p of points) {
    if (dist(p, last) < step) continue;
    const angle = Math.atan2(p.y - last.y, p.x - last.x);
    if (lastAngle !== null) {
      const diff = Math.atan2(Math.sin(angle - lastAngle), Math.cos(angle - lastAngle));
      if (Math.abs(diff) < 2.6) total += diff;
    }
    lastAngle = angle;
    last = p;
  }
  return total;
};

const scratchesAlong = (pts, lengths, degrees, rule) => {
  const cos = Math.cos((degrees * Math.PI) / 180);
  const sin = Math.sin((degrees * Math.PI) / 180);
  const u = pts.map((p) => p.x * cos + p.y * sin);
  const v = pts.map((p) => p.y * cos - p.x * sin);
  const su = spanOf(u);
  if (su.size < MIN_SCRIBBLE_SPAN) return false;
  const turns = turningPoints(u, su.size * 0.2);
  let sweeps = 0;
  let along = 0;
  let across = 0;
  let covered = 0;
  for (let k = 1; k < turns.length; k++) {
    const from = turns[k - 1];
    const to = turns[k];
    const span = Math.abs(u[to] - u[from]);
    if (span < su.size * SWEEP_MIN_SPAN) continue;
    if (lengths[to] - lengths[from] > dist(pts[from], pts[to]) * rule.bend) continue;
    sweeps++;
    covered += lengths[to] - lengths[from];
    along += span;
    across += v[to] - v[from];
  }
  if (sweeps < rule.sweeps) return false;
  if (Math.abs(across) > along * rule.advance) return false;
  if (covered < lengths[lengths.length - 1] * rule.cover) return false;
  const sv = spanOf(v);
  const middle = pts.filter(
    (_, i) => Math.abs(u[i] - su.min - su.size / 2) < su.size / 4 && Math.abs(v[i] - sv.min - sv.size / 2) <= sv.size / 4
  ).length;
  return middle >= pts.length * MIN_CENTER_SHARE;
};

export const isScribbleGesture = (points) => {
  if (!points || points.length < 4) return false;
  const size = Math.max(spanOf(points.map((p) => p.x)).size, spanOf(points.map((p) => p.y)).size);
  if (size < MIN_SCRIBBLE_SPAN) return false;
  const pts = resample(points, Math.max(1.5, size / 80));
  const lengths = [0];
  for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + dist(pts[i - 1], pts[i]));
  const turning = Math.abs(netTurning(pts, Math.max(3, size / 40)));
  return [FLAT, STEEP].some((rule) => turning <= rule.turn && rule.angles.some((a) => scratchesAlong(pts, lengths, a, rule)));
};

/* ── Ce que le gribouillis efface ─────────────────────────────────── */

/** Jeu autour de la zone rayée (points de page, ~1 mm). */
const SCRATCH_MARGIN = 5;

/** La zone rayée : un rectangle penché comme le gribouillis. */
const scratchZone = (points) => {
  const n = points.length;
  const mx = points.reduce((t, p) => t + p.x, 0) / n;
  const my = points.reduce((t, p) => t + p.y, 0) / n;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  points.forEach((p) => {
    xx += (p.x - mx) ** 2;
    yy += (p.y - my) ** 2;
    xy += (p.x - mx) * (p.y - my);
  });
  const a = 0.5 * Math.atan2(2 * xy, xx - yy);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const u = (p) => p.x * cos + p.y * sin;
  const v = (p) => p.y * cos - p.x * sin;
  const su = spanOf(points.map(u));
  const sv = spanOf(points.map(v));
  return {
    u,
    v,
    length: su.size,
    top: sv.min,
    height: sv.size,
    inU: (value) => value >= su.min - SCRATCH_MARGIN && value <= su.min + su.size + SCRATCH_MARGIN,
    inV: (value) => value >= sv.min - SCRATCH_MARGIN && value <= sv.min + sv.size + SCRATCH_MARGIN,
  };
};

const intersection = (a, b, c, d) => {
  const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  if (!den) return null;
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den;
  const w = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
  return t >= 0 && t <= 1 && w >= 0 && w <= 1 ? { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) } : null;
};

/** Croisements du trait avec le gribouillis : { i: segment du trait, v: hauteur dans la zone }. */
const crossingsOf = (pts, scratchPts, zone) => {
  const out = [];
  for (let i = 1; i < pts.length; i++) {
    if (!zone.inU(zone.u(pts[i])) || !zone.inV(zone.v(pts[i]))) continue;
    for (let k = 1; k < scratchPts.length; k++) {
      const hit = intersection(pts[i - 1], pts[i], scratchPts[k - 1], scratchPts[k]);
      if (hit) out.push({ i, v: zone.v(hit) });
    }
  }
  return out;
};

/** Le trait repris à pas régulier, pression comprise : un trait à la règle n'a que deux points. */
const densify = (points, step = 3) => {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const n = Math.max(1, Math.ceil(dist(a, b) / step));
    for (let k = 1; k <= n; k++) {
      const q = { ...b, x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
      if (a.p != null && b.p != null) q.p = a.p + ((b.p - a.p) * k) / n;
      out.push(q);
    }
  }
  return out;
};

/**
 * Le sort d'un trait sous le gribouillis : [trait] intact, [] effacé, ou les morceaux
 * qui restent. Un voisin (au-dessus, au-dessous, à côté) n'a pas son milieu dans la
 * zone rayée : il reste entier. Seul un trait bien plus long que la zone (mot lié,
 * longue ligne) est coupé, à l'endroit rayé de part en part.
 */
const scratchStroke = (stroke, scratchPts, zone) => {
  const raw = stroke.shape ? sampleShapePoints(stroke) : stroke.points || [];
  if (!raw.length) return [stroke];
  const closed = stroke.shape && raw.length < 8 && stroke.shape.type !== 'line';
  const pts = densify(closed ? [...raw, raw[0]] : raw);
  const su = spanOf(pts.map(zone.u));
  const sv = spanOf(pts.map(zone.v));
  const centerIn = zone.inU(su.min + su.size / 2) && zone.inV(sv.min + sv.size / 2);
  const crossings = crossingsOf(pts, scratchPts, zone);
  if (Math.max(su.size, sv.size) < 16) {
    const touched = crossings.length > 0 || pts.some((p) => pointNearEraser(p, scratchPts, 8));
    return centerIn && touched ? [] : [stroke];
  }
  const under = pts.filter((p) => zone.inU(zone.u(p))).length / pts.length;
  if (centerIn && under >= 0.5 && crossings.length) return [];
  if (su.size <= zone.length * 1.15) return [stroke];
  // Coupe : les passages du trait dans la zone que le gribouillis traverse en son cœur.
  const cut = new Set();
  let from = null;
  for (let i = 0; i <= pts.length; i++) {
    const inside = i < pts.length && zone.inU(zone.u(pts[i]));
    if (inside && from === null) from = i;
    if (!inside && from !== null) {
      const here = crossings.filter((c) => c.i >= from && c.i < i);
      const middle = here.reduce((t, c) => t + c.v, 0) / here.length;
      if (here.length >= 3 && Math.abs(middle - zone.top - zone.height / 2) <= zone.height * 0.3) {
        for (let k = from; k < i; k++) cut.add(k);
      }
      from = null;
    }
  }
  if (!cut.size) return [stroke];
  const pieces = [];
  let start = 0;
  for (let i = 0; i <= pts.length; i++) {
    if (i < pts.length && !cut.has(i)) continue;
    if (i - start > 1) {
      const piece = { ...stroke, id: `${stroke.id}-g${pieces.length}`, points: pts.slice(start, i) };
      delete piece.shape;
      if (stroke.pen) {
        if (start > 0) piece.cutStart = true;
        if (i < pts.length) piece.cutEnd = true;
      }
      pieces.push(piece);
    }
    start = i + 1;
  }
  return pieces;
};

/** Rature d'un mot : au moins tant d'allers-retours et de croisements de l'encre. */
const CROSS_OUT = { sweeps: 6, bend: 1.7, span: 0.5, crossings: 10, overshoot: 1.15 };

/**
 * Grande rature à main levée (en biais en avançant le long du mot, en boucles) : sa
 * forme seule se confond avec « mm ». C'est l'encre dessous qui tranche : la rature
 * la traverse de part en part et la dépasse, alors qu'on écrit à sa hauteur.
 */
export const isCrossOut = (points, strokes) => {
  if (!points || points.length < 8) return false;
  const zone = scratchZone(points);
  if (zone.length < MIN_SCRIBBLE_SPAN) return false;
  const size = Math.max(zone.length, zone.height);
  const pts = resample(points, Math.max(1.5, size / 80));
  const lengths = [0];
  for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + dist(pts[i - 1], pts[i]));
  const rule = { sweeps: CROSS_OUT.sweeps, bend: CROSS_OUT.bend, span: CROSS_OUT.span, cover: 0, advance: Infinity };
  if (![0, 30, 60, 90, 120, 150].some((a) => scratchesAlong(pts, lengths, a, rule))) return false;

  // L'encre visée : celle dont le milieu est sous la rature.
  const scratchPts = densify(points, 4);
  const xs = spanOf(points.map((p) => p.x));
  const ys = spanOf(points.map((p) => p.y));
  let top = Infinity;
  let bottom = -Infinity;
  let crossed = 0;
  strokes.forEach((s) => {
    const raw = s.shape ? sampleShapePoints(s) : s.points || [];
    if (raw.length < 2) return;
    const x = spanOf(raw.map((p) => p.x));
    const y = spanOf(raw.map((p) => p.y));
    const cx = x.min + x.size / 2;
    const cy = y.min + y.size / 2;
    if (cx < xs.min || cx > xs.min + xs.size || cy < ys.min || cy > ys.min + ys.size) return;
    const hits = crossingsOf(densify(raw), scratchPts, zone).length;
    if (!hits) return;
    crossed += hits;
    top = Math.min(top, y.min);
    bottom = Math.max(bottom, y.min + y.size);
  });
  if (crossed < CROSS_OUT.crossings) return false;
  const inkHeight = bottom - top;
  // Un trait à plat (ligne de réponse) n'est pas un mot ; une encre aussi haute, on écrit dessus.
  return inkHeight >= ys.size * 0.3 && ys.size >= inkHeight * CROSS_OUT.overshoot;
};

/** Ce qui reste après un gribouillis. `changed` faux : il n'a rien rayé, c'est un dessin. */
export const scratchOut = (strokes, textBoxes, scribblePoints) => {
  const zone = scratchZone(scribblePoints);
  const scratchPts = densify(scribblePoints, 4);
  let changed = false;
  const kept = [];
  strokes.forEach((s) => {
    const left = scratchStroke(s, scratchPts, zone);
    if (left.length !== 1 || left[0] !== s) changed = true;
    kept.push(...left);
  });
  const texts = textBoxes.filter((b) => {
    const center = {
      x: b.x + (b.width || Math.max(60, (b.text?.length || 0) * (b.size || 16) * 0.5)) / 2,
      y: b.y + ((b.size || 16) * 1.4) / 2,
    };
    return !(zone.inU(zone.u(center)) && zone.inV(zone.v(center)));
  });
  return { strokes: kept, textBoxes: texts, changed: changed || texts.length !== textBoxes.length };
};
