/** Petites pertes : message jamais renvoyé, réponse de SeNia coupée, données laissées par « Effacer ». */
const mockRpc = jest.fn();
jest.mock('./supabase', () => ({ supabase: { rpc: (...a) => mockRpc(...a) } }));
const mockDeleted = [];
const mockRemoved = [];
jest.mock('./localDb', () => ({ runLocal: async () => undefined, deleteLocal: async (n) => void mockDeleted.push(n) }));
jest.mock('./idbStore', () => ({
  createStore: (db) => ({
    get: async () => undefined,
    set: async () => true,
    keys: async () => ['senote-data-v3.illisible.5', 'senote-data-v3:autre'],
    remove: async (k) => void mockRemoved.push(`${db}/${k}`),
  }),
}));

import { sendMessage } from './friends/api';
import { isRetryable } from './friends/logic';
import { loadConversations, saveConversations } from './senia/storage';
import { captureAccountData } from './sync/localAdapters';

beforeEach(() => localStorage.clear());

test.each([[500, true], [503, true], [400, false], [403, false]])('message refusé avec %i : renvoyé tout seul = %s', async (status, retry) => {
  mockRpc.mockResolvedValue({ data: null, status, error: { message: 'panne', code: 'X' } });
  const err = await sendMessage('u', 'salut', 'c').catch((e) => e);
  expect(isRetryable(err)).toBe(retry);
});

test('réponse de SeNia coupée par un rechargement : dite interrompue, une seule fois', () => {
  const talk = (id, answer) => ({ id, updatedAt: 1, messages: [{ id: `q${id}`, role: 'eleve', text: 'Q' }, ...(answer ? [{ id: `r${id}`, role: 'senia', ...answer }] : [])] });
  saveConversations([talk('a', { text: 'Commence par', partial: true }), talk('b', { text: 'Entière', partial: false }), talk('c')]);
  const read = () => Object.fromEntries(loadConversations().map((c) => [c.id, c.messages[1]?.text]));
  const once = read();
  expect(once.a).toMatch(/^Commence par[\s\S]*interrompue/);
  expect(once.b).toBe('Entière');
  expect(once.c).toMatch(/interrompue/);
  saveConversations(loadConversations());
  expect(read()).toEqual(once);
});

test('« Effacer » : plus rien du compte, et rien des autres comptes', async () => {
  ['senote-data-v3', 'senote-data-v3.journal.x1', 'senote-planning', 'senote-revisions', 'senote-exam-history', 'senote-senia-v1'].forEach((k) => localStorage.setItem(k, '1'));
  localStorage.setItem('senote-exam-history', JSON.stringify([{ id: 'e1', titre: 'Bac' }]));
  localStorage.setItem('senote-data-v3:autre', 'à garder');
  localStorage.setItem('senote-data-v3.journal:autre.x2', 'à garder');
  await captureAccountData()();
  expect(Object.keys(localStorage).sort()).toEqual(['senote-data-v3.journal:autre.x2', 'senote-data-v3:autre']);
  expect(mockDeleted).toEqual(expect.arrayContaining(['senote-versions', 'senote-audio', 'senote-ink-index', 'senote-page-images']));
  expect(mockRemoved).toEqual(expect.arrayContaining(['senote-workspace/senote-data-v3.illisible.5', 'senote-examens/copie:e1']));
  expect(mockRemoved).not.toContain('senote-workspace/senote-data-v3:autre');
});
