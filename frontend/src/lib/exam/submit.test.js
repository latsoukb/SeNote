import { submitExam, FREEZE_TIMEOUT_MS } from './submit';
import { freezeCopy } from './correction';
import { loadHistory, loadSession, saveSession } from './store';

jest.mock('./correction', () => ({ freezeCopy: jest.fn(), writtenPages: (n) => n.written }));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));

const session = { id: 'ex-1', titre: 'Sujet', notebookId: 'nb', outOf: 20, durationMin: 30, startedAt: 0, endsAt: 1800000 };

beforeEach(() => {
  localStorage.clear();
  saveSession(session);
});

test('la séance est close et le résultat noté avant la fin de l’enregistrement', () => {
  freezeCopy.mockReturnValue(new Promise(() => {}));
  submitExam(session, { written: [{}] }, 60000);
  expect(loadSession()).toBeNull();
  expect(loadHistory()[0]).toMatchObject({ status: 'saving', usedSec: 60, pages: 1 });
});
test('enregistrée : à corriger', async () => {
  freezeCopy.mockResolvedValue({ pages: 1, saved: true });
  await submitExam(session, { written: [{}] }, 60000);
  expect(loadHistory()[0].status).toBe('todo');
});
test('sans réponse : déclarée non enregistrée, jamais bloquée', async () => {
  jest.useFakeTimers();
  freezeCopy.mockReturnValue(new Promise(() => {}));
  const done = submitExam(session, { written: [{}] }, 60000);
  jest.advanceTimersByTime(FREEZE_TIMEOUT_MS);
  await done;
  expect(loadHistory()[0].status).toBe('lost');
  jest.useRealTimers();
});
test('copie vide : rien à enregistrer', async () => {
  freezeCopy.mockClear();
  await submitExam(session, { written: [] }, 60000);
  expect(loadHistory()[0].status).toBe('empty');
  expect(freezeCopy).not.toHaveBeenCalled();
});
