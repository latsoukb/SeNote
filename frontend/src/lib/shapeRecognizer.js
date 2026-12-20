import { detectShape, looksLikeHandwriting } from './shapeDetection';
import { shapeToPoints } from './shapeGeometry';

/**
 * Formes automatiques : un tracé fermé (cercle, rectangle, triangle, losange, cœur) ou une ligne
 * devient une forme propre. S'appuie sur `detectShape` pour cercle / rectangle / triangle / ligne et
 * ajoute le losange et le cœur. Ne touche jamais à une écriture (`looksLikeHandwriting`).
 * Renvoie `{ kind, points, shape? }` ou null.
 */
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const bounds = (pts) => {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  pts.forEach((p) => {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  });
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
};

/** Douglas-Peucker. */
const simplify = (pts, eps) => {
  if (pts.length < 3) return pts;
  const a = pts[0];
  const b = pts[pts.length - 1];
  let idx = -1;
  let max = 0;
  const len = dist(a, b) || 1e-6;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const d = Math.abs((b.x - a.x) * (a.y - pts[i].y) - (a.x - pts[i].x) * (b.y - a.y)) / len;
    if (d > max) {
      max = d;
      idx = i;
    }
  }
  if (max <= eps) return [a, b];
  return [...simplify(pts.slice(0, idx + 1), eps).slice(0, -1), ...simplify(pts.slice(idx), eps)];
};

const heartPoints = (box, n = 96) => {
  const pts = [];
  for (let i = 0; i <= n; i += 1) {
    const t = (i / n) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    pts.push({ x, y });
  }
  const b = bounds(pts);
  return pts.map((p) => ({ x: box.minX + ((p.x - b.minX) / b.w) * box.w, y: box.minY + ((p.y - b.minY) / b.h) * box.h }));
};

const isHeart = (pts, box, size) => {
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
  if (widest.some((p) => p.y > box.minY + box.h * 0.68)) return false;
  return size > 0;
};

const isDiamond = (pts, box, size) => {
  const eps = size * 0.09;
  let poly = simplify(pts, eps);
  if (poly.length > 2 && dist(poly[0], poly[poly.length - 1]) < size * 0.25) poly = poly.slice(0, -1);
  if (poly.length !== 4) return false;
  const targets = [
    { x: box.cx, y: box.minY },
    { x: box.maxX, y: box.cy },
    { x: box.cx, y: box.maxY },
    { x: box.minX, y: box.cy },
  ];
  const used = new Set();
  return targets.every((t) => {
    let best = -1;
    let bd = Infinity;
    poly.forEach((v, i) => {
      const d = dist(v, t);
      if (!used.has(i) && d < bd) {
        bd = d;
        best = i;
      }
    });
    used.add(best);
    return bd < size * 0.22;
  });
};

const diamondPoints = (box) => {
  const v = [
    { x: box.cx, y: box.minY },
    { x: box.maxX, y: box.cy },
    { x: box.cx, y: box.maxY },
    { x: box.minX, y: box.cy },
  ];
  const out = [];
  for (let i = 0; i < 4; i += 1) {
    const a = v[i];
    const b = v[(i + 1) % 4];
    for (let k = 0; k < 12; k += 1) out.push({ x: a.x + ((b.x - a.x) * k) / 12, y: a.y + ((b.y - a.y) * k) / 12 });
  }
  out.push({ ...v[0] });
  return out;
};

export const MIN_SHAPE_SIZE = 70;

export const recognizeShape = (points) => {
  if (!points || points.length < 16) return null;
  const box = bounds(points);
  const size = Math.max(box.w, box.h);
  if (size < MIN_SHAPE_SIZE) return null;
  const closed = dist(points[0], points[points.length - 1]) < size * 0.3;
  // Les angles d'un polygone fermé ressemblent à des « reprises » d'écriture : le garde ne vaut que pour les tracés ouverts.
  if (!closed && looksLikeHandwriting(points)) return null;
  if (closed) {
    if (isHeart(points, box, size)) return { kind: 'heart', points: heartPoints(box) };
    if (isDiamond(points, box, size)) return { kind: 'diamond', points: diamondPoints(box) };
  }
  const shape = detectShape(points);
  if (!shape) return null;
  const pts = shapeToPoints(shape);
  return pts?.length ? { kind: shape.type, shape, points: pts } : null;
};
