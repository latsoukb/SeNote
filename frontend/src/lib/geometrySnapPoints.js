import { cmToPx } from './pageDimensions';

/**
 * Points d'accroche pour la pointe du compas et le centre du rapporteur
 * (géométrie, spec section 1) : extrémités des segments, sommets des formes,
 * centres et extrémités des arcs, intersections des traits droits.
 */
export const SNAP_RADIUS = cmToPx(0.2); // environ 2 mm sur la page
const MAX_SEGMENTS = 400; // au-delà, pas d'intersections (coût en n²)

/** Segments droits d'un trait : segment simple, côtés des formes, trait à deux points (règle). */
const segmentsOf = (s) => {
  const sh = s.shape;
  if (sh) {
    if (sh.type === 'line' || sh.type === 'arrow') return [[{ x: sh.x1, y: sh.y1 }, { x: sh.x2, y: sh.y2 }]];
    if (sh.type === 'rect') {
      const a = { x: sh.x, y: sh.y };
      const b = { x: sh.x + sh.w, y: sh.y };
      const c = { x: sh.x + sh.w, y: sh.y + sh.h };
      const d = { x: sh.x, y: sh.y + sh.h };
      return [[a, b], [b, c], [c, d], [d, a]];
    }
    if (sh.type === 'triangle') {
      const a = { x: sh.x1, y: sh.y1 };
      const b = { x: sh.x2, y: sh.y2 };
      const c = { x: sh.x3, y: sh.y3 };
      return [[a, b], [b, c], [c, a]];
    }
    if (sh.type === 'polygon') return sh.pts.map((p, i) => [p, sh.pts[(i + 1) % sh.pts.length]]);
    return [];
  }
  const pts = s.points || [];
  if (pts.length === 2) return [[pts[0], pts[1]]];
  return [];
};

const pointsOf = (s) => {
  const sh = s.shape;
  if (sh?.type === 'circle') return [{ x: sh.cx, y: sh.cy }];
  if (sh?.type === 'arc') {
    return [
      { x: sh.cx, y: sh.cy },
      { x: sh.cx + sh.r * Math.cos(sh.start), y: sh.cy + sh.r * Math.sin(sh.start) },
      { x: sh.cx + sh.r * Math.cos(sh.end), y: sh.cy + sh.r * Math.sin(sh.end) },
    ];
  }
  return [];
};

const intersect = ([p1, p2], [p3, p4]) => {
  const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
  const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
  if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) return null;
  return { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) };
};

/** Tous les points d'accroche d'une page. */
export const collectSnapPoints = (strokes = []) => {
  const segments = [];
  const points = [];
  strokes.forEach((s) => {
    if (s.type === 'highlighter') return;
    segmentsOf(s).forEach((seg) => {
      segments.push(seg);
      points.push(seg[0], seg[1]);
    });
    points.push(...pointsOf(s));
  });
  if (segments.length <= MAX_SEGMENTS) {
    for (let i = 0; i < segments.length; i += 1) {
      for (let j = i + 1; j < segments.length; j += 1) {
        const p = intersect(segments[i], segments[j]);
        if (p) points.push(p);
      }
    }
  }
  return points;
};

/** Point d'accroche le plus proche de `pos` dans le rayon, sinon null. */
export const nearestSnapPoint = (pos, points, radius = SNAP_RADIUS) => {
  let best = null;
  let bestD = radius;
  points.forEach((p) => {
    const d = Math.hypot(p.x - pos.x, p.y - pos.y);
    if (d <= bestD) {
      best = p;
      bestD = d;
    }
  });
  return best;
};

/** Segments droits d'une page (pour aligner la ligne du 0° du rapporteur). */
export const collectSegments = (strokes = []) =>
  strokes.filter((s) => s.type !== 'highlighter').flatMap(segmentsOf);
