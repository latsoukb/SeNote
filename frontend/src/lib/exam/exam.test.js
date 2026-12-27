import { analysePages, gradeFrom, withoutScore } from './analyse';
import { correctCopy, examStore, gradingPrompt, groupPages, MAX_SENT_PAGES, writtenPages } from './correction';
import { addResult, clearSession, formatClock, formatDuration, loadHistory, loadSession, remainingMs, removeResult, saveSession, updateResult } from './store';
import { sendPublic } from '../senia/publicProvider';

jest.mock('../senia/publicProvider', () => ({ sendPublic: jest.fn() }));
jest.mock('../idbStore', () => {
  const data = new Map();
  return { createStore: () => ({ get: async (k) => data.get(k), set: async (k, v) => data.set(k, v) && true, remove: async (k) => data.delete(k) }) };
});
beforeEach(() => localStorage.clear());

const sujet = 'Exemple DEVOIR · MATHÉMATIQUES\nDevoir surveillé\nDurée : 1 heure · Calculatrice interdite · Barème sur 20\nExercice 1';

test('le corrigé est écarté du sujet, durée et barème lus', () => {
  const a = analysePages([sujet, 'Corrigé Ex. 1. A = 2x²']);
  expect(a).toMatchObject({ subjectPages: 1, durationMin: 60, outOf: 20 });
  expect(a.subject).not.toContain('2x²');
  expect(a.correction).toContain('2x²');
});

test.each([
  ['Correction de l’exercice 1', 1],
  ['Éléments de correction', 1],
  ['Exemple Corrigé', 1],
  ['Exercice 4 : corrige les phrases', 2],
  ['Annexe', 2],
])('deuxième page « %s » : %i page(s) de sujet', (second, pages) => {
  expect(analysePages([sujet, second]).subjectPages).toBe(pages);
});

test('jamais un sujet vide, même si la première page parle de correction', () => {
  expect(analysePages(['Correction orthographique — épreuve']).subjectPages).toBe(1);
  expect(analysePages(['', '']).subjectPages).toBe(2);
});

test.each([
  ['Durée : 3 heures', 180],
  ['DURÉE 2h30', 150],
  ['Durée : 1 h 30 min', 90],
  ['durée : 45 minutes', 45],
  ['Durée : 2 min', null],
  ['Sans indication', null],
  ['Durée de l’expérience : 3 jours', null],
])('« %s » → %s', (text, minutes) => {
  expect(analysePages([text]).durationMin).toBe(minutes);
});

test.each([
  ['Ex 1\nPoints : 6/8\nEx 2\n**Points :** 5,5/12', 11.5],
  ['Points : 0/8\nPoints : 0/12\nNOTE : 9/20', 0],
  ['Points : 6/8', null], // total 8, pas 20
  ['Points : 9/8\nPoints : 5/12', null],
  ['Points : ?\nPoints : 5/12', null],
  ['Points : 6/8\nPoints : ?/12', null],
  ['NOTE : 14/20', null], // annoncée sans détail
  ['', null],
])('note calculée depuis « %s »', (text, score) => {
  expect(gradeFrom(text, 20).score).toBe(score);
  expect(Boolean(gradeFrom(text, 20).reason)).toBe(score === null);
});

test('un barème absent du sujet est refusé ; une note annoncée est retirée du texte', () => {
  expect(gradeFrom('Points : 4/10\nPoints : 5/10', 20, 'Exercice 1 (8 points) Exercice 2 (12 points)').score).toBeNull();
  expect(gradeFrom('Points : 4/8\nPoints : 5/12', 20, 'Exercice 1 (8 points) Exercice 2 (12 points)').score).toBe(9);
  expect(withoutScore('Bien\n**NOTE : 15/20**\nNote bien la méthode : utile')).toBe('Bien\n\nNote bien la méthode : utile');
});

test('pages réparties en 3 images au plus, sans en perdre jusqu’à la limite', () => {
  [1, 2, 3, 4, 5, 7, 12, 13, 40].forEach((n) => {
    const groups = groupPages(Array.from({ length: n }, (_, i) => i));
    expect(groups.length).toBe(Math.min(3, n));
    expect(groups.every((g) => g.length >= 1 && g.length <= 4)).toBe(true);
    expect(groups.flat()).toEqual(Array.from({ length: Math.min(n, MAX_SENT_PAGES) }, (_, i) => i));
  });
});

test('seules les pages écrites comptent', () => {
  const nb = { sections: [{ id: 's', pages: [{ strokes: [] }, { strokes: [{}] }, { textBoxes: [{ text: ' ' }] }, { textBoxes: [{ text: 'x = 2' }] }] }] };
  expect(writtenPages(nb)).toHaveLength(2);
});

test('correction : sujet en image puis copie, note tirée des points', async () => {
  const result = { id: 'r1', titre: 'Devoir', outOf: 20, pages: 2 };
  await expect(correctCopy(result)).rejects.toThrow('introuvable');
  await examStore.set('copie:r1', ['data:image/jpeg;base64,AA']);
  await examStore.set('sujet:r1', { subject: ' ' });
  await expect(correctCopy(result)).rejects.toThrow('à l’aveugle');
  expect(sendPublic).not.toHaveBeenCalled();
  sendPublic.mockResolvedValue({ text: 'Bien\nPoints : 15/20\nNOTE : 18/20', via: 'byok', provider: 'openai' });
  await examStore.set('sujet-image:r1', 'data:image/jpeg;base64,SS');
  expect(await correctCopy(result)).toEqual({ correction: 'Bien\nPoints : 15/20', score: 15, reason: null, via: 'byok', provider: 'openai' });
  expect(sendPublic.mock.calls[0][0].images).toEqual(['data:image/jpeg;base64,SS', 'data:image/jpeg;base64,AA']);
  await examStore.set('sujet:r1', { subject: 'S'.repeat(40000), correction: 'C' });
  await correctCopy(result);
  const sent = sendPublic.mock.calls[1][0];
  expect(sent.history).toEqual([]);
  expect(sent.documents.map((d) => [d.name, d.text.length])).toEqual([['Sujet', 30000], ['Corrigé', 1]]);
  expect(gradingPrompt(result, { subjectImage: true }).length).toBeLessThan(4000);
  expect((await correctCopy({ ...result, pages: 30 })).score).toBeNull();
});

test('session et historique', () => {
  expect(loadSession()).toBeNull();
  saveSession({ id: 'e', notebookId: 'n', endsAt: 1000 });
  expect(remainingMs(loadSession(), 400)).toBe(600);
  expect(remainingMs(loadSession(), 5000)).toBe(0);
  clearSession();
  expect(loadSession()).toBeNull();
  localStorage.setItem('senote-exam', '{"id":1}');
  expect(loadSession()).toBeNull();
  for (let i = 0; i < 60; i += 1) addResult({ id: `r${i}`, titre: 't' });
  expect(loadHistory()).toHaveLength(50);
  updateResult('r59', { score: 12 });
  expect(loadHistory()[0]).toMatchObject({ id: 'r59', score: 12 });
  removeResult('r59');
  expect(loadHistory()[0].id).toBe('r58');
});

test('affichage du temps', () => {
  expect([formatClock(0), formatClock(1), formatClock(65000), formatClock(3600000)]).toEqual(['0:00', '0:01', '1:05', '1:00:00']);
  expect([formatDuration(45), formatDuration(60), formatDuration(95)]).toEqual(['45 min', '1 h', '1 h 35']);
});
