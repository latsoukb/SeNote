import { RECENT_FONTS_KEY, readRecentFontIds, recordFontUse, sortFontsByRecent } from './textFontRecent';

const FONTS = [{ id: 'sans' }, { id: 'serif' }, { id: 'mono' }, { id: 'hand' }, { id: 'baltime' }];
const ids = (list) => list.map((f) => f.id);

beforeEach(() => localStorage.clear());

describe('sortFontsByRecent', () => {
  test('sans historique, l’ordre d’origine est conservé', () => {
    expect(ids(sortFontsByRecent(FONTS, []))).toEqual(['sans', 'serif', 'mono', 'hand', 'baltime']);
  });

  test('la dernière police utilisée passe en haut, les autres suivent leur ordre', () => {
    expect(ids(sortFontsByRecent(FONTS, ['hand', 'sans']))).toEqual(['hand', 'sans', 'serif', 'mono', 'baltime']);
  });

  test('ne mute pas la liste d’origine', () => {
    sortFontsByRecent(FONTS, ['baltime']);
    expect(ids(FONTS)[0]).toBe('sans');
  });
});

describe('recordFontUse', () => {
  test('enregistre la dernière utilisation en tête, sans doublon', () => {
    recordFontUse('serif');
    recordFontUse('hand');
    recordFontUse('serif');
    expect(readRecentFontIds()).toEqual(['serif', 'hand']);
    expect(JSON.parse(localStorage.getItem(RECENT_FONTS_KEY))).toEqual(['serif', 'hand']);
  });

  test('une valeur corrompue dans le stockage est ignorée', () => {
    localStorage.setItem(RECENT_FONTS_KEY, '{pas du json');
    expect(readRecentFontIds()).toEqual([]);
    recordFontUse('mono');
    expect(readRecentFontIds()).toEqual(['mono']);
  });
});
