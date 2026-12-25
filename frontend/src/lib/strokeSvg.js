/** Conversion traits → chemins SVG (vectoriel, net à tout zoom). */
import { shapeVertices } from './shapeGeometry';

export const pointsToSvgPath = (points) => {
  if (!points?.length) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x} ${p.y} L ${p.x + 0.5} ${p.y + 0.5}`;
  }
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const xc = (points[i].x + points[i + 1].x) / 2;
    const yc = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x} ${points[i].y} ${xc} ${yc}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
};

const arcToSvgPath = (sh) => {
  const pt = (a) => `${(sh.cx + sh.r * Math.cos(a)).toFixed(2)} ${(sh.cy + sh.r * Math.sin(a)).toFixed(2)}`;
  if (Math.abs(sh.end - sh.start) >= Math.PI * 2 - 1e-3) {
    return `M ${pt(0)} A ${sh.r} ${sh.r} 0 1 1 ${pt(Math.PI)} A ${sh.r} ${sh.r} 0 1 1 ${pt(0)}`;
  }
  const sweep = sh.end - sh.start;
  const large = Math.abs(sweep) > Math.PI ? 1 : 0;
  return `M ${pt(sh.start)} A ${sh.r} ${sh.r} 0 ${large} ${sweep > 0 ? 1 : 0} ${pt(sh.end)}`;
};

export const shapeToSvgPath = (sh) => {
  if (!sh) return '';
  if (sh.type === 'arc') return arcToSvgPath(sh);
  switch (sh.type) {
    case 'line':
      return `M ${sh.x1} ${sh.y1} L ${sh.x2} ${sh.y2}`;
    case 'circle': {
      const rx = sh.rx ?? sh.r;
      const ry = sh.ry ?? sh.r;
      return `M ${sh.cx - rx} ${sh.cy} A ${rx} ${ry} 0 1 0 ${sh.cx + rx} ${sh.cy} A ${rx} ${ry} 0 1 0 ${sh.cx - rx} ${sh.cy}`;
    }
    case 'rect':
      return `M ${sh.x} ${sh.y} H ${sh.x + sh.w} V ${sh.y + sh.h} H ${sh.x} Z`;
    case 'triangle':
      return `M ${sh.x1} ${sh.y1} L ${sh.x2} ${sh.y2} L ${sh.x3} ${sh.y3} Z`;
    case 'arrow':
    case 'polygon':
    case 'heart':
      return shapeVertices(sh).map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ') + (sh.type === 'arrow' ? '' : ' Z');
    default:
      return '';
  }
};

export const strokeToSvgPath = (stroke) => {
  if (stroke?.shape) return shapeToSvgPath(stroke.shape);
  return pointsToSvgPath(stroke?.points);
};
