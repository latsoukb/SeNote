/** Édition école : le Drive suit « Tous les cahiers », sans fichier technique visible. */
import { TextDecoder, TextEncoder } from 'util';
import { createFakeDrive } from './drive/fakeDrive';
import { getDriveStatus, mergeWithGoogleDrive, syncToGoogleDrive } from './googleDriveSync';

Object.assign(global, { TextEncoder, TextDecoder });

jest.mock('./appConfig', () => ({
  ensureAppConfig: async () => {},
  getGoogleAuthClientId: () => 'client',
  getGoogleTokenExchangeUrl: () => '',
  getGoogleWebClientId: () => 'client',
}));
jest.mock('./exportNotebookPdf', () => ({
  notebookToPdfBlob: async (nb) => new Blob([`%PDF ${nb.title}`], { type: 'application/pdf' }),
}));
jest.mock('./pageImages', () => ({
  collectPageImageRefs: () => [],
  collectPdfSourceIds: () => new Set(),
  exportPageImages: async () => ({}),
  getPdfSource: async () => null,
  importPageImages: async () => {},
  listPdfSourceIds: async () => [],
  putPdfSource: async () => {},
}));

const nb = (id, title, folderId = null, at = 100) => ({ id, title, folderId, updatedAt: at, sections: [] });
const F = (id, name, parentId = null) => ({ id, name, parentId });
let drive;

beforeEach(() => {
  drive = createFakeDrive();
  global.fetch = drive.fetch;
  localStorage.clear();
  localStorage.setItem('senote-pref-senote_drive_token', 'jeton');
  localStorage.setItem('senote-pref-senote_drive_token_expiry', String(Date.now() + 3_600_000));
  localStorage.setItem('senote-pref-senote_drive_email', 'eleve@example.com');
});

const workspace = () => ({
  savedAt: 10,
  folders: [F('c', 'Cours', 'a'), F('a', 'Année')],
  notebooks: [nb('n1', 'Algèbre', 'c'), nb('n2', 'Journal')],
  trash: { notebooks: [], pages: [] },
});

test('mêmes dossiers, sous-dossiers et cahiers ; aucun JSON visible', async () => {
  await syncToGoogleDrive(workspace());
  expect(drive.tree()).toEqual(['SeNote', 'SeNote/Année', 'SeNote/Année/Cours', 'SeNote/Année/Cours/Algèbre.pdf', 'SeNote/Journal.pdf']);
  expect([...drive.files.values()].find((f) => f.name === 'senote-workspace.json').space).toBe('appDataFolder');

  const w = workspace();
  w.folders = [F('c', 'Cours 2'), F('a', 'Année', 'c')]; // sorti, renommé, et les rôles inversés
  w.notebooks = [nb('n1', 'Algèbre', 'a', 200)];
  w.trash.notebooks = [nb('n2', 'Journal')];
  await syncToGoogleDrive(w);
  expect(drive.tree()).toEqual(['SeNote', 'SeNote/Cours 2', 'SeNote/Cours 2/Année', 'SeNote/Cours 2/Année/Algèbre.pdf']);

  // Tablette neuve : la sauvegarde cachée suffit.
  const restored = await mergeWithGoogleDrive({ folders: [], notebooks: [] });
  expect(restored.notebooks.map((n) => n.title)).toEqual(['Algèbre']);
});

test('ancienne sauvegarde visible : lue, puis retirée une fois la nouvelle en place', async () => {
  await syncToGoogleDrive(workspace());
  drive.asBefore();
  expect(drive.tree().some((p) => p.endsWith('senote-workspace.json'))).toBe(true);
  const json = [...drive.files.values()].find((f) => f.name === 'senote-workspace.json');
  json.parents = [[...drive.files.values()].find((f) => f.name === 'SeNote' && f.appProperties.senoteApp).id];
  localStorage.removeItem('senote-pref-senote_drive_hidden_workspace_id');
  const restored = await mergeWithGoogleDrive({ folders: [], notebooks: [] });
  expect(restored.notebooks).toHaveLength(2);
  await syncToGoogleDrive(workspace());
  expect(drive.tree().filter((p) => /json|sources/.test(p))).toEqual([]);
});

test('connexion sans l’espace privé : les PDF partent, rien de technique, et les réglages le disent', async () => {
  drive.appdata = false;
  expect(await syncToGoogleDrive(workspace())).toMatchObject({ needsReconnect: true });
  expect(drive.tree()).toContain('SeNote/Journal.pdf');
  expect(drive.tree().filter((p) => /json|sources/.test(p))).toEqual([]);
  expect((await getDriveStatus()).needsReconnect).toBe(true);
  drive.appdata = true;
  expect((await syncToGoogleDrive(workspace())).needsReconnect).toBeUndefined();
  expect((await getDriveStatus()).needsReconnect).toBe(false);
});
