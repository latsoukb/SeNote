/**
 * Forme exacte d'un résultat décimal, pour l'affichage naturel et la touche S⇔D :
 * fraction, multiple rationnel de π, ou racine carrée. Retourne null si rien de simple ne correspond.
 */
import { gcd } from './math';

/** Fraction p/q la plus simple à tolérance près (fractions continues), ou null. */
const toFraction = (x, maxDen, maxDigits, tol) => {
  let [h0, h1, k0, k1] = [0, 1, 1, 0];
  let r = x;
  for (let i = 0; i < 24; i += 1) {
    const a = Math.floor(r);
    [h0, h1] = [h1, a * h1 + h0];
    [k0, k1] = [k1, a * k1 + k0];
    if (k1 > maxDen || String(h1).length + String(k1).length > maxDigits) return null;
    if (Math.abs(x - h1 / k1) <= tol * x) return [h1, k1];
    if (r === a) return null;
    r = 1 / (r - a);
  }
  return null;
};

/** { sign, n, d, root, pi } représente sign · n·√root·π / d. */
export const toExact = (value) => {
  if (!Number.isFinite(value) || value === 0 || Number.isInteger(value)) return null;
  const sign = value < 0 ? -1 : 1;
  const x = Math.abs(value);
  if (x < 1e-8 || x > 1e8) return null;
  const plain = toFraction(x, 99999999, 9, 1e-14);
  if (plain) return { sign, n: plain[0], d: plain[1], root: 1, pi: false };
  const byPi = toFraction(x / Math.PI, 999, 7, 1e-13);
  if (byPi) return { sign, n: byPi[0], d: byPi[1], root: 1, pi: true };
  const square = toFraction(x * x, 9999, 7, 1e-13);
  if (square) {
    // √(p/q) = √(pq)/q, puis on sort les carrés parfaits.
    let inside = square[0] * square[1];
    let out = 1;
    for (let k = 2; k * k <= inside; k += 1) {
      while (inside % (k * k) === 0) {
        inside /= k * k;
        out *= k;
      }
    }
    const g = gcd(out, square[1]);
    if (inside < 1000) return { sign, n: out / g, d: square[1] / g, root: inside, pi: false };
  }
  return null;
};

/** Numérateur affiché : « 2√3 », « π », « 5 ». */
export const numeratorText = ({ n, root, pi }) => {
  const tail = `${root > 1 ? `√${root}` : ''}${pi ? 'π' : ''}`;
  return tail && n === 1 ? tail : `${n}${tail}`;
};
