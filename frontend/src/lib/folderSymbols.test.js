import { FOLDER_SYMBOLS, folderSymbol } from './folderSymbols';
import { newFolder } from '../mock/mock';
import { mergeWorkspaces } from './workspaceMerge';

test('les douze matières demandées et huit autres, sans doublon', () => {
  expect(FOLDER_SYMBOLS.map((s) => s.name).slice(0, 12)).toEqual(['Maths', 'Code', 'Sciences', 'Langues', 'Histoire', 'Géographie', 'Musique', 'Art', 'Sport', 'Business', 'Droit', 'Santé']);
  expect(new Set(FOLDER_SYMBOLS.map((s) => s.id)).size).toBe(20);
});

test('un dossier sans icône reste exactement comme avant ; une icône inconnue ne casse rien', () => {
  expect('symbol' in newFolder('A')).toBe(false);
  expect(newFolder('A', '#123456', 'maths')).toMatchObject({ icon: 'folder', symbol: 'maths', color: '#123456' });
  expect(folderSymbol({ icon: 'bag' })).toBeNull();
  expect(folderSymbol({ symbol: 'plus-tard' })).toBeNull();
});

test('une version plus ancienne de l’app (qui réécrit `icon`) ne perd pas l’icône choisie', () => {
  const old = (f) => ({ ...f, icon: f.icon === 'bag' ? 'bag' : 'folder' });
  const f = newFolder('Maths', '#10B981', 'maths');
  expect(old(f)).toEqual(f);
  expect(mergeWorkspaces({ folders: [f] }, { folders: [] }).folders[0].symbol).toBe('maths');
});
