/** Variables statistiques (Σx, x̄, σx, A, B, r…) tirées du tableau de données. */
import { mathError } from './math';
import { predictX, predictY, regress, solveQuadratic, statOneVar } from './modes';

/** Types d'analyse, dans l'ordre du menu. reg : modèle de régression, absent pour une variable. */
export const STAT_TYPES = [
  { id: '1VAR', label: '1-VAR' },
  { id: 'LIN', label: 'A+BX', reg: true },
  { id: 'QUAD', label: '_+CX²', reg: true },
  { id: 'LOG', label: 'ln X', reg: true },
  { id: 'EXP', label: 'e^X', reg: true },
  { id: 'ABX', label: 'A•B^X', reg: true },
  { id: 'PWR', label: 'A•X^B', reg: true },
  { id: 'INV', label: '1/X', reg: true },
];

const quantiles = (sorted) => {
  const med = (list) => {
    if (list.length === 0) return sorted[0];
    const k = Math.floor(list.length / 2);
    return list.length % 2 ? list[k] : (list[k - 1] + list[k]) / 2;
  };
  const half = Math.floor(sorted.length / 2);
  return { S_q1: med(sorted.slice(0, half)), S_med: med(sorted), S_q3: med(sorted.slice(sorted.length - half)) };
};

/** rows : [[x, y ou effectif]]. Retourne { vars, stat } à passer à l'évaluateur. */
export const statContext = (type, rows) => {
  if (rows.length === 0) return { vars: {}, stat: null };
  if (type === '1VAR') {
    const xs = [];
    rows.forEach(([x, freq]) => {
      if (!Number.isInteger(freq) || freq < 0 || xs.length + freq > 100000) throw mathError();
      for (let k = 0; k < freq; k += 1) xs.push(x);
    });
    if (xs.length === 0) return { vars: {}, stat: null };
    const s = statOneVar(xs);
    const vars = { S_n: s.n, S_sumx: s.sum, S_sumx2: s.sumSq, S_meanx: s.mean, S_sigx: s.sdPop, S_minx: s.min, S_maxx: s.max, ...quantiles(xs.sort((a, b) => a - b)) };
    if (s.sdSample !== null) vars.S_sx = s.sdSample;
    return { vars, stat: null };
  }
  const sx = statOneVar(rows.map((r) => r[0]));
  const sy = statOneVar(rows.map((r) => r[1]));
  const sum = (f) => rows.reduce((acc, [x, y]) => acc + f(x, y), 0);
  const vars = {
    S_n: sx.n, S_sumx: sx.sum, S_sumx2: sx.sumSq, S_meanx: sx.mean, S_sigx: sx.sdPop, S_minx: sx.min, S_maxx: sx.max,
    S_sumy: sy.sum, S_sumy2: sy.sumSq, S_meany: sy.mean, S_sigy: sy.sdPop, S_miny: sy.min, S_maxy: sy.max,
    S_sumxy: sum((x, y) => x * y), S_sumx3: sum((x) => x ** 3), S_sumx2y: sum((x, y) => x * x * y), S_sumx4: sum((x) => x ** 4),
  };
  if (sx.sdSample !== null) Object.assign(vars, { S_sx: sx.sdSample, S_sy: sy.sdSample });
  let fit = null;
  try {
    fit = regress(rows, type);
  } catch {
    // Données insuffisantes pour ce modèle : les sommes restent lisibles, A et B donneront Math ERROR.
    return { vars, stat: null };
  }
  Object.assign(vars, { S_A: fit.A, S_B: fit.B });
  if (fit.C !== undefined) vars.S_C = fit.C;
  if (typeof fit.r === 'number') vars.S_r = fit.r;
  return { vars, stat: { estimate: (op, v) => estimate(fit, op, v) } };
};

const estimate = (fit, op, v) => {
  if (op === 'S_yh') return predictY(fit, v);
  if (fit.type === 'QUAD') {
    const roots = solveQuadratic(fit.C, fit.B, fit.A - v);
    if (roots[0].im !== 0) throw mathError();
    return roots[op === 'S_xh2' ? 0 : 1].re;
  }
  switch (fit.type) {
    case 'LOG': return Math.exp((v - fit.A) / fit.B);
    case 'EXP': return Math.log(v / fit.A) / fit.B;
    case 'ABX': return Math.log(v / fit.A) / Math.log(fit.B);
    case 'PWR': return (v / fit.A) ** (1 / fit.B);
    case 'INV': return fit.B / (v - fit.A);
    default: return predictX(fit, v);
  }
};
