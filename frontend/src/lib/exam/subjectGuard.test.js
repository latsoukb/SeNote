import { insertsIntoSubject, isSubjectPage, safeAddMode, subjectPageCount } from './subjectGuard';

describe('sujet pendant l’épreuve', () => {
  it('une ancienne session compte 1 page de sujet', () => {
    expect(subjectPageCount({})).toBe(1);
    expect(subjectPageCount({ subjectPages: 0 })).toBe(1);
    expect(subjectPageCount({ subjectPages: 3 })).toBe(3);
  });

  it('ajouter après une page du sujet ajoute à la fin, pas au milieu', () => {
    // sujet = pages 0 et 1 ; l'élève est sur la page 0
    expect(safeAddMode('after', 0, 2)).toBe('end');
    expect(safeAddMode('before', 0, 2)).toBe('end');
    expect(safeAddMode('before', 1, 2)).toBe('end');
  });

  it('après le sujet, les modes d’origine sont gardés', () => {
    expect(safeAddMode('after', 2, 2)).toBe('after');
    expect(safeAddMode('before', 2, 2)).toBe('before');
    expect(safeAddMode('end', 0, 2)).toBe('end');
  });

  it('insertion depuis une miniature : refusée dans le sujet, permise après', () => {
    expect(insertsIntoSubject(0, 'before', 2)).toBe(true);
    expect(insertsIntoSubject(1, 'after', 2)).toBe(false); // insérée en position 2 : juste après le sujet
    expect(insertsIntoSubject(0, 'after', 2)).toBe(true);
    expect(insertsIntoSubject(2, 'before', 2)).toBe(false);
  });

  it('une page du sujet ne se supprime pas', () => {
    expect(isSubjectPage(0, 2)).toBe(true);
    expect(isSubjectPage(1, 2)).toBe(true);
    expect(isSubjectPage(2, 2)).toBe(false);
  });
});
