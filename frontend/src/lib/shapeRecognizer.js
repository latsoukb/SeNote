import { arrowShape, shapeToPoints, snapSegment, SNAP_DEG } from './shapeGeometry';

/**
 * Formes automatiques : ligne, flèche, cercle, ellipse, carré, rectangle, triangle, losange,
 * pentagone, étoile, cœur. Renvoie `{ kind, shape, points }` ou null (le trait reste tel quel).
 * Méthode : on ajuste chaque forme candidate sur le tracé et on garde celle qui colle le mieux ;
 * les côtés sont recalculés par leur partie droite, donc les coins arrondis à la main redeviennent nets.
 */
export const MIN_SHAPE_SIZE = 45; // environ 1 cm sur la page
/** Écart moyen admis entre le tracé et la forme, en part de sa taille. Au-delà : ce n'est pas une forme. */
const MAX_ERROR = 0.045;

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mean = (values) => values.reduce((t, v) => t + v, 0) / (values.length || 1);
const pathLength = (pts) => pts.reduce((t, p, i) => (i ? t + dist(pts[i - 1], p) : 0), 0);

const bounds = (pts) => {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
};

/** `n` points régulièrement espacés : un geste lent et un geste rapide se jugent pareil. */
const resample = (pts, n) => {
  const step = pathLength(pts) / (n - 1);
  if (!step) return pts;
  const out = [pts[0]];
  let carried = 0;
  for (let i = 1; i < pts.length; i += 1) {
    let a = pts[i - 1];
    const b = pts[i];
    let d = dist(a, b);
    while (carried + d >= step && d > 0) {
      const k = (step - carried) / d;
      a = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      out.push(a);
      d = dist(a, b);
      carried = 0;
    }
    carried += d;
  }
  if (out.length < n) out.push(pts[pts.length - 1]);
  return out;
};

const segmentDistance = (p, a, b) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const outlineDistance = (p, outline) => {
  let best = Infinity;
  for (let i = 1; i < outline.length; i += 1) best = Math.min(best, segmentDistance(p, outline[i - 1], outline[i]));
  return best;
};

/** Écart dans les deux sens : le tracé suit la forme, et la forme n'invente rien. */
const fitError = (pts, outline, size) => {
  const samples = resample(outline, 96);
  return (mean(pts.map((p) => outlineDistance(p, outline))) + mean(samples.map((p) => outlineDistance(p, pts)))) / 2 / size;
};

/* ── Ligne et flèche (tracés ouverts) ─────────────────────────────── */

const isStraight = (pts, tolerance = 0.06) => {
  const a = pts[0];
  const b = pts[pts.length - 1];
  const chord = dist(a, b);
  return pathLength(pts) <= chord * 1.2 && pts.every((p) => segmentDistance(p, a, b) <= Math.max(7, chord * tolerance));
};

const lineShape = (a, b) => {
  const [p, q] = snapSegment(a, b, SNAP_DEG);
  return { type: 'line', x1: p.x, y1: p.y, x2: q.x, y2: q.y };
};

/** Flèche d'un seul trait : la hampe, puis les deux ailes de la pointe sans lever. */
const arrowFrom = (pts) => {
  const from = pts.map((p) => dist(pts[0], p));
  const far = Math.max(...from);
  let tip = from.findIndex((d) => d >= far * 0.93);
  while (tip + 1 < pts.length && from[tip + 1] >= from[tip]) tip += 1;
  const shaft = pts.slice(0, tip + 1);
  const head = pts.slice(tip);
  const length = dist(pts[0], pts[tip]);
  if (length < 80 || shaft.length < 3 || !isStraight(shaft, 0.07)) return null;
  const headLength = pathLength(head);
  if (headLength < length * 0.2 || headLength > length * 2.2) return null;
  const u = { x: (pts[tip].x - pts[0].x) / length, y: (pts[tip].y - pts[0].y) / length };
  const along = head.map((p) => (p.x - pts[0].x) * u.x + (p.y - pts[0].y) * u.y);
  const side = head.map((p) => (p.y - pts[0].y) * u.x - (p.x - pts[0].x) * u.y);
  if (head.some((p) => dist(p, pts[tip]) > length * 0.45) || Math.max(...along) > length * 1.12) return null;
  if (Math.max(...side) < length * 0.06 || Math.min(...side) > -length * 0.06) return null;
  const [a, b] = snapSegment(pts[0], pts[tip], SNAP_DEG);
  const barb = Math.max(...head.map((p) => dist(p, pts[tip])));
  return arrowShape(a, b, Math.max(length * 0.12, Math.min(barb, length * 0.3)));
};

/* ── Étoile et cœur ───────────────────────────────────────────────── */

/** Sommets et creux de la distance au centre, en tournant le long du tracé. */
const radialTurns = (pts, center) => {
  const r = pts.map((p) => dist(p, center));
  const max = Math.max(...r);
  const delta = max * 0.2;
  // On part du creux le plus profond : le tracé est fermé, aucun sommet n'est coupé en deux.
  const start = r.indexOf(Math.min(...r));
  const peaks = [];
  const troughs = [r[start]];
  let rising = true;
  let best = start;
  for (let k = 1; k <= pts.length; k += 1) {
    const i = (start + k) % pts.length;
    if (rising ? r[i] > r[best] : r[i] < r[best]) best = i;
    else if (Math.abs(r[i] - r[best]) > delta) {
      if (rising) peaks.push(best);
      else troughs.push(r[best]);
      rising = !rising;
      best = i;
    }
  }
  return { peaks, troughs, r };
};

const starFrom = (pts, box) => {
  const { peaks, troughs, r } = radialTurns(pts, { x: box.cx, y: box.cy });
  if (peaks.length !== 5 || mean(troughs) > mean(peaks.map((i) => r[i])) * 0.68) return null;
  const tips = peaks.map((i) => pts[i]);
  const center = { x: mean(tips.map((p) => p.x)), y: mean(tips.map((p) => p.y)) };
  const angles = tips.map((p) => Math.atan2(p.y - center.y, p.x - center.x));
  const R = mean(tips.map((p) => dist(p, center)));
  let phase = Math.atan2(mean(angles.map((a) => Math.sin(5 * a))), mean(angles.map((a) => Math.cos(5 * a)))) / 5;
  const upright = -Math.PI / 10; // une pointe en haut
  if (Math.abs(phase - upright) < 0.2) phase = upright;
  // Étoile tracée d'un trait croisé (on saute une pointe) ou par son contour.
  const step = mean(angles.map((a, i) => Math.abs(Math.atan2(Math.sin(angles[(i + 1) % 5] - a), Math.cos(angles[(i + 1) % 5] - a)))));
  const at = (angle, radius) => ({ x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) });
  const vertices =
    step > (Math.PI * 3) / 5
      ? [0, 2, 4, 1, 3].map((k) => at(phase + (k * 2 * Math.PI) / 5, R))
      : Array.from({ length: 10 }, (_, k) => {
          const inner = Math.max(0.35, Math.min(0.55, mean(pts.map((p) => dist(p, center)).filter((d) => d < R * 0.6)) / R || 0.4));
          return at(phase + (k * Math.PI) / 5, k % 2 ? R * inner : R);
        });
  return { type: 'polygon', kind: 'star', pts: vertices };
};

const isHeart = (pts, box) => {
  const aspect = box.w / (box.h || 1);
  if (aspect < 0.75 || aspect > 1.45) return false;
  const upper = (p) => p.y < box.minY + box.h * 0.5;
  const left = pts.filter((p) => p.x < box.cx && upper(p));
  const right = pts.filter((p) => p.x > box.cx && upper(p));
  if (left.length < 3 || right.length < 3) return false;
  const lobeL = Math.min(...left.map((p) => p.y));
  const lobeR = Math.min(...right.map((p) => p.y));
  if (Math.abs(lobeL - lobeR) > box.h * 0.22) return false; // deux lobes à peu près égaux
  // Le creux du haut : là où le tracé coupe l'axe vertical du milieu, dans la moitié haute.
  const crossings = [];
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    if ((a.x - box.cx) * (b.x - box.cx) <= 0 && a.x !== b.x) {
      const y = a.y + ((b.y - a.y) * (box.cx - a.x)) / (b.x - a.x);
      if (y < box.minY + box.h * 0.5) crossings.push(y);
    }
  }
  if (!crossings.length) return false;
  const dip = Math.min(...crossings) - Math.min(lobeL, lobeR);
  if (dip < box.h * 0.1 || dip > box.h * 0.45) return false;
  const bottom = pts.reduce((m, p) => (p.y > m.y ? p : m), pts[0]);
  if (Math.abs(bottom.x - box.cx) > box.w * 0.24) return false; // la pointe du bas, au centre
  const widest = [pts.reduce((m, p) => (p.x < m.x ? p : m), pts[0]), pts.reduce((m, p) => (p.x > m.x ? p : m), pts[0])];
  return !widest.some((p) => p.y > box.minY + box.h * 0.68);
};

/* ── Polygones ────────────────────────────────────────────────────── */

const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const convexHull = (points) => {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list) => {
    const out = [];
    list.forEach((p) => {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    });
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
};

/** Les `k` sommets de l'enveloppe qui enferment la plus grande surface : les coins du polygone. */
const corners = (hull, k) => {
  const n = hull.length;
  if (n < k) return null;
  const area = (idx) => Math.abs(idx.reduce((t, i, j) => t + cross({ x: 0, y: 0 }, hull[i], hull[idx[(j + 1) % k]]), 0));
  let best = null;
  for (let offset = 0; offset < Math.ceil(n / k); offset += 1) {
    const idx = Array.from({ length: k }, (_, j) => (offset + Math.floor((j * n) / k)) % n);
    for (let moved = true, pass = 0; moved && pass < 20; pass += 1) {
      moved = false;
      for (let j = 0; j < k; j += 1) {
        const prev = idx[(j + k - 1) % k];
        const next = idx[(j + 1) % k];
        for (let i = (prev + 1) % n; i !== next; i = (i + 1) % n) {
          if (Math.abs(cross(hull[prev], hull[i], hull[next])) > Math.abs(cross(hull[prev], hull[idx[j]], hull[next])) + 1e-6) {
            idx[j] = i;
            moved = true;
          }
        }
      }
    }
    if (!best || area(idx) > area(best)) best = idx;
  }
  return best.map((i) => hull[i]);
};

/** Droite moyenne (point + direction) d'un nuage de points. */
const fitAxis = (pts) => {
  const x = mean(pts.map((p) => p.x));
  const y = mean(pts.map((p) => p.y));
  const xx = mean(pts.map((p) => (p.x - x) ** 2));
  const yy = mean(pts.map((p) => (p.y - y) ** 2));
  const xy = mean(pts.map((p) => (p.x - x) * (p.y - y)));
  const a = 0.5 * Math.atan2(2 * xy, xx - yy);
  return { x, y, dx: Math.cos(a), dy: Math.sin(a) };
};

/** Coins nets : chaque côté est mesuré sur sa partie droite, puis les côtés voisins sont prolongés. */
const sharpen = (vertices, pts, size) => {
  const k = vertices.length;
  const sides = vertices.map((a, j) => {
    const b = vertices[(j + 1) % k];
    const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
    const near = pts.filter((p) => {
      const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len2;
      return t > 0.22 && t < 0.78 && segmentDistance(p, a, b) < size * 0.09;
    });
    return near.length > 3 ? fitAxis(near) : { x: a.x, y: a.y, dx: b.x - a.x, dy: b.y - a.y };
  });
  return vertices.map((v, j) => {
    const p = sides[(j + k - 1) % k];
    const q = sides[j];
    const den = p.dx * q.dy - p.dy * q.dx;
    if (Math.abs(den) < 1e-6) return v;
    const t = ((q.x - p.x) * q.dy - (q.y - p.y) * q.dx) / den;
    const corner = { x: p.x + p.dx * t, y: p.y + p.dy * t };
    return dist(corner, v) < size * 0.2 ? corner : v;
  });
};

/** Les côtés presque horizontaux ou verticaux le deviennent tout à fait. */
const snapSides = (vertices) => {
  const out = vertices.map((p) => ({ x: p.x, y: p.y }));
  out.forEach((a, j) => {
    const b = out[(j + 1) % out.length];
    const [p, q] = snapSegment(a, b, SNAP_DEG);
    Object.assign(a, p);
    Object.assign(b, q);
  });
  return out;
};

const quadShape = (vertices, box, size) => {
  const middles = [
    { x: box.cx, y: box.minY },
    { x: box.maxX, y: box.cy },
    { x: box.cx, y: box.maxY },
    { x: box.minX, y: box.cy },
  ];
  if (middles.every((m) => vertices.some((v) => dist(v, m) < size * 0.18))) return { type: 'polygon', kind: 'diamond', pts: middles };
  const axisAligned = vertices.every((a, j) => {
    const b = vertices[(j + 1) % 4];
    const angle = Math.abs((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) % 90;
    return Math.min(angle, 90 - angle) <= 12;
  });
  if (!axisAligned) return { type: 'polygon', kind: 'quad', pts: snapSides(vertices) };
  const xs = vertices.map((v) => v.x).sort((a, b) => a - b);
  const ys = vertices.map((v) => v.y).sort((a, b) => a - b);
  let x = (xs[0] + xs[1]) / 2;
  let y = (ys[0] + ys[1]) / 2;
  let w = (xs[2] + xs[3]) / 2 - x;
  let h = (ys[2] + ys[3]) / 2 - y;
  if (Math.min(w, h) / Math.max(w, h) > 0.87) {
    const s = (w + h) / 2;
    x += (w - s) / 2;
    y += (h - s) / 2;
    w = s;
    h = s;
  }
  return { type: 'rect', x, y, w, h };
};

const pentagonShape = (vertices) => {
  const center = { x: mean(vertices.map((p) => p.x)), y: mean(vertices.map((p) => p.y)) };
  const radii = vertices.map((p) => dist(p, center));
  const sides = vertices.map((p, i) => dist(p, vertices[(i + 1) % 5]));
  const R = mean(radii);
  const regular = sides.every((s) => Math.abs(s - mean(sides)) < mean(sides) * 0.22) && radii.every((r) => Math.abs(r - R) < R * 0.15);
  if (!regular) return { type: 'polygon', kind: 'pentagon', pts: snapSides(vertices) };
  const angles = vertices.map((p) => Math.atan2(p.y - center.y, p.x - center.x));
  let phase = Math.atan2(mean(angles.map((a) => Math.sin(5 * a))), mean(angles.map((a) => Math.cos(5 * a)))) / 5;
  // Pointe en haut ou en bas quand le tracé en est proche.
  [-Math.PI / 10, Math.PI / 10].forEach((target) => {
    if (Math.abs(phase - target) < 0.2) phase = target;
  });
  return {
    type: 'polygon',
    kind: 'pentagon',
    pts: Array.from({ length: 5 }, (_, k) => ({ x: center.x + R * Math.cos(phase + (k * 2 * Math.PI) / 5), y: center.y + R * Math.sin(phase + (k * 2 * Math.PI) / 5) })),
  };
};

const ellipseShape = (box) => {
  let rx = box.w / 2;
  let ry = box.h / 2;
  if (Math.min(rx, ry) / Math.max(rx, ry) > 0.84) rx = ry = (rx + ry) / 2;
  return { type: 'circle', cx: box.cx, cy: box.cy, r: (rx + ry) / 2, rx, ry };
};

/** Cercle / ellipse, triangle, quadrilatère ou pentagone : celui qui colle le mieux au tracé. */
const roundOrPolygon = (pts, box, size) => {
  const hull = convexHull(pts);
  const polygons = [3, 4, 5].map((k) => {
    const found = corners(hull, k);
    if (!found) return { k, error: Infinity };
    const vertices = sharpen(found, pts, size);
    return { k, vertices, error: fitError(pts, [...vertices, vertices[0]], size) };
  });
  // Un côté de plus colle toujours un peu mieux : il doit le faire nettement pour être retenu.
  let poly = polygons[0];
  polygons.slice(1).forEach((next) => {
    if (next.error * 1.35 + 0.002 < poly.error) poly = next;
  });
  const ellipse = ellipseShape(box);
  const ellipseError = fitError(pts, shapeToPoints(ellipse), size);
  if (poly.error < ellipseError * 0.85) {
    if (poly.error > MAX_ERROR) return null;
    if (poly.k === 4) return quadShape(poly.vertices, box, size);
    if (poly.k === 5) return pentagonShape(poly.vertices);
    const [a, b, c] = snapSides(poly.vertices);
    return { type: 'triangle', x1: a.x, y1: a.y, x2: b.x, y2: b.y, x3: c.x, y3: c.y };
  }
  return ellipseError <= MAX_ERROR ? ellipse : null;
};

const kindOf = (shape) => {
  if (shape.type === 'polygon') return shape.kind;
  if (shape.type === 'circle' && shape.rx !== shape.ry) return 'ellipse';
  return shape.type;
};

const classify = (raw) => {
  const box = bounds(raw);
  const size = Math.max(box.w, box.h);
  if (size < MIN_SHAPE_SIZE) return null;
  let pts = resample(raw, 128);
  // Fermé : le tracé revient près de son départ, quitte à le dépasser un peu.
  const tail = Math.floor(pts.length * 0.8);
  let joint = pts.length - 1;
  for (let i = tail; i < pts.length; i += 1) if (dist(pts[i], pts[0]) < dist(pts[joint], pts[0])) joint = i;
  const closed = dist(pts[joint], pts[0]) < size * 0.25 && pathLength(pts) > size * 2;
  if (!closed) {
    if (isStraight(pts)) return lineShape(pts[0], pts[pts.length - 1]);
    return arrowFrom(pts);
  }
  if (Math.min(box.w, box.h) < 30) return null;
  pts = [...pts.slice(0, joint + 1), pts[0]];
  pts = resample(pts, 128);
  const star = starFrom(pts, box);
  if (star) return star;
  if (isHeart(pts, box)) return { type: 'heart', x: box.minX, y: box.minY, w: box.w, h: box.h };
  return roundOrPolygon(pts, box, size);
};

export const recognizeShape = (points) => {
  if (!points || points.length < 16) return null;
  const shape = classify(points);
  return shape ? { kind: kindOf(shape), shape, points: shapeToPoints(shape) } : null;
};
