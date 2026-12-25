/** Menus numérotés de l'écran : [libellé, action]. Une page = 8 choix sur deux colonnes, ou 4 si les libellés sont longs. */
import { SHELLS } from './prefs';
import { STAT_TYPES } from './statVars';
import { CONSTANTS_LIST, CONVERSIONS_LIST } from './tables';

/** Lois : args = grandeurs demandées l'une après l'autre ; preset = valeur proposée. */
export const DIST_KINDS = [
  { id: 'NORM_PDF', label: 'Normal PD', args: ['x', 'σ', 'μ'], order: [0, 2, 1] },
  { id: 'NORM_CD_RANGE', label: 'Normal CD', args: ['Lower', 'Upper', 'σ', 'μ'], order: [0, 1, 3, 2] },
  { id: 'NORM_INV', label: 'Inverse Normal', args: ['Area', 'σ', 'μ'], order: [0, 2, 1] },
  { id: 'BINOM_PD', label: 'Binomial PD', args: ['x', 'N', 'p'], order: [1, 0, 2] },
  { id: 'BINOM_CD', label: 'Binomial CD', args: ['x', 'N', 'p'], order: [1, 0, 2] },
  { id: 'POISSON_PD', label: 'Poisson PD', args: ['x', 'λ'], order: [1, 0] },
  { id: 'POISSON_CD', label: 'Poisson CD', args: ['x', 'λ'], order: [1, 0] },
  { id: 'NORM_CDF', label: 'Normal P(X≤x)', args: ['x', 'σ', 'μ'], order: [0, 2, 1] },
  { id: 'GEO_PD', label: 'Geometric PD', args: ['x', 'p'], order: [0, 1] },
  { id: 'GEO_CD', label: 'Geometric CD', args: ['x', 'p'], order: [0, 1] },
];

export const EQN_TYPES = [
  { id: 'LIN2', label: 'aX+bY=c', rows: 2, cols: ['a', 'b', 'c'] },
  { id: 'LIN3', label: 'aX+bY+cZ=d', rows: 3, cols: ['a', 'b', 'c', 'd'] },
  { id: 'QUAD', label: 'aX²+bX+c=0', rows: 1, cols: ['a', 'b', 'c'] },
  { id: 'CUBIC', label: 'aX³+bX²+cX+d=0', rows: 1, cols: ['a', 'b', 'c', 'd'] },
];

export const INEQ_SIGNS = ['>', '<', '≥', '≤'];
const MATRIX_DIMS = [[3, 3], [3, 2], [3, 1], [2, 3], [2, 2], [2, 1], [1, 3], [1, 2], [1, 1]];

const names = (prefix, what) => ['A', 'B', 'C'].map((n) => [`${prefix}${n}`, `${what}:${prefix}${n}`]);

export const MENUS = {
  MODE: () => [
    ['COMP', 'mode:COMP'], ['CMPLX', 'mode:CMPLX'], ['STAT', 'mode:STAT'], ['BASE-N', 'mode:BASE'],
    ['EQN', 'mode:EQN'], ['MATRIX', 'mode:MATRIX'], ['TABLE', 'mode:TABLE'], ['VECTOR', 'mode:VECTOR'],
    ['INEQ', 'mode:INEQ'], ['VERIF', 'mode:VERIF'], ['DIST', 'mode:DIST'],
  ],
  SETUP: () => [
    ['MthIO', 'io:math'], ['LineIO', 'io:line'], ['Deg', 'unit:DEG'], ['Rad', 'unit:RAD'],
    ['Gra', 'unit:GRAD'], ['Fix', 'digits:fix'], ['Sci', 'digits:sci'], ['Norm', 'digits:norm'],
    ['ab/c', 'frac:ab/c'], ['d/c', 'frac:d/c'], ['ENG', 'format:eng'], ['DMS', 'format:dms'], ['COLOR', 'menu:COLOR'],
  ],
  COLOR: () => SHELLS.map((s) => [s.label, `shell:${s.id}`]),
  HYP: () => [
    ['sinh', 'i:sinh('], ['cosh', 'i:cosh('], ['tanh', 'i:tanh('], ['sinh⁻¹', 'i:asinh('],
    ['cosh⁻¹', 'i:acosh('], ['tanh⁻¹', 'i:atanh('], ['Γ', 'i:Gamma('], ['Frac', 'i:frac('],
  ],
  DRG: () => [['°', 'i:ᵒ'], ['ʳ', 'i:ʳ'], ['ᵍ', 'i:ᵍ']],
  CLR: () => [['Setup', 'confirm:Setup'], ['Memory', 'confirm:Memory'], ['All', 'confirm:All']],
  CMPLX: () => [['arg', 'i:arg('], ['Conjg', 'i:conj('], ['►r∠θ', 'i:►r∠θ'], ['►a+bi', 'i:►a+bi'], ['Re', 'i:Re('], ['Im', 'i:Im(']],
  BASE: () => [
    ['and', 'i:and'], ['or', 'i:or'], ['xor', 'i:xor'], ['xnor', 'i:xnor'], ['Not', 'i:not('], ['Neg', 'i:neg('],
    ['d', 'i:d'], ['h', 'i:h'], ['b', 'i:b'], ['o', 'i:o'],
  ],
  VERIFY: () => ['=', '≠', '>', '<', '≥', '≤'].map((r) => [r, `i:${r}`]),
  MATRIX: () => [['Dim', 'menu:MATDIMSEL'], ['Data', 'menu:MATDATA'], ...names('Mat', 'i'), ['MatAns', 'i:MatAns'], ['det', 'i:det('], ['Trn', 'i:Trn(']],
  MATDIMSEL: () => names('Mat', 'dim'),
  MATDATA: () => names('Mat', 'edit'),
  MATDIM: () => MATRIX_DIMS.map(([r, c]) => [`${r}×${c}`, `size:${r},${c}`]),
  VECTOR: () => [['Dim', 'menu:VCTDIMSEL'], ['Data', 'menu:VCTDATA'], ...names('Vct', 'i'), ['VctAns', 'i:VctAns'], ['Dot', 'i:•']],
  VCTDIMSEL: () => names('Vct', 'dim'),
  VCTDATA: () => names('Vct', 'edit'),
  VCTDIM: () => [['3', 'size:1,3'], ['2', 'size:1,2']],
  EQN: () => EQN_TYPES.map((t) => [t.label, `eqn:${t.id}`]),
  INEQ: () => [['aX²+bX+c', 'ineq:2'], ['aX³+bX²+cX+d', 'ineq:3']],
  INEQSIGN: (s) => INEQ_SIGNS.map((sign) => [`${s.ineq.deg === 2 ? 'aX²+bX+c' : 'aX³+…+d'}${sign}0`, `sign:${sign}`]),
  DIST: () => DIST_KINDS.map((d) => [d.label, `dist:${d.id}`]),
  STATTYPE: () => STAT_TYPES.map((t) => [t.label, `stat:${t.id}`]),
  STAT: (s) => [
    ['Type', 'menu:STATTYPE'], ['Data', 'statdata'], ['Sum', 'menu:STATSUM'], ['Var', 'menu:STATVAR'],
    s.stat.type === '1VAR' ? ['Distr', 'menu:STATDISTR'] : ['Reg', 'menu:STATREG'], ['MinMax', 'menu:STATMINMAX'],
  ],
  STATSUM: (s) => (s.stat.type === '1VAR'
    ? [['Σx²', 'i:S_sumx2'], ['Σx', 'i:S_sumx']]
    : [['Σx²', 'i:S_sumx2'], ['Σx', 'i:S_sumx'], ['Σy²', 'i:S_sumy2'], ['Σy', 'i:S_sumy'], ['Σxy', 'i:S_sumxy'], ['Σx³', 'i:S_sumx3'], ['Σx²y', 'i:S_sumx2y'], ['Σx⁴', 'i:S_sumx4']]),
  STATVAR: (s) => [
    ['n', 'i:S_n'], ['\uE001', 'i:S_meanx'], ['σx', 'i:S_sigx'], ['sx', 'i:S_sx'],
    ...(s.stat.type === '1VAR' ? [] : [['\uE002', 'i:S_meany'], ['σy', 'i:S_sigy'], ['sy', 'i:S_sy']]),
  ],
  STATDISTR: () => [['P(', 'i:S_P('], ['Q(', 'i:S_Q('], ['R(', 'i:S_R('], ['►t', 'i:S_t'], ['f(x)', 'i:S_pdf('], ['Inv', 'i:S_inv(']],
  STATREG: (s) => (s.stat.type === 'QUAD'
    ? [['A', 'i:S_A'], ['B', 'i:S_B'], ['C', 'i:S_C'], ['\uE003₁', 'i:S_xh1'], ['\uE003₂', 'i:S_xh2'], ['\uE004', 'i:S_yh']]
    : [['A', 'i:S_A'], ['B', 'i:S_B'], ['r', 'i:S_r'], ['\uE003', 'i:S_xh'], ['\uE004', 'i:S_yh']]),
  STATMINMAX: (s) => (s.stat.type === '1VAR'
    ? [['minX', 'i:S_minx'], ['maxX', 'i:S_maxx'], ['Q1', 'i:S_q1'], ['med', 'i:S_med'], ['Q3', 'i:S_q3']]
    : [['minX', 'i:S_minx'], ['maxX', 'i:S_maxx'], ['minY', 'i:S_miny'], ['maxY', 'i:S_maxy']]),
};

/** Listes à numéro sur deux chiffres (01 à 40). */
export const LISTS = {
  CONST: { prefix: 'Cst', labels: CONSTANTS_LIST.map((c) => c.symbol) },
  CONV: { prefix: 'Cnv', labels: CONVERSIONS_LIST },
};

export const menuPage = (s, name, page) => {
  const items = MENUS[name](s);
  // Deux colonnes tant que chaque libellé tient dans une demi-largeur (« 1: » compris).
  const columns = items.every(([label]) => label.length <= 6) ? 2 : 1;
  const per = columns === 2 ? 8 : 4;
  return { items: items.slice(page * per, page * per + per), columns, pages: Math.ceil(items.length / per) };
};
