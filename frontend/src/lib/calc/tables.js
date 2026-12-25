/** Constantes physiques (CODATA 2018) et conversions d'unités, dans l'ordre des touches CONST et CONV. */
const c = (symbol, value) => ({ symbol, value });

export const CONSTANTS_LIST = [
  c('mp', 1.67262192369e-27), c('mn', 1.67492749804e-27), c('me', 9.1093837015e-31), c('mμ', 1.883531627e-28),
  c('a0', 5.29177210903e-11), c('h', 6.62607015e-34), c('μN', 5.0507837461e-27), c('μB', 9.2740100783e-24),
  c('h/2π', 1.054571817e-34), c('α', 7.2973525693e-3), c('re', 2.8179403262e-15), c('λc', 2.42631023867e-12),
  c('γp', 2.6752218744e8), c('λcp', 1.32140985539e-15), c('λcn', 1.31959090581e-15), c('R∞', 10973731.56816),
  c('u', 1.6605390666e-27), c('μp', 1.41060679736e-26), c('μe', -9.2847647043e-24), c('μn', -9.6623651e-27),
  c('μμ', -4.4904483e-26), c('F', 96485.33212), c('e', 1.602176634e-19), c('NA', 6.02214076e23),
  c('k', 1.380649e-23), c('Vm', 0.02271095464), c('R', 8.314462618), c('C0', 299792458),
  c('C1', 3.741771852e-16), c('C2', 0.01438776877), c('σ', 5.670374419e-8), c('ε0', 8.8541878128e-12),
  c('μ0', 1.25663706212e-6), c('Φ0', 2.067833848e-15), c('g', 9.80665), c('G0', 7.748091729e-5),
  c('Z0', 376.730313668), c('t', 273.15), c('G', 6.6743e-11), c('atm', 101325),
];

/** Chaque paire donne deux conversions : l'aller (impair) puis le retour (pair). */
const PAIRS = [
  ['in', 'cm', 2.54], ['ft', 'm', 0.3048], ['yd', 'm', 0.9144], ['mile', 'km', 1.609344], ['nmile', 'm', 1852],
  ['acre', 'm²', 4046.856], ['galUS', 'L', 3.785412], ['galUK', 'L', 4.54609], ['pc', 'km', 3.085678e13],
  ['km/h', 'm/s', 1 / 3.6], ['oz', 'g', 28.34952], ['lb', 'kg', 0.45359237], ['atm', 'Pa', 101325],
  ['mmHg', 'Pa', 133.3224], ['hp', 'kW', 0.7457], ['kgfcm²', 'Pa', 98066.5], ['kgfm', 'J', 9.80665],
  ['lbfin²', 'kPa', 6.894757], ['°F', '°C', null], ['J', 'cal', 1 / 4.1858],
];

export const CONVERSIONS_LIST = PAIRS.flatMap(([a, b]) => [`${a}►${b}`, `${b}►${a}`]);

export const convert = (k, x) => {
  const factor = PAIRS[Math.floor((k - 1) / 2)][2];
  const forward = k % 2 === 1;
  if (factor === null) return forward ? ((x - 32) * 5) / 9 : (x * 9) / 5 + 32;
  // 1/3,6 et 1/4,1858 se multiplient par l'inverse exact plutôt que par un quotient arrondi.
  return forward ? x * factor : x / factor;
};
