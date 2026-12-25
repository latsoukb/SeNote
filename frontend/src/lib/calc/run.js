/**
 * Exécution d'un mode à partir de l'état saisi dans l'interface (champs texte, choix, données).
 * Pure : l'interface appelle runMode puis affiche les lignes retournées.
 */
import { cabs, carg, formatNumber, fromRadians, mathError, normalCdf, normalInv, normalPdf, syntaxError } from './math';
import { evaluate, evaluateAll, evaluateComplex } from './evaluate';
import {
  BASES,
  baseViews,
  distribution,
  evaluateBase,
  matrixOp,
  predictX,
  predictY,
  regress,
  solvePolynomial,
  solveQuadratic,
  solveInequality,
  solveSystem,
  statOneVar,
  tableValues,
  vectorOp,
  verify,
} from './modes';

export const MODES = [
  { id: 'COMP', label: 'Calcul' },
  { id: 'CMPLX', label: 'Complexe' },
  { id: 'BASE', label: 'Base-N' },
  { id: 'STAT', label: 'Statistiques' },
  { id: 'EQN', label: 'Équations' },
  { id: 'MATRIX', label: 'Matrices' },
  { id: 'VECTOR', label: 'Vecteurs' },
  { id: 'TABLE', label: 'Table' },
  { id: 'INEQ', label: 'Inéquations' },
  { id: 'VERIF', label: 'Vérification' },
  { id: 'DIST', label: 'Distributions' },
];

export const REG_TYPES = ['LIN', 'LOG', 'EXP', 'ABX', 'PWR', 'INV', 'QUAD'];
/** Libellés des régressions, tels que la calculatrice les présente. */
export const REG_LABELS = { LIN: 'A+BX', LOG: 'A+B·lnX', EXP: 'A·e^BX', ABX: 'A·B^X', PWR: 'A·X^B', INV: 'A+B/X', QUAD: 'A+BX+CX²' };
export const EQN_TYPES = [
  { id: 'LIN2', label: 'Système 2 inconnues', n: 2 },
  { id: 'LIN3', label: 'Système 3 inconnues', n: 3 },
  { id: 'QUAD', label: 'Degré 2', n: 3 },
  { id: 'CUBIC', label: 'Degré 3', n: 4 },
];
export const DIST_KINDS = [
  { id: 'NORM_PDF', label: 'Normale f(x)', args: ['x', 'μ', 'σ'], sigma: true },
  { id: 'NORM_CDF', label: 'Normale P(X≤x)', args: ['x', 'μ', 'σ'], sigma: true },
  { id: 'NORM_CD_RANGE', label: 'Normale P(a≤X≤b)', args: ['a', 'b', 'μ', 'σ'], sigma: true },
  { id: 'NORM_INV', label: 'Normale inverse', args: ['p', 'μ', 'σ'], sigma: true },
  { id: 'BINOM_PD', label: 'Binomiale P(X=x)', args: ['n', 'x', 'p'] },
  { id: 'BINOM_CD', label: 'Binomiale P(X≤x)', args: ['n', 'x', 'p'] },
  { id: 'POISSON_PD', label: 'Poisson P(X=x)', args: ['λ', 'x'] },
  { id: 'POISSON_CD', label: 'Poisson P(X≤x)', args: ['λ', 'x'] },
  { id: 'GEO_PD', label: 'Géométrique P(X=x)', args: ['x', 'p'] },
  { id: 'GEO_CD', label: 'Géométrique P(X≤x)', args: ['x', 'p'] },
];
export const MATRIX_OPS = ['det', 'inv', 'T', '+', '-', '*', 'scale'];
export const VECTOR_OPS = ['+', '-', 'dot', 'cross', 'norm', 'scale'];

const show = (x, format) => formatNumber(x, format);

const cell = (fields, key) => {
  const raw = (fields[key] ?? '').trim();
  return raw === '' ? 0 : evaluate(raw, { unit: 'DEG', vars: {} });
};

const readMatrix = (fields, name, n) =>
  Array.from({ length: n }, (_, r) => Array.from({ length: n }, (__, c) => cell(fields, `${name}${r}${c}`)));

const readVector = (fields, name, n) => Array.from({ length: n }, (_, i) => cell(fields, `${name}${i}`));

const matrixLines = (M, format, label) => {
  const rows = M.map((row) => row.map((v) => show(v, format)));
  return [label, ...rows.map((row) => `[ ${row.join('  ')} ]`)];
};

const rootLine = (name, z, format) => {
  if (z.im === 0) return `${name} = ${show(z.re, format)}`;
  const sign = z.im < 0 ? '−' : '+';
  return `${name} = ${show(z.re, format)} ${sign} ${show(Math.abs(z.im), format)}i`;
};

/** Ajoute une donnée (x, y ou null) à la liste statistique. */
export const addDatum = (data, x, y = null) => {
  if (!Number.isFinite(x)) throw mathError();
  if (y !== null && !Number.isFinite(y)) throw mathError();
  return [...data, [x, y]];
};

/** Loi normale sur les données : moyenne et écart-type de population σx, comme la calculatrice. */
const normalFromData = (data, f, format, unit, memory) => {
  const s = statOneVar(data.map(([x]) => x));
  if (!(s.sdPop > 0)) throw mathError();
  const lines = [`μ = ${show(s.mean, format)}`, `σ = ${show(s.sdPop, format)}`];
  const xt = (f.x ?? '').trim();
  if (xt !== '') {
    const x = evaluate(xt, { unit, vars: memory });
    lines.push(`f(x) = ${show(normalPdf(x, s.mean, s.sdPop), format)}`);
    lines.push(`P(X≤x) = ${show(normalCdf(x, s.mean, s.sdPop), format)}`);
  }
  const pt = (f.p ?? '').trim();
  if (pt !== '') {
    const p = evaluate(pt, { unit, vars: memory });
    lines.push(`X(p) = ${show(normalInv(p, s.mean, s.sdPop), format)}`);
  }
  return { lines };
};

/**
 * Lignes de résultat du mode courant. state contient les champs et les choix ; settings = { unit, format, memory, random }.
 * Retourne { lines: string[], ans?: number } ; lève un CalcError en cas d'erreur.
 */
export const runMode = (mode, state, settings) => {
  const { unit = 'DEG', format = { mode: 'norm', digits: 10 }, memory = {}, random } = settings;
  const f = state.fields ?? {};
  switch (mode) {
    case 'COMP': {
      // Pol et Rec donnent deux résultats (r et θ, ou x et y), affichés l'un sous l'autre.
      const values = evaluateAll(f.expr ?? '', { unit, vars: memory, random });
      return { lines: values.map((v) => show(v, format)), ans: values[0] };
    }
    case 'CMPLX': {
      const z = evaluateComplex(f.expr ?? '', { unit, vars: memory, random });
      const sign = z.im < 0 ? '−' : '+';
      return {
        lines: [
          `${show(z.re, format)} ${sign} ${show(Math.abs(z.im), format)}i`,
          `${show(cabs(z), format)}∠${show(fromRadians(carg(z), unit), format)}`,
        ],
      };
    }
    case 'BASE': {
      const value = evaluateBase(f.expr ?? '', BASES[state.base ?? 'DEC']);
      const views = baseViews(value);
      return { lines: [`DEC ${views.DEC}`, `HEX ${views.HEX}`, `BIN ${views.BIN}`, `OCT ${views.OCT}`], ans: value };
    }
    case 'STAT': {
      const data = state.data ?? [];
      if (state.statAction === 'norm') {
        if (data.length === 0) throw mathError();
        return normalFromData(data, f, format, unit, memory);
      }
      const hasY = data.some(([, y]) => y !== null);
      if (!hasY) {
        const s = statOneVar(data.map(([x]) => x));
        const lines = [`n = ${s.n}`, `x̄ = ${show(s.mean, format)}`, `Σx = ${show(s.sum, format)}`, `Σx² = ${show(s.sumSq, format)}`, `σx = ${show(s.sdPop, format)}`, `min = ${show(s.min, format)}`, `max = ${show(s.max, format)}`];
        if (s.sdSample !== null) lines.splice(5, 0, `sx = ${show(s.sdSample, format)}`);
        return { lines };
      }
      const pairs = data.filter(([, y]) => y !== null);
      const fit = regress(pairs, state.regType ?? 'LIN');
      const lines = [`type ${fit.type}`, `A = ${show(fit.A, format)}`];
      if (fit.B !== undefined) lines.push(`B = ${show(fit.B, format)}`);
      if (fit.C !== undefined) lines.push(`C = ${show(fit.C, format)}`);
      if (fit.r !== undefined && fit.r !== null) lines.push(`r = ${show(fit.r, format)}`);
      if (f.x && f.x.trim() !== '') {
        lines.push(`ŷ = ${show(predictY(fit, evaluate(f.x, { unit, vars: memory })), format)}`);
      }
      if (f.y && f.y.trim() !== '' && fit.type === 'LIN') {
        lines.push(`x̂ = ${show(predictX(fit, evaluate(f.y, { unit, vars: memory })), format)}`);
      }
      return { lines };
    }
    case 'EQN': {
      const type = EQN_TYPES.find((t) => t.id === state.eqnType) ?? EQN_TYPES[0];
      if (type.id === 'LIN2' || type.id === 'LIN3') {
        const n = type.n;
        const rows = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (__, c) => cell(f, `a${r}${c}`)));
        const consts = Array.from({ length: n }, (_, r) => cell(f, `b${r}`));
        const xs = solveSystem(rows, consts);
        return { lines: xs.map((x, i) => `x${i + 1} = ${show(x, format)}`) };
      }
      if (type.id === 'QUAD') {
        const [r1, r2] = solveQuadratic(cell(f, 'a'), cell(f, 'b'), cell(f, 'c'));
        return { lines: [rootLine('x1', r1, format), rootLine('x2', r2, format)] };
      }
      const roots = solvePolynomial([cell(f, 'a'), cell(f, 'b'), cell(f, 'c'), cell(f, 'd')]);
      return { lines: roots.map((r, i) => rootLine(`x${i + 1}`, r, format)) };
    }
    case 'MATRIX': {
      const name = state.matrix ?? 'A';
      const n = state.matrixDim ?? 2;
      const A = readMatrix(f, name, n);
      const op = state.op ?? 'det';
      if (op === 'det') return { lines: [`det ${name} = ${show(matrixOp('det', A), format)}`] };
      if (op === 'inv') return { lines: matrixLines(matrixOp('inv', A), format, `${name}⁻¹`) };
      if (op === 'T') return { lines: matrixLines(matrixOp('T', A), format, `${name}ᵀ`) };
      if (op === 'scale') return { lines: matrixLines(matrixOp('scale', A, null, cell(f, 'k')), format, `k·${name}`) };
      const other = state.matrixOther ?? 'B';
      const B = readMatrix(f, other, n);
      return { lines: matrixLines(matrixOp(op, A, B), format, `${name} ${op} ${other}`) };
    }
    case 'VECTOR': {
      const name = state.vector ?? 'a';
      const n = state.vectorDim ?? 3;
      const u = readVector(f, name, n);
      const op = state.op ?? 'norm';
      if (op === 'norm') return { lines: [`|${name}| = ${show(vectorOp('norm', u), format)}`] };
      if (op === 'scale') return { lines: [`k·${name} = [ ${vectorOp('scale', u, null, cell(f, 'k')).map((x) => show(x, format)).join('  ')} ]`] };
      const other = state.vectorOther ?? 'b';
      const v = readVector(f, other, n);
      const res = vectorOp(op, u, v);
      if (typeof res === 'number') return { lines: [`${name} · ${other} = ${show(res, format)}`] };
      const label = { '+': '+', '-': '−', cross: '×' }[op];
      return { lines: [`${name} ${label} ${other} = [ ${res.map((x) => show(x, format)).join('  ')} ]`] };
    }
    case 'TABLE': {
      const rows = tableValues(f.expr ?? '', {
        start: cell(f, 'start'),
        end: cell(f, 'end'),
        step: cell(f, 'step'),
      }, { unit, vars: memory, random });
      return {
        lines: rows.map((r) => `X=${show(r.x, format)}  f=${r.y === null ? 'Math ERROR' : show(r.y, format)}`),
      };
    }
    case 'INEQ': {
      const deg = state.ineqDeg ?? 2;
      const coeffs = deg === 3 ? [cell(f, 'a'), cell(f, 'b'), cell(f, 'c'), cell(f, 'd')] : [cell(f, 'a'), cell(f, 'b'), cell(f, 'c')];
      const op = state.ineqOp ?? '>';
      const ivs = solveInequality(coeffs, op);
      if (ivs.length === 0) return { lines: ['Aucune solution'] };
      return {
        lines: ivs.map((iv) => {
          const lo = iv.lo === null ? '−∞' : show(iv.lo, format);
          const hi = iv.hi === null ? '+∞' : show(iv.hi, format);
          const l = iv.loInc ? '[' : '(';
          const h = iv.hiInc ? ']' : ')';
          return `x ∈ ${l}${lo} ; ${hi}${h}`;
        }),
      };
    }
    case 'VERIF': {
      const x = cell(f, 'x');
      const r = verify(f.lhs ?? '', f.rhs ?? '', x, { unit, vars: memory });
      return { lines: [r.ok ? 'Vrai' : 'Faux', `L = ${show(r.lhs, format)}`, `R = ${show(r.rhs, format)}`] };
    }
    case 'DIST': {
      const kind = DIST_KINDS.find((d) => d.id === state.distKind) ?? DIST_KINDS[1];
      const vals = kind.args.map((_, i) => cell(f, `p${i + 1}`));
      // Écart-type 1 quand son champ est vide (un σ nul serait une erreur).
      if (kind.sigma && (f[`p${kind.args.length}`] ?? '').trim() === '') vals[kind.args.length - 1] = 1;
      return { lines: [show(distribution(kind.id, vals), format)] };
    }
    default:
      throw syntaxError();
  }
};
