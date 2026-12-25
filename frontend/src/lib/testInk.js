/** Encre d'essai : un mot en cursive d'un seul trait, avec ses boucles, comme au stylet. */
const LETTERS = {
  // Points de passage (x de 0 à la largeur, y vers le bas ; ligne d'écriture = 0).
  B: [[0, 0], [3, -40], [4, -44], [2, -10], [0, 0], [3, -40], [18, -42], [22, -32], [8, -24], [24, -18], [22, -4], [4, 0], [18, -2], [28, -8]],
  o: [[0, -8], [8, -20], [15, -18], [15, -6], [8, 0], [2, -6], [4, -16], [10, -20], [16, -16], [22, -15]],
  n: [[0, -8], [4, -20], [5, 0], [6, -12], [12, -20], [16, -16], [16, -4], [20, 0], [24, -6]],
  j: [[0, -12], [5, -20], [6, 0], [5, 16], [0, 22], [-4, 16], [2, 6], [12, -6]],
  u: [[0, -14], [2, -20], [3, -4], [8, 0], [14, -6], [15, -20], [16, -4], [20, 0], [25, -8]],
  r: [[0, -8], [5, -22], [6, -16], [14, -19], [13, -4], [17, 0], [22, -5]],
};

export const cursiveWord = (text = 'Bonjour', x0 = 100, y0 = 200, size = 1) => {
  const way = [];
  let x = x0;
  [...text].forEach((c) => {
    const pts = LETTERS[c];
    pts.forEach(([px, py]) => way.push({ x: x + px * size, y: y0 + py * size }));
    x = way[way.length - 1].x + 2 * size;
  });
  const out = [way[0]];
  for (let i = 1; i < way.length; i += 1) {
    const a = way[i - 1];
    const b = way[i];
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 3));
    for (let k = 1; k <= n; k += 1) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
};
