/**
 * Les touches et leurs trois fonctions : n (directe), s (jaune, SHIFT), a (rouge, ALPHA).
 * « i:texte » insère texte dans la ligne de saisie ; tout autre mot est une commande de machine.js.
 */
export const KEYS = {
  shift: { n: 'SHIFT' },
  alpha: { n: 'ALPHA' },
  mode: { n: 'MODE', s: 'SETUP' },
  on: { n: 'ON' },
  up: { n: 'UP' },
  down: { n: 'DOWN' },
  left: { n: 'LEFT' },
  right: { n: 'RIGHT' },
  calc: { n: 'CALC', s: 'SOLVE', a: 'i:=' },
  integ: { n: 'i:Integ(', s: 'i:Deriv(', a: 'i::' },
  inv: { n: 'i:⁻¹', s: 'i:!' },
  logab: { n: 'i:logb(', s: 'i:Sigma(', a: 'i:Prodt(' },
  frac: { n: 'i:⌟', s: 'i:mixed', a: 'i:℞' },
  sqrt: { n: 'i:√(', s: 'i:∛(', a: 'RECUR' },
  sq: { n: 'i:²', s: 'i:³', base: 'DEC' },
  pow: { n: 'i:^', s: 'i:⎷(', base: 'HEX' },
  log: { n: 'i:log(', s: 'i:Ten(', base: 'BIN' },
  ln: { n: 'i:ln(', s: 'i:exp(', base: 'OCT' },
  neg: { n: 'i:−', s: 'i:∠', a: 'i:A' },
  dms: { n: 'DMS', s: 'FACT', a: 'i:B' },
  hyp: { n: 'HYP', s: 'i:abs(', a: 'i:C' },
  sin: { n: 'i:sin(', s: 'i:asin(', a: 'i:D' },
  cos: { n: 'i:cos(', s: 'i:acos(', a: 'i:E' },
  tan: { n: 'i:tan(', s: 'i:atan(', a: 'i:F' },
  rcl: { n: 'RCL', s: 'STO' },
  eng: { n: 'ENG', s: 'ENGBACK' },
  open: { n: 'i:(', s: 'i:%' },
  close: { n: 'i:)', s: 'i:,', a: 'i:X' },
  sd: { n: 'SD', s: 'MIXED', a: 'i:Y' },
  mplus: { n: 'MPLUS', s: 'MMINUS', a: 'i:M' },
  7: { n: 'i:7', s: 'CONST' },
  8: { n: 'i:8', s: 'CONV' },
  9: { n: 'i:9', s: 'CLR' },
  del: { n: 'DEL', s: 'INS' },
  ac: { n: 'AC', s: 'OFF' },
  4: { n: 'i:4', s: 'MATRIX' },
  5: { n: 'i:5', s: 'VECTOR' },
  6: { n: 'i:6', s: 'VERIFY' },
  mul: { n: 'i:×', s: 'i:nPr', a: 'i:GCD(' },
  div: { n: 'i:÷', s: 'i:nCr', a: 'i:LCM(' },
  1: { n: 'i:1', s: 'STATDIST' },
  2: { n: 'i:2', s: 'CMPLX' },
  3: { n: 'i:3', s: 'BASE' },
  add: { n: 'i:+', s: 'i:Pol(', a: 'i:int(' },
  sub: { n: 'i:-', s: 'i:Rec(', a: 'i:Intg(' },
  0: { n: 'i:0', s: 'i:Rnd(' },
  dot: { n: 'i:.', s: 'i:Ran#', a: 'i:RanInt(' },
  exp10: { n: 'i:⏨', s: 'i:π', a: 'i:e' },
  ans: { n: 'i:ans', s: 'DRG', a: 'i:pre' },
  eq: { n: 'EQ', s: 'EQDEC' },
};

/** Écriture à l'écran des mots du moteur. Les caractères « privés » ont un dessin dans lcdFont.js. */
export const TOKEN_TEXT = {
  '−': '⁻', '*': '×',
  'asin(': 'sin⁻¹(', 'acos(': 'cos⁻¹(', 'atan(': 'tan⁻¹(',
  'asinh(': 'sinh⁻¹(', 'acosh(': 'cosh⁻¹(', 'atanh(': 'tanh⁻¹(',
  'exp(': 'e^(', 'Ten(': '10^(', '⎷(': 'ˣ√(', '∛(': '³√(', 'abs(': 'Abs(', 'int(': 'Int(', 'frac(': 'Frac(',
  'Integ(': '∫(', 'Deriv(': 'd/dx(', 'Sigma(': 'Σ(', 'Prodt(': 'Π(', 'RanInt(': 'RanInt#(',
  ans: 'Ans', pre: 'PreAns', nPr: 'P', nCr: 'C', '℞': '÷R', 'conj(': 'Conjg(', 'Gamma(': 'Γ(', 'neg(': 'Neg(', 'not(': 'Not(',
  'S_P(': 'P(', 'S_Q(': 'Q(', 'S_R(': 'R(', 'S_pdf(': 'f(', 'S_inv(': 'Inv(', S_t: '►t',
  S_n: 'n', S_sumx: 'Σx', S_sumx2: 'Σx²', S_sumy: 'Σy', S_sumy2: 'Σy²', S_sumxy: 'Σxy', S_sumx3: 'Σx³', S_sumx2y: 'Σx²y', S_sumx4: 'Σx⁴',
  S_meanx: '\uE001', S_meany: '\uE002', S_sigx: 'σx', S_sigy: 'σy', S_sx: 'sx', S_sy: 'sy',
  S_minx: 'minX', S_maxx: 'maxX', S_miny: 'minY', S_maxy: 'maxY', S_q1: 'Q1', S_med: 'med', S_q3: 'Q3',
  S_A: 'A', S_B: 'B', S_C: 'C', S_r: 'r', S_xh: '\uE003', S_xh1: '\uE003₁', S_xh2: '\uE003₂', S_yh: '\uE004',
};

/** Pour les lecteurs d'écran : les dessins privés redeviennent des lettres. */
export const readable = (text) => text.replace(/\uE001/g, 'x̄').replace(/\uE002/g, 'ȳ').replace(/\uE003/g, 'x̂').replace(/\uE004/g, 'ŷ').replace(/⏨/g, '×10');

export const VARS = ['A', 'B', 'C', 'D', 'E', 'F', 'X', 'Y', 'M'];
