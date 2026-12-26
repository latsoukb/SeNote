import { makeId } from './id';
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
  // Pas touché : le même trait, avec le même identifiant (la gomme repasse à chaque mouvement).
  if (pointKept.every(Boolean)) return [stroke];
  const fragments = [];
  let current = [];

  // Plume, Pinceau : un bout coupé par la gomme n'est pas effilé.
  let startIdx = 0;
  const fragment = (pts, from, to) => {
    // Identifiant neuf et court : le serveur refuse au-delà de 80 caractères.
    const f = { ...stroke, id: makeId('s'), points: pts };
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
  const h = box.height || Math.max((box.size || 16) * 1.4, lines * (box.size || 16) * 1.35);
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

/**
 * Rature d'encre, réglée sur des tracés de tablette (scratch.real.json) : au moins 3
 * allers-retours qui traversent l'encre au moins 8 fois. Ni régularité ni taille exigées :
 * une vraie rature est souvent plus basse que le mot, et en 4 passages inégaux.
 */
const CROSS_OUT = { sweeps: 3, span: 0.35, crossings: 8 };

/** Nombre d'allers, dans la direction où le tracé en compte le plus. */
const countSweeps = (points) => {
  let best = 0;
  for (let degrees = 0; degrees < 180; degrees += 15) {
    const cos = Math.cos((degrees * Math.PI) / 180);
    const sin = Math.sin((degrees * Math.PI) / 180);
    const u = points.map((p) => p.x * cos + p.y * sin);
    const { size } = spanOf(u);
    const turns = turningPoints(u, Math.max(4, size * 0.15));
    const long = turns.slice(1).filter((t, i) => Math.abs(u[t] - u[turns[i]]) >= size * CROSS_OUT.span);
    best = Math.max(best, long.length);
  }
  return best;
};

/**
 * L'encre tranche : sur du blanc rien ne peut s'effacer, et l'écriture ne repasse pas
 * en aller-retour à travers ce qui est déjà écrit.
 */
export const isCrossOut = (points, strokes) => {
  if (!points || points.length < 4) return false;
  const zone = scratchZone(points);
  if (zone.length < MIN_SCRIBBLE_SPAN || countSweeps(points) < CROSS_OUT.sweeps) return false;
  // L'encre visée : celle dont le milieu est sous la rature (pas la queue d'un « j » voisin).
  const scratchPts = densify(points, 4);
  const xs = spanOf(points.map((p) => p.x));
  const ys = spanOf(points.map((p) => p.y));
  const inside = (v, s) => v >= s.min - SCRATCH_MARGIN && v <= s.min + s.size + SCRATCH_MARGIN;
  let crossed = 0;
  strokes.forEach((s) => {
    const raw = s.shape ? sampleShapePoints(s) : s.points || [];
    if (raw.length < 2) return;
    const x = spanOf(raw.map((p) => p.x));
    const y = spanOf(raw.map((p) => p.y));
    if (!inside(x.min + x.size / 2, xs) || !inside(y.min + y.size / 2, ys)) return;
    crossed += crossingsOf(densify(raw), scratchPts, zone).length;
  });
  return crossed >= CROSS_OUT.crossings;
};

/** Points et accents d'un mot effacé : ils partent avec lui, même hors de la rature. */
const withoutOrphans = (kept, gone, zone) => {
  if (!gone.length) return kept;
  const all = gone.flatMap((s) => s.points || []);
  const x = spanOf(all.map((p) => p.x));
  const y = spanOf(all.map((p) => p.y));
  return kept.filter((s) => {
    const pts = s.points || [];
    if (!pts.length || s.shape) return true;
    const sx = spanOf(pts.map((p) => p.x));
    const sy = spanOf(pts.map((p) => p.y));
    if (Math.max(sx.size, sy.size) >= 8) return true;
    const c = { x: sx.min + sx.size / 2, y: sy.min + sy.size / 2 };
    // Pas le bas du mot : c'est là que tombent les points de la ligne du dessous.
    return !(zone.inU(zone.u(c)) && c.x >= x.min && c.x <= x.min + x.size && c.y >= y.min && c.y <= y.min + y.size * 0.8);
  });
};

/** Ce qui reste après un gribouillis. `changed` faux : il n'a rien rayé, c'est un dessin. */
export const scratchOut = (strokes, textBoxes, scribblePoints) => {
  const zone = scratchZone(scribblePoints);
  const scratchPts = densify(scribblePoints, 4);
  let changed = false;
  let kept = [];
  const gone = [];
  strokes.forEach((s) => {
    const left = scratchStroke(s, scratchPts, zone);
    if (left.length !== 1 || left[0] !== s) changed = true;
    if (!left.length && s.points) gone.push(s);
    kept.push(...left);
  });
  kept = withoutOrphans(kept, gone, zone);
  const texts = textBoxes.filter((b) => {
    const center = {
      x: b.x + (b.width || Math.max(60, (b.text?.length || 0) * (b.size || 16) * 0.5)) / 2,
      y: b.y + (b.height || (b.size || 16) * 1.4) / 2,
    };
    return !(zone.inU(zone.u(center)) && zone.inV(zone.v(center)));
  });
  return { strokes: kept, textBoxes: texts, changed: changed || texts.length !== textBoxes.length };
};

/** Traits découpés par une ancienne version (identifiant trop long pour le serveur) : identifiant neuf. */
export const repairStrokeIds = (nb) => {
  const long = (s) => s.id?.length > 80;
  if (!nb.sections?.some((sec) => sec.pages?.some((p) => p.strokes?.some(long)))) return nb;
  return {
    ...nb,
    sections: nb.sections.map((sec) => ({
      ...sec,
      pages: sec.pages.map((p) => (p.strokes?.some(long) ? { ...p, strokes: p.strokes.map((s) => (long(s) ? { ...s, id: makeId('s') } : s)) } : p)),
    })),
  };
};
