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

/** Un gribouillis fait au moins 5 allers-retours, chacun sur plus de la moitié de sa largeur. */
const SCRIBBLE_SWEEPS = 5;
const SWEEP_MIN_WIDTH = 0.55;
/** Longueur / corde d'un aller : droit ≈ 1, demi-boucle d'une lettre ≈ 1,6. */
const SWEEP_MAX_BEND = 1.35;
/** Rotation d'ensemble au-delà de laquelle on entoure au lieu de rayer. */
const SCRIBBLE_MAX_TURN = Math.PI * 2.2;

/** Indices où la pointe repart dans l'autre sens, horizontalement, d'au moins `back`. */
const turningPoints = (points, back) => {
  const turns = [0];
  let dir = 0;
  let far = 0;
  for (let i = 1; i < points.length; i++) {
    const x = points[i].x;
    if (!dir) {
      if (Math.abs(x - points[0].x) >= back) {
        dir = Math.sign(x - points[0].x);
        far = i;
      }
    } else if ((x - points[far].x) * dir > 0) {
      far = i;
    } else if ((points[far].x - x) * dir >= back) {
      turns.push(far);
      dir = -dir;
      far = i;
    }
  }
  turns.push(far);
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

/**
 * Rayer pour effacer, et non écrire : un mot en cursive a autant de boucles et de
 * demi-tours qu'un gribouillis, mais il avance. Seuls comptent de larges
 * allers-retours presque droits (sinon le mot disparaît avec ce qu'il touche).
 */
export const isScribbleGesture = (points) => {
  if (!points || points.length < 20) return false;
  const xs = points.map((p) => p.x);
  const width = Math.max(...xs) - Math.min(...xs);
  if (width <= 28) return false;
  const turns = turningPoints(points, width * 0.2);
  let sweeps = 0;
  for (let k = 1; k < turns.length; k++) {
    const from = turns[k - 1];
    const to = turns[k];
    if (Math.abs(points[to].x - points[from].x) < width * SWEEP_MIN_WIDTH) continue;
    let length = 0;
    for (let i = from + 1; i <= to; i++) length += dist(points[i - 1], points[i]);
    if (length <= dist(points[from], points[to]) * SWEEP_MAX_BEND) sweeps++;
  }
  return sweeps >= SCRIBBLE_SWEEPS && Math.abs(netTurning(points, Math.max(3, width / 40))) <= SCRIBBLE_MAX_TURN;
};

const strokeScribbleHits = (stroke, scribblePts, radius) => {
  const pts = sampleShapePoints(stroke);
  if (!pts.length) return 0;
  let hits = 0;
  pts.forEach((p) => {
    if (pointNearEraser(p, scribblePts, radius)) hits++;
  });
  return hits;
};

/** Traits réellement touchés par le gribouillage (pas les voisins) */
export const strokesUnderScribble = (strokes, scribblePts, radius) => {
  return strokes.filter((s) => {
    const pts = sampleShapePoints(s);
    const hits = strokeScribbleHits(s, scribblePts, radius);
    const minHits = Math.max(3, Math.ceil(pts.length * 0.12));
    return hits >= minHits;
  });
};

export const scribbleWouldChangeStrokes = (strokes, scribblePts, radius, targetIds) => {
  const targets = new Set(targetIds);
  for (const s of strokes) {
    if (!targets.has(s.id)) continue;
    const frags = fragmentStroke(s, scribblePts, radius);
    if (frags.length !== 1) return true;
    if ((frags[0]?.points?.length ?? 0) !== (s.points?.length ?? 0)) return true;
  }
  return false;
};

export const textBoxesUnderScribble = (boxes, scribblePts, radius) => {
  return (boxes || []).filter((b) => boxHitByEraser(b, scribblePts, radius));
};
