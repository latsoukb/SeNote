import { completePartialMarkdown, mayContainMath, normalizeMath } from './markdown';

const FENCE = '```';

describe('markdown de SeNia', () => {
  test('texte complet : inchangé', () => {
    const t = '## Titre\n\nUn **mot** et une liste :\n\n- a\n- b\n';
    expect(completePartialMarkdown(t)).toBe(t);
  });
  test('bloc de code ouvert : refermé', () => {
    expect(completePartialMarkdown(`Voici :\n${FENCE}js\nlet a = 1;`)).toBe(`Voici :\n${FENCE}js\nlet a = 1;\n${FENCE}`);
    expect(completePartialMarkdown(`${FENCE}\nx\n${FENCE}`)).toBe(`${FENCE}\nx\n${FENCE}`);
  });
  test('formule en bloc ouverte : refermée', () => {
    expect(completePartialMarkdown('On a\n$$x^2 + y')).toBe('On a\n$$x^2 + y\n$$');
    expect(completePartialMarkdown('$$x$$ puis $$y$$')).toBe('$$x$$ puis $$y$$');
  });
  test('gras ouvert : refermé', () => {
    expect(completePartialMarkdown('Un **mot im')).toBe('Un **mot im**');
    expect(completePartialMarkdown('Un **mot** fini')).toBe('Un **mot** fini');
  });
  test('ligne de tableau coupée : retenue', () => {
    expect(completePartialMarkdown('| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | ')).toBe('| a | b |\n|---|---|\n| 1 | 2 |\n');
    expect(completePartialMarkdown('| a | b |\n|---|---|\n| 1 | 2 |')).toBe('| a | b |\n|---|---|\n| 1 | 2 |');
  });
  test('vide', () => expect(completePartialMarkdown()).toBe(''));
  test('détection des formules', () => {
    expect(mayContainMath('prix : 5 $')).toBe(true);
    expect(mayContainMath('rien')).toBe(false);
  });
  test('notations \\( \\) et \\[ \\] converties, code intact', () => {
    expect(normalizeMath('si \\(x=2\\) alors')).toBe('si $x=2$ alors');
    expect(normalizeMath('\\[a^2\\]')).toContain('$$\na^2\n$$');
    expect(normalizeMath('Donc $$x=1$$ ici')).toContain('\n$$\nx=1\n$$\n');
    expect(normalizeMath('$$\nx\n$$')).toBe('$$\nx\n$$');
    expect(normalizeMath('`\\(x\\)` et \\(y\\)')).toBe('`\\(x\\)` et $y$');
    expect(normalizeMath(`${FENCE}\n\\(x\\)\n${FENCE}`)).toBe(`${FENCE}\n\\(x\\)\n${FENCE}`);
  });
});
