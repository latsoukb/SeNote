/** Utilitaires de rendu et d'édition des formes reconnues */

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Arc de compas : { cx, cy, r, start, end, ccw }. Un tour complet est un cercle. */
export const isFullArc = (sh) => Math.abs(sh.end - sh.start) >= Math.PI * 2 - 1e-3;
export const arcPoints = (sh, step = Math.PI / 48) => {
  const sweep = isFullArc(sh) ? Math.PI * 2 : sh.end - sh.start;
  const n = Math.max(8, Math.ceil(Math.abs(sweep) / step));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = sh.start + (sweep * i) / n;
    return { x: sh.cx + sh.r * Math.cos(a), y: sh.cy + sh.r * Math.sin(a) };
  });
};

/** Écart sous lequel un trait est tenu pour horizontal ou vertical au redressement. */
export const SNAP_DEG = 10;
/** Plus fin en déplaçant une extrémité : là, l'écart est voulu. */
export const HANDLE_SNAP_DEG = 4;

/** Segment presque horizontal ou vertical : mis d'aplomb autour de son milieu (ou de `a` si `keepA`). */
export const snapSegment = (a, b, degrees, keepA = false) => {
  const angle = (Math.atan2(Math.abs(b.y - a.y), Math.abs(b.x - a.x)) * 180) / Math.PI;
  if (angle <= degrees) {
    const y = keepA ? a.y : (a.y + b.y) / 2;
    return [{ x: a.x, y }, { x: b.x, y }];
  }
  if (angle >= 90 - degrees) {
    const x = keepA ? a.x : (a.x + b.x) / 2;
    return [{ x, y: a.y }, { x, y: b.y }];
  }
  return [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
};

/** Flèche de `a` vers la pointe `b` ; les ailes s'écartent de 28° de la hampe. */
export const arrowShape = (a, b, head) => {
  const back = Math.atan2(a.y - b.y, a.x - b.x);
  const wing = (turn) => ({ x: b.x + head * Math.cos(back + turn), y: b.y + head * Math.sin(back + turn) });
  return { type: 'arrow', x1: a.x, y1: a.y, x2: b.x, y2: b.y, head, headLeft: wing(0.49), headRight: wing(-0.49) };
};

/** Cœur inscrit dans la boîte { x, y, w, h }. */
const HEART = (() => {
  const raw = Array.from({ length: 97 }, (_, i) => {
    const t = (i / 96) * Math.PI * 2;
    return { x: 16 * Math.sin(t) ** 3, y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) };
  });
  const xs = raw.map((p) => p.x);
  const ys = raw.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const w = Math.max(...xs) - x;
  const h = Math.max(...ys) - y;
  return raw.map((p) => ({ x: (p.x - x) / w, y: (p.y - y) / h }));
})();
/** Hauteur (0 à 1) du creux entre les deux lobes. */
const HEART_DIP = HEART[0].y;

export const drawShape = (ctx, sh) => {
  if (!sh) return;
  ctx.beginPath();
  if (sh.type === 'line') {
    ctx.moveTo(sh.x1, sh.y1);
    ctx.lineTo(sh.x2, sh.y2);
  } else if (sh.type === 'circle') {
    const rx = sh.rx ?? sh.r;
    const ry = sh.ry ?? sh.r;
    ctx.ellipse(sh.cx, sh.cy, rx, ry, 0, 0, Math.PI * 2);
  } else if (sh.type === 'rect') {
    ctx.rect(sh.x, sh.y, sh.w, sh.h);
  } else if (sh.type === 'triangle') {
    ctx.moveTo(sh.x1, sh.y1);
    ctx.lineTo(sh.x2, sh.y2);
    ctx.lineTo(sh.x3, sh.y3);
    ctx.closePath();
  } else if (sh.type === 'arrow') {
    shapeVertices(sh).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  } else if (sh.type === 'polygon' || sh.type === 'heart') {
    shapeVertices(sh).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  } else if (sh.type === 'arc') {
    if (isFullArc(sh)) ctx.arc(sh.cx, sh.cy, sh.r, 0, Math.PI * 2);
    else ctx.arc(sh.cx, sh.cy, sh.r, sh.start, sh.end, Boolean(sh.ccw));
  }
  ctx.stroke();
};

/** Points à saisir pour réajuster une forme : extrémités et sommets. Les arcs du compas n'en ont pas. */
export const getShapeHandles = (sh) => {
  if (!sh) return [];
  if (sh.type === 'rect') {
    const { x, y, w, h } = sh;
    return [
      { id: 'tl', x, y },
      { id: 'tr', x: x + w, y },
      { id: 'br', x: x + w, y: y + h },
      { id: 'bl', x, y: y + h },
    ];
  }
  if (sh.type === 'circle' || sh.type === 'heart') {
    const heart = sh.type === 'heart';
    const rx = heart ? sh.w / 2 : sh.rx ?? sh.r;
    const ry = heart ? sh.h / 2 : sh.ry ?? sh.r;
    const cx = heart ? sh.x + rx : sh.cx;
    const cy = heart ? sh.y + ry : sh.cy;
    return [
      { id: 't', x: cx, y: heart ? sh.y + sh.h * HEART_DIP : cy - ry },
      { id: 'r', x: cx + rx, y: heart ? sh.y + sh.h * 0.3 : cy },
      { id: 'b', x: cx, y: cy + ry },
      { id: 'l', x: cx - rx, y: heart ? sh.y + sh.h * 0.3 : cy },
    ];
  }
  if (sh.type === 'triangle') {
    return [
      { id: 'v1', x: sh.x1, y: sh.y1 },
      { id: 'v2', x: sh.x2, y: sh.y2 },
      { id: 'v3', x: sh.x3, y: sh.y3 },
    ];
  }
  if (sh.type === 'polygon') return sh.pts.map((p, i) => ({ id: `v${i}`, x: p.x, y: p.y }));
  if (sh.type === 'line' || sh.type === 'arrow') {
    return [
      { id: 'p1', x: sh.x1, y: sh.y1 },
      { id: 'p2', x: sh.x2, y: sh.y2 },
    ];
  }
  return [];
};

/** Plus petit côté qu'une forme garde quand on la réajuste. */
const MIN_SIDE = 12;

export const updateShapeFromHandle = (sh, handleId, pos) => {
  if (!sh) return sh;

  if (sh.type === 'rect' || sh.type === 'heart') {
    let left = sh.x;
    let top = sh.y;
    let right = sh.x + sh.w;
    let bottom = sh.y + sh.h;
    const heart = sh.type === 'heart';
    if (handleId === 'l' || handleId === 'tl' || handleId === 'bl') left = Math.min(pos.x, right - MIN_SIDE);
    if (handleId === 'r' || handleId === 'tr' || handleId === 'br') right = Math.max(pos.x, left + MIN_SIDE);
    // Le creux du cœur est un peu sous le haut de sa boîte.
    if (handleId === 't') top = Math.min(heart ? (pos.y - bottom * HEART_DIP) / (1 - HEART_DIP) : pos.y, bottom - MIN_SIDE);
    if (handleId === 'tl' || handleId === 'tr') top = Math.min(pos.y, bottom - MIN_SIDE);
    if (handleId === 'b' || handleId === 'bl' || handleId === 'br') bottom = Math.max(pos.y, top + MIN_SIDE);
    return { ...sh, x: left, y: top, w: right - left, h: bottom - top };
  }

  if (sh.type === 'circle') {
    const rx = handleId === 'l' || handleId === 'r' ? Math.max(8, Math.abs(pos.x - sh.cx)) : sh.rx ?? sh.r;
    const ry = handleId === 't' || handleId === 'b' ? Math.max(8, Math.abs(pos.y - sh.cy)) : sh.ry ?? sh.r;
    return { ...sh, rx, ry, r: (rx + ry) / 2 };
  }

  if (sh.type === 'triangle') {
    const n = handleId.slice(1);
    return { ...sh, [`x${n}`]: pos.x, [`y${n}`]: pos.y };
  }

  if (sh.type === 'polygon') {
    const i = Number(handleId.slice(1));
    return { ...sh, pts: sh.pts.map((p, k) => (k === i ? { x: pos.x, y: pos.y } : p)) };
  }

  if (sh.type === 'line' || sh.type === 'arrow') {
    const first = handleId === 'p1';
    const other = first ? { x: sh.x2, y: sh.y2 } : { x: sh.x1, y: sh.y1 };
    const moved = snapSegment(other, pos, HANDLE_SNAP_DEG, true)[1];
    const [a, b] = first ? [moved, other] : [other, moved];
    if (sh.type === 'arrow') return { ...arrowShape(a, b, sh.head ?? 24) };
    return { ...sh, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  }

  return sh;
};

const perpendicularDist = (p, a, b) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return dist(p, { x: a.x + t * dx, y: a.y + t * dy });
};

export const hitTestStroke = (stroke, pos, threshold = 14) => {
  if (!stroke) return false;
  if (stroke.shape) return hitTestShape(stroke.shape, pos, threshold);
  const pts = stroke.points || [];
  const tol = threshold + (stroke.thickness || 2) * 0.6;
  for (let i = 1; i < pts.length; i++) {
    if (perpendicularDist(pos, pts[i - 1], pts[i]) < tol) return true;
  }
  if (pts.length === 1 && dist(pos, pts[0]) < tol) return true;
  return false;
};

export const getStrokeBounds = (stroke) => {
  if (!stroke) return null;
  if (stroke.shape) {
    const pts = shapeToPoints(stroke.shape);
    if (!pts.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach((p) => {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    });
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }
  const pts = stroke.points || [];
  if (!pts.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  pts.forEach((p) => {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  });
  const pad = (stroke.thickness || 2) * (stroke.pen ? 1.5 : 0.5);
  return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
};

export const moveStroke = (stroke, dx, dy) => {
  if (!stroke) return stroke;
  if (stroke.shape) {
    const sh = { ...stroke.shape };
    if (sh.type === 'line') {
      sh.x1 += dx; sh.y1 += dy; sh.x2 += dx; sh.y2 += dy;
    } else if (sh.type === 'circle') {
      sh.cx += dx; sh.cy += dy;
    } else if (sh.type === 'rect') {
      sh.x += dx; sh.y += dy;
    } else if (sh.type === 'triangle') {
      sh.x1 += dx; sh.y1 += dy; sh.x2 += dx; sh.y2 += dy; sh.x3 += dx; sh.y3 += dy;
    } else if (sh.type === 'arc') {
      sh.cx += dx; sh.cy += dy;
    } else if (sh.type === 'arrow') {
      const by = (p) => ({ x: p.x + dx, y: p.y + dy });
      sh.x1 += dx; sh.y1 += dy; sh.x2 += dx; sh.y2 += dy;
      sh.headLeft = by(sh.headLeft); sh.headRight = by(sh.headRight);
    } else if (sh.type === 'polygon') {
      sh.pts = sh.pts.map((p) => ({ x: p.x + dx, y: p.y + dy }));
    } else if (sh.type === 'heart') {
      sh.x += dx; sh.y += dy;
    }
    return { ...stroke, shape: sh, points: shapeToPoints(sh) };
  }
  return {
    ...stroke,
    points: (stroke.points || []).map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
  };
};

export const hitTestShape = (sh, pos, threshold = 14) => {
  const pts = shapeVertices(sh);
  for (let i = 1; i < pts.length; i += 1) {
    if (perpendicularDist(pos, pts[i - 1], pts[i]) < threshold) return true;
  }
  return false;
};

/** `pos` à l'intérieur d'une forme fermée. */
export const isInsideShape = (sh, pos) => {
  if (!sh || sh.type === 'line' || sh.type === 'arrow' || sh.type === 'arc') return false;
  const pts = shapeVertices(sh);
  let inside = false;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a.y > pos.y !== b.y > pos.y && pos.x < ((b.x - a.x) * (pos.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};

/** La forme nette la plus haute sous `pos` qui se réajuste, ou null. */
export const shapeStrokeAt = (strokes, pos, threshold, { inside = false } = {}) => {
  const shapes = (strokes || []).filter((s) => s.shape && getShapeHandles(s.shape).length).reverse();
  return shapes.find((s) => hitTestShape(s.shape, pos, threshold)) || (inside ? shapes.find((s) => isInsideShape(s.shape, pos)) : null) || null;
};

/** Contour exact : seulement les sommets (courbes détaillées). C'est lui qu'on dessine. */
export const shapeVertices = (sh) => {
  if (!sh) return [];
  if (sh.type === 'arc') return arcPoints(sh);
  if (sh.type === 'line') return [{ x: sh.x1, y: sh.y1 }, { x: sh.x2, y: sh.y2 }];
  if (sh.type === 'arrow') {
    const tip = { x: sh.x2, y: sh.y2 };
    return [{ x: sh.x1, y: sh.y1 }, tip, sh.headLeft, tip, sh.headRight];
  }
  if (sh.type === 'circle') {
    const rx = sh.rx ?? sh.r;
    const ry = sh.ry ?? sh.r;
    return Array.from({ length: 65 }, (_, i) => {
      const a = (i / 64) * Math.PI * 2;
      return { x: sh.cx + Math.cos(a) * rx, y: sh.cy + Math.sin(a) * ry };
    });
  }
  if (sh.type === 'rect') {
    const { x, y, w, h } = sh;
    return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }, { x, y }];
  }
  if (sh.type === 'triangle') {
    return [
      { x: sh.x1, y: sh.y1 },
      { x: sh.x2, y: sh.y2 },
      { x: sh.x3, y: sh.y3 },
      { x: sh.x1, y: sh.y1 },
    ];
  }
  if (sh.type === 'polygon') return [...sh.pts, sh.pts[0]];
  if (sh.type === 'heart') return HEART.map((p) => ({ x: sh.x + p.x * sh.w, y: sh.y + p.y * sh.h }));
  return [];
};

/** Points serrés le long du contour : la gomme, le lasso et les ratures travaillent dessus. */
export const shapeToPoints = (sh) => {
  const vertices = shapeVertices(sh);
  if (sh?.type === 'arc') return vertices;
  const out = vertices.slice(0, 1);
  for (let i = 1; i < vertices.length; i += 1) {
    const a = vertices[i - 1];
    const b = vertices[i];
    const n = Math.max(1, Math.ceil(dist(a, b) / 6));
    for (let k = 1; k <= n; k += 1) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
};
