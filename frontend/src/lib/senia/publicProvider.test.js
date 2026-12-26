import { TextDecoder, TextEncoder } from 'util';
import { QuotaError, SATURATED_MESSAGE, sendPublic, toChatMessages } from './publicProvider';
import { byokChat, ByokError, loadByok } from './byok';
import { sendToSenia } from '.';
import { loadUseOwnAi, saveUseOwnAi } from './ownAi';

jest.mock('../supabase', () => ({
  supabase: { auth: { getSession: () => Promise.resolve({ data: { session: { access_token: 't' } } }) } },
}));
jest.mock('./byok', () => ({
  loadByok: jest.fn(),
  byokChat: jest.fn(),
  ByokError: class ByokError extends Error {},
}));

Object.assign(global, { TextDecoder, TextEncoder });

const stream = (...events) => {
  const chunks = events.map((e) => new TextEncoder().encode(`data: ${JSON.stringify(e)}\n\n`));
  return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (chunks.length ? { done: false, value: chunks.shift() } : { done: true }) }) } };
};
const fail = (status, body = {}) => ({ ok: false, status, json: async () => body });
const ok = () => stream({ delta: 'Bonjour' }, { done: true, used: 1, limit: 20 });
const saturatedRes = () => fail(503, { error: 'saturated' });
const quotaRes = (n) => () => fail(429, { error: 'quota', used: n, limit: n });

const send = (over = {}) => sendPublic({ history: [], text: 'salut', ...over });
const withKey = () => loadByok.mockResolvedValue({ provider: 'gemini', key: 'k' });

beforeEach(() => {
  localStorage.clear();
  jest.resetAllMocks();
  loadByok.mockResolvedValue(null);
  global.fetch = jest.fn();
});

test('réponse gratuite : la clé connectée n’est pas utilisée', async () => {
  withKey();
  fetch.mockResolvedValue(ok());
  expect(await send()).toEqual({ text: 'Bonjour', quota: { used: 1, limit: 20 } });
  expect(byokChat).not.toHaveBeenCalled();
});

test('saturation sans clé : message exact', async () => {
  fetch.mockResolvedValue(saturatedRes());
  await expect(send()).rejects.toMatchObject({ code: 'saturated', message: SATURATED_MESSAGE });
  expect(SATURATED_MESSAGE).toBe('SeNia se repose, reviens demain ou connecte ton IA');
});

test.each([500, 502, 503, 404, 429])('panne %s du serveur : même message, aucune erreur technique', async (status) => {
  fetch.mockResolvedValue(fail(status, { error: 'x' }));
  await expect(send()).rejects.toMatchObject({ message: SATURATED_MESSAGE });
});

test('saturation avec clé : bascule, « via ton IA », pièces jointes transmises', async () => {
  withKey();
  fetch.mockResolvedValue(saturatedRes());
  byokChat.mockResolvedValue('Via clé');
  const onDelta = jest.fn();
  const documents = [{ name: 'a', text: 'b' }];
  expect(await send({ images: ['img'], documents, onDelta })).toEqual({ text: 'Via clé', quota: null, via: 'byok', provider: 'gemini', fallback: true });
  expect(byokChat).toHaveBeenCalledWith(expect.objectContaining({ images: ['img'], documents, provider: 'gemini' }));
  expect(onDelta).toHaveBeenLastCalledWith('Via clé');
});

test('saturation avec clé invalide : message de saturation, pas l’erreur du fournisseur', async () => {
  withKey();
  fetch.mockResolvedValue(saturatedRes());
  byokChat.mockRejectedValue(new ByokError('Le fournisseur refuse cette clé.'));
  await expect(send()).rejects.toMatchObject({ message: SATURATED_MESSAGE });
});

test.each([20, 100])('quota %s atteint sans clé : QuotaError', async (n) => {
  fetch.mockImplementation(async () => quotaRes(n)());
  const err = await send().catch((e) => e);
  expect(err).toBeInstanceOf(QuotaError);
  expect(err).toMatchObject({ used: n, limit: n });
});

test.each([20, 100])('quota %s atteint avec clé : la clé prend le relais', async (n) => {
  withKey();
  fetch.mockResolvedValue(quotaRes(n)());
  byokChat.mockResolvedValue('ok');
  expect(await send()).toEqual({ text: 'ok', quota: { used: n, limit: n }, via: 'byok', provider: 'gemini', fallback: true });
});

test('message trop long : refusé par SeNia, la clé répond (pas de limite perdue)', async () => {
  withKey();
  fetch.mockResolvedValue(fail(400));
  byokChat.mockResolvedValue('long ok');
  expect((await send({ text: 'x'.repeat(5000) })).via).toBe('byok');
});

test('hors ligne : message de connexion, avec ou sans clé', async () => {
  fetch.mockRejectedValue(new TypeError('Failed to fetch'));
  await expect(send()).rejects.toMatchObject({ code: 'offline' });
  withKey();
  byokChat.mockRejectedValue(new ByokError('offline'));
  await expect(send()).rejects.toMatchObject({ code: 'offline' });
});

test('réponse coupée en route : interrompue, ou reprise par la clé', async () => {
  fetch.mockImplementation(async () => stream({ delta: 'déb' }, { error: 'interrupted' }));
  await expect(send()).rejects.toMatchObject({ code: 'interrupted' });
  withKey();
  byokChat.mockResolvedValue('entier');
  expect((await send()).text).toBe('entier');
});

test('les messages de quota et de saturation ne repartent pas dans l’historique', () => {
  const history = ['quota', 'saturated', 'error'].map((kind) => ({ role: 'senia', text: kind, kind }));
  expect(toChatMessages(history, 'q')).toEqual([{ role: 'user', content: 'q' }]);
});

test('mode école : démonstration locale, aucun appel réseau ni clé', async () => {
  const reply = await sendToSenia({ history: [], text: 'Aide-moi', level: { level: '3e' }, image: null });
  expect(reply.text).toBeTruthy();
  expect(fetch).not.toHaveBeenCalled();
  expect(loadByok).not.toHaveBeenCalled();
  expect(byokChat).not.toHaveBeenCalled();
});

describe('interrupteur « Utiliser mon IA »', () => {
  const turn = (on) => saveUseOwnAi(on);

  test('activé avec une clé : la clé répond, rien ne part chez SeNote', async () => {
    withKey();
    turn(true);
    byokChat.mockResolvedValue('Ma clé');
    expect(await send({ level: { level: '3e' } })).toEqual({ text: 'Ma clé', quota: null, via: 'byok', provider: 'gemini' });
    expect(byokChat).toHaveBeenCalledWith(expect.objectContaining({ level: { level: '3e' } }));
    expect(fetch).not.toHaveBeenCalled();
  });

  test('désactivé : SeNia par défaut, sans mention de la clé', async () => {
    withKey();
    turn(false);
    fetch.mockResolvedValue(ok());
    const reply = await send();
    expect(reply).toEqual({ text: 'Bonjour', quota: { used: 1, limit: 20 } });
    expect(byokChat).not.toHaveBeenCalled();
  });

  test('activé mais clé retirée : SeNia par défaut', async () => {
    turn(true);
    fetch.mockResolvedValue(ok());
    expect((await send()).text).toBe('Bonjour');
  });

  test('activé et clé refusée : l’erreur du fournisseur est dite, sans repli silencieux', async () => {
    withKey();
    turn(true);
    byokChat.mockRejectedValue(new ByokError('Le fournisseur refuse cette clé.'));
    await expect(send()).rejects.toBeInstanceOf(ByokError);
    expect(fetch).not.toHaveBeenCalled();
  });

  test('le choix est mémorisé sur l’appareil', () => {
    expect(loadUseOwnAi()).toBe(false);
    turn(true);
    expect(localStorage.getItem('senote-senia-own-ai')).toBe('true');
    expect(loadUseOwnAi()).toBe(true);
  });
});
