import { contentSignature, versionsToDrop } from './versions';

const DAY = 24 * 3600_000;
const T = new Date(2026, 11, 26, 12).getTime();

test('les 12 dernières versions, puis une par jour pendant 14 jours', () => {
  const recent = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, at: T - i * 600_000 }));
  const old = Array.from({ length: 60 }, (_, i) => ({ id: `o${i}`, at: T - DAY - Math.floor(i / 2) * DAY - (i % 2) * 3600_000 }));
  const dropped = versionsToDrop([...recent, ...old]).map((m) => m.id);
  const kept = old.filter((m) => !dropped.includes(m.id));
  expect(dropped.some((id) => id.startsWith('r'))).toBe(false);
  expect(kept).toHaveLength(14);
  expect(new Set(kept.map((m) => new Date(m.at).toDateString())).size).toBe(14);
});

test('même contenu, même empreinte ; le titre ne compte pas', () => {
  const nb = { title: 'A', sections: [{ pages: [{ strokes: [1] }] }] };
  expect(contentSignature(nb)).toBe(contentSignature({ ...nb, title: 'B' }));
  expect(contentSignature(nb)).not.toBe(contentSignature({ sections: [{ pages: [{ strokes: [2] }] }] }));
});
