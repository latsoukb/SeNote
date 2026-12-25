import React from 'react';

/**
 * Façade de la calculatrice : place, forme et inscriptions de chaque touche.
 * Coordonnées relevées sur la photo du modèle noir (coque de 907 × 1912 unités, centre de chaque touche).
 */
export const BODY = { w: 907, h: 1912 };

const Sup = ({ children }) => <sup>{children}</sup>;
const It = ({ children }) => <i>{children}</i>;
/** Case à remplir : pleine (■) ou vide (□). */
const Box = ({ open, w = 0.42, h = 0.42, up = 0 }) => (
  <b className={open ? 'cc-box cc-box-open' : 'cc-box'} style={{ width: `${w}em`, height: `${h}em`, transform: up ? `translateY(${-up}em)` : undefined }} />
);
const Stack = ({ top, bottom, bar = true }) => (
  <span className={bar ? 'cc-stack cc-stack-bar' : 'cc-stack'}><span>{top}</span><span>{bottom}</span></span>
);
const Frac = ({ w = 0.62 }) => <Stack top={<Box w={w} h={0.3} />} bottom={<Box open w={w} h={0.3} />} />;
const Root = ({ children }) => <span className="cc-root">√<span>{children}</span></span>;
const Around = ({ sign }) => <Stack bar={false} top={<Box open w={0.6} h={0.24} />} bottom={<><em>{sign}</em><Box open w={0.6} h={0.24} /></>} />;

/** Inscription au-dessus d'une touche : couleur, contenu, crochet éventuel. */
const g = (t, hook) => ({ c: 'gold', t, hook });
const r = (t, hook) => ({ c: 'red', t, hook });
const b = (t) => ({ c: 'blue', t });
const v = (t) => ({ c: 'violet', t });
const w = (t) => ({ c: 'ink', t });

const FX = [131, 259, 388, 516, 644, 773];
const NX = [143, 298, 453, 607, 762];

const round = (id, x, name, legend) => ({ id, x, y: 745, w: 76, h: 76, kind: 'round', name, legend });
const nav = (id, x, y, kw, kh, name) => ({ id, x, y, w: kw, h: kh, kind: `nav cc-nav-${id}`, name });
const fn = (id, col, y, name, face, legend, corner) => ({ id, x: FX[col], y, w: 105, h: 62, kind: 'fn', name, face, legend, corner });
const num = (id, col, y, face, legend, { kind = 'num', corner, name } = {}) => ({ id, x: NX[col], y, w: 126, h: 90, kind, name: name ?? String(face), face, legend, corner });

export const FACE = [
  round('shift', 127, 'SHIFT', [g('SHIFT')]),
  round('alpha', 248, 'ALPHA', [r('ALPHA')]),
  round('mode', 654, 'MODE', [w('MODE'), g('SETUP')]),
  round('on', 775, 'ON', [w('ON')]),
  nav('up', 451, 744, 66, 88, 'Haut'),
  nav('left', 358, 806, 98, 60, 'Gauche'),
  nav('right', 543, 806, 98, 60, 'Droite'),
  nav('down', 451, 868, 66, 88, 'Bas'),

  fn('calc', 0, 897, 'CALC', 'CALC', [g('SOLVE'), r('=')], 'tl'),
  fn('integ', 1, 897, 'Intégrale', <span className="cc-tight"><It>∫</It><Stack bar={false} top={<Box open w={0.26} h={0.26} />} bottom={<Box open w={0.26} h={0.26} />} /><Box w={0.6} h={0.3} /></span>, [g(<span className="cc-tight"><small><Stack top="d" bottom={<It>dx</It>} /></small><Box /></span>), r(':')], 'tr'),
  fn('inv', 4, 897, 'Inverse', <><It>x</It><Sup>-1</Sup></>, [g(<It>x!</It>)], 'tl'),
  fn('logab', 5, 897, 'Logarithme de base choisie', <span className="cc-tight">log<Box w={0.26} h={0.3} up={-0.15} /><Box open w={0.3} h={0.56} /></span>, [g(<span className="cc-tight"><Around sign="Σ" /><Box w={0.4} h={0.26} /></span>), r(<span className="cc-tight"><Around sign="Π" /><Box w={0.4} h={0.26} /></span>)], 'tr'),

  fn('frac', 0, 1008, 'Fraction', <Frac />, [g(<span className="cc-tight"><Box w={0.4} h={0.3} /><Stack top={<Box open w={0.5} h={0.26} />} bottom={<Box open w={0.5} h={0.26} />} /></span>), r('÷R')]),
  fn('sqrt', 1, 1008, 'Racine carrée', <Root><Box /></Root>, [g(<><Sup>3</Sup><Root><Box w={0.36} h={0.36} /></Root></>), r(<span className="cc-bar"><Box w={0.42} h={0.46} /></span>)]),
  fn('sq', 2, 1008, 'Carré', <><It>x</It><Sup>2</Sup></>, [g(<><It>x</It><Sup>3</Sup></>), b('DEC')]),
  fn('pow', 3, 1008, 'Puissance', <><It>x</It><Box w={0.34} h={0.34} up={0.32} /></>, [g(<><Box w={0.28} h={0.28} up={0.34} /><Root><Box open w={0.34} h={0.34} /></Root></>), b('HEX')]),
  fn('log', 4, 1008, 'Logarithme décimal', 'log', [g(<>10<Box w={0.3} h={0.3} up={0.36} /></>), b('BIN')]),
  fn('ln', 5, 1008, 'Logarithme népérien', 'ln', [g(<><It>e</It><Box w={0.3} h={0.3} up={0.36} /></>), b('OCT')]),

  fn('neg', 0, 1119, 'Signe moins', '(−)', [g('∠', 'violet'), r('A', 'blue')]),
  fn('dms', 1, 1119, 'Degrés minutes secondes', <span className="cc-dms">°&thinsp;’&thinsp;”</span>, [g('FACT'), r('B', 'blue')]),
  fn('hyp', 2, 1119, 'Hyperbolique', 'hyp', [g('Abs'), r('C', 'blue')]),
  fn('sin', 3, 1119, 'Sinus', 'sin', [g(<>sin<Sup>-1</Sup></>), r('D', 'blue')]),
  fn('cos', 4, 1119, 'Cosinus', 'cos', [g(<>cos<Sup>-1</Sup></>), r('E', 'blue')]),
  fn('tan', 5, 1119, 'Tangente', 'tan', [g(<>tan<Sup>-1</Sup></>), r('F', 'blue')]),

  fn('rcl', 0, 1229, 'RCL', 'RCL', [g('STO')], 'bl'),
  fn('eng', 1, 1229, 'ENG', 'ENG', [g('←'), v(<It>i</It>)]),
  fn('open', 2, 1229, 'Parenthèse ouvrante', '(', [g('%')]),
  fn('close', 3, 1229, 'Parenthèse fermante', ')', [g(<strong>,</strong>), r('X')]),
  fn('sd', 4, 1229, 'S⇔D', 'S⇔D', [g(<small className="cc-tight">a<Stack top="b" bottom="c" />⇔<Stack top="d" bottom="c" /></small>), r('Y')]),
  fn('mplus', 5, 1229, 'M+', 'M+', [g('M−'), r('M')], 'br'),

  num('7', 0, 1369, '7', [g('CONST')], { corner: 'tl' }),
  num('8', 1, 1369, '8', [g('CONV')]),
  num('9', 2, 1369, '9', [g('CLR')]),
  num('del', 3, 1369, 'DEL', [g('INS')], { kind: 'del' }),
  num('ac', 4, 1369, 'AC', [g('OFF')], { kind: 'del', corner: 'tr' }),
  num('4', 0, 1504, '4', [g('MATRIX', 'ink')]),
  num('5', 1, 1504, '5', [g('VECTOR', 'ink')]),
  num('6', 2, 1504, '6', [g('VERIFY', 'ink')]),
  num('mul', 3, 1504, '×', [g(<><It>n</It>P<It>r</It></>), r('GCD')], { name: 'Multiplier' }),
  num('div', 4, 1504, '÷', [g(<><It>n</It>C<It>r</It></>), r('LCM')], { name: 'Diviser' }),
  num('1', 0, 1637, '1', [g('STAT/DIST', 'ink')]),
  num('2', 1, 1637, '2', [g('CMPLX', 'violet')]),
  num('3', 2, 1637, '3', [g('BASE', 'blue')]),
  num('add', 3, 1637, '+', [g('Pol'), r('Int')], { name: 'Plus' }),
  num('sub', 4, 1637, '−', [g('Rec'), r('Intg')], { name: 'Moins' }),
  num('0', 0, 1771, '0', [g('Rnd')], { corner: 'bl' }),
  num('dot', 1, 1771, '•', [g('Ran#'), r('RanInt')], { name: 'Virgule décimale' }),
  num('exp10', 2, 1771, <span className="cc-exp">×10<Sup><It>x</It></Sup></span>, [g(<It>π</It>), r(<It>e</It>)], { name: 'Fois dix puissance' }),
  num('ans', 3, 1771, <span className="cc-ans">Ans</span>, [g('DRG▸'), r('PreAns')], { name: 'Ans' }),
  num('eq', 4, 1771, '=', [], { name: 'Égal', corner: 'br' }),
];
