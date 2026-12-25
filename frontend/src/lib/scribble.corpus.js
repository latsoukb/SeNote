/** Banc d'essai du « gribouiller pour effacer » : ce qui doit effacer, et ce qui s'écrit. */
import { cursiveWord } from './testInk';

/** Hasard reproductible. */
const rng = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

const trace = (way, step) => {
  const out = [way[0]];
  for (let i = 1; i < way.length; i += 1) {
    const a = way[i - 1];
    const b = way[i];
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = 1; k <= n; k += 1) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
};

const turned = (points, deg) => {
  const a = (deg * Math.PI) / 180;
  return points.map((p) => ({ x: 300 + (p.x - 300) * Math.cos(a) - (p.y - 300) * Math.sin(a), y: 300 + (p.x - 300) * Math.sin(a) + (p.y - 300) * Math.cos(a) }));
};

/** Aller-retour à la main : bouts irréguliers, dérive, tremblement, allers plus ou moins bombés. */
export const scratch = ({ passes = 6, width = 140, drop = 4, step = 4, ragged = 0.2, bow = 0, jitter = 1, angle = 0, seed = 1 }) => {
  const r = rng(seed * 7919);
  const way = [];
  for (let i = 0; i <= passes; i += 1) {
    const inset = r() * ragged * width * 0.5;
    const end = { x: 230 + (i % 2 ? width - inset : inset), y: 280 + i * drop + (r() - 0.5) * 3 };
    if (i && bow) {
      const a = way[way.length - 1];
      way.push({ x: (a.x + end.x) / 2, y: (a.y + end.y) / 2 + (i % 2 ? -bow : bow) });
    }
    way.push(end);
  }
  return turned(trace(way, step).map((p) => ({ x: p.x + (r() - 0.5) * jitter, y: p.y + (r() - 0.5) * jitter })), angle);
};

export const scratches = () => {
  const out = [];
  [4, 5, 6, 9].forEach((passes) => [50, 120, 300].forEach((width) => [1, 2, 3].forEach((seed) => {
    const base = { passes, width, seed };
    out.push([`droit ${passes}×${width} g${seed}`, scratch(base)]);
    out.push([`irrégulier ${passes}×${width} g${seed}`, scratch({ ...base, ragged: 0.45, jitter: 3 })]);
    out.push([`serré ${passes}×${width} g${seed}`, scratch({ ...base, drop: 1 })]);
    out.push([`rapide ${passes}×${width} g${seed}`, scratch({ ...base, step: 18 })]);
    out.push([`en boucles ${passes}×${width} g${seed}`, scratch({ ...base, bow: 7, drop: 2 })]);
    out.push([`penché 25° ${passes}×${width} g${seed}`, scratch({ ...base, angle: 25 })]);
    out.push([`penché -35° ${passes}×${width} g${seed}`, scratch({ ...base, angle: -35 })]);
  })));
  [7, 10, 14].forEach((passes) => [28, 45].forEach((height) => [1, 2, 3].forEach((seed) => {
    out.push([`vertical serré ${passes}×${height} g${seed}`, scratch({ passes, width: height, drop: height * 0.14, seed, angle: -90 })]);
  })));
  return out;
};

const shape = (pts, k = 1) => trace(pts.map(([x, y]) => ({ x: 200 + x * k, y: 200 + y * k })), 3);
const ring = (rx, ry, turns) => Array.from({ length: turns * 70 }, (_, i) => ({ x: 300 + rx * Math.cos((i / 70) * 2 * Math.PI), y: 300 + ry * Math.sin((i / 70) * 2 * Math.PI) }));

export const writing = () => {
  const out = [];
  const words = ['Bonjour', 'our', 'on', 'B', 'BB', 'jour', 'uu', 'uuu', 'nn', 'nnn', 'mm', 'mmmm', 'ouou', 'Bon', 'rr', 'ju', 'll', 'lll', 'ee', 'eee', 'elle', 'aa', 'ma', 'vu', 'ww', 'ss', 'tt', 'ii', 'immense', 'murmure', 'sommes', 'mille', 'a', 'e', 'l', 'm', 's', 'w', 'o'];
  words.forEach((w) => [0.7, 1, 1.6, 2.5, 4].forEach((size) => [[1, 0], [0.7, 0], [1.3, 0], [1, 0.3], [0.7, 0.3]].forEach(([squeeze, slant]) => {
    const pts = cursiveWord(w, 100, 200, size).map((p, i) => ({ x: 100 + (p.x - 100) * squeeze + (200 - p.y) * slant + ((i * 7) % 3) * 0.4, y: p.y + ((i * 5) % 3) * 0.4 }));
    out.push([`« ${w} » ×${size} serré ${squeeze} penché ${slant}`, pts]);
  })));
  [0.6, 1, 2].forEach((k) => {
    const glyphs = {
      Z: [[0, 0], [60, 0], [0, 60], [60, 60]],
      z3: [[0, 0], [30, 0], [8, 22], [30, 22], [0, 55]],
      E: [[50, 0], [0, 0], [0, 30], [40, 30], [0, 30], [0, 60], [50, 60]],
      M: [[0, 60], [5, 0], [25, 40], [45, 0], [50, 60]],
      W: [[0, 0], [12, 60], [30, 15], [48, 60], [60, 0]],
      N: [[0, 60], [0, 0], [40, 60], [40, 0]],
      3: [[0, 0], [30, 0], [10, 25], [30, 35], [25, 55], [0, 60]],
      flèche: [[0, 30], [90, 30], [70, 15], [90, 30], [70, 45]],
      rectangle: [[0, 0], [100, 0], [100, 40], [0, 40], [0, 0]],
      'double souligné': [[0, 0], [150, 2], [2, 9], [148, 11]],
      escalier: [[0, 0], [20, 0], [20, 20], [40, 20], [40, 40], [60, 40], [60, 60]],
      'dents de scie': [[0, 30], [15, 0], [30, 30], [45, 0], [60, 30], [75, 0], [90, 30], [105, 0], [120, 30]],
    };
    Object.entries(glyphs).forEach(([name, g]) => out.push([`${name} ×${k}`, shape(g, k)]));
  });
  out.push(['entouré une fois', ring(110, 30, 1)], ['entouré deux fois', ring(110, 30, 2)], ['entouré trois fois', ring(60, 45, 3)]);
  return out;
};
