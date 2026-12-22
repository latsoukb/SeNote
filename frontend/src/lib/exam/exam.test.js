import { analysePages, parseScore } from './analyse';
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
  ['Bien.\nNOTE : 14/20', 14],
  ['**NOTE : 14,5/20**', 14.5],
  ['NOTE : **8 / 20**', 8],
  ['NOTE : 3/20 puis après relecture\nNote finale : 12.25/20', 12.25],
  ['NOTE : 0/20', 0],
  ['NOTE : 25/20', null],
  ['NOTE : 7/10', null],
  ['Tu as 14 sur 20', null],
  ['', null],
])('note lue dans « %s »', (text, score) => {
  expect(parseScore(text, 20)).toBe(score);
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

test('correction : images figées, sujet et corrigé joints, note lue', async () => {
  const result = { id: 'r1', titre: 'Devoir', outOf: 20 };
  await expect(correctCopy(result)).rejects.toThrow('introuvable');
  expect(sendPublic).not.toHaveBeenCalled();
  await examStore.set('copie:r1', ['data:image/jpeg;base64,AA']);
  await examStore.set('sujet:r1', { subject: 'S'.repeat(40000), correction: 'C' });
  sendPublic.mockResolvedValue({ text: 'Bien\nNOTE : 15/20', via: 'byok', provider: 'openai' });
  expect(await correctCopy(result)).toEqual({ correction: 'Bien\nNOTE : 15/20', score: 15, via: 'byok', provider: 'openai' });
  const sent = sendPublic.mock.calls[0][0];
  expect(sent.history).toEqual([]);
  expect(sent.images).toHaveLength(1);
  expect(sent.documents.map((d) => [d.name, d.text.length])).toEqual([['Sujet', 30000], ['Corrigé', 1]]);
  expect(gradingPrompt(result).length).toBeLessThan(4000);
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
