import { cardOrder, deleteRevision, listRevisions, parseCards, parseQuiz, readObjects, saveRevision } from './revision';
import { buildSystemPrompt, REVISION_PROMPT, SENIA_PROMPT } from './prompt';
import { buildRequest } from './byok';

test('réponse entourée de texte ou coupée : les fiches complètes restent', () => {
  const raw = 'Voici :\n```json\n[{"q":"Quoi { ?","r":"Ceci \\"cité\\""},{"q":"A","r":"B"},{"q":"coupée","r":"non fin';
  expect(parseCards(raw)).toEqual([{ q: 'Quoi { ?', r: 'Ceci "cité"' }, { q: 'A', r: 'B' }]);
  expect(readObjects('rien')).toEqual([]);
  expect(readObjects(null)).toEqual([]);
});

test('formule LaTeX avec une seule barre oblique', () => {
  expect(parseCards('[{"q":"Dérivée ?","r":"$\\cos x$"}]')).toEqual([{ q: 'Dérivée ?', r: '$\\cos x$' }]);
});

test('quiz : choix mélangés, la bonne réponse suit ; questions bancales écartées', () => {
  const raw = '[{"q":"Capitale ?","choix":["Dakar","Thiès","Touba","Kaolack"],"bon":0,"pourquoi":"Cours."},{"q":"Hors limite","choix":["a","b"],"bon":7},{"q":"Double","choix":["a","a"],"bon":0}]';
  for (const r of [0, 0.4, 0.99]) {
    const quiz = parseQuiz(raw, () => r);
    expect(quiz).toHaveLength(1);
    expect(quiz[0].choices[quiz[0].good]).toBe('Dakar');
    expect(quiz[0].choices).toHaveLength(4);
  }
});

test('fiches à revoir avant les fiches sues', () => {
  expect(cardOrder([{ known: true }, {}, { known: true }, {}])).toEqual([1, 3, 0, 2]);
});

test('révisions gardées par cahier', () => {
  localStorage.clear();
  saveRevision({ id: 'a', notebookId: 'n1' });
  saveRevision({ id: 'b', notebookId: 'n2' });
  saveRevision({ id: 'a', notebookId: 'n1', score: 3 });
  expect(listRevisions('n1')).toEqual([{ id: 'a', notebookId: 'n1', score: 3 }]);
  deleteRevision('a');
  expect(listRevisions('n1')).toEqual([]);
});

test('mode révision : la règle « jamais la solution » reste en tête, avec sa clé comme par le serveur', () => {
  const prompt = buildSystemPrompt({ level: 'tle' }, 'revision');
  expect(prompt.startsWith(SENIA_PROMPT)).toBe(true);
  expect(prompt).toContain(REVISION_PROMPT);
  expect(prompt).toContain('Terminale');
  expect(buildSystemPrompt(null)).toBe(SENIA_PROMPT);
  const body = JSON.parse(buildRequest('k', { messages: [{ role: 'user', content: 'x' }], mode: 'revision' }).init.body);
  expect(body.systemInstruction.parts[0].text).toContain('MODE RÉVISION');
  expect(body.generationConfig.maxOutputTokens).toBe(3000);
});
