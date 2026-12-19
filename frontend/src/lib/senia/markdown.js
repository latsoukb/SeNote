/**
 * Préparation d'une réponse SeNia pour le rendu markdown PENDANT qu'elle s'écrit.
 * Le texte arrive par morceaux : un bloc de code, une formule, un gras ou une ligne de tableau
 * peuvent être coupés en deux. On les complète (ou on retient la ligne) pour que l'affichage
 * ne passe pas du texte brut à la mise en forme en clignotant.
 */

const FENCE = '```';
const count = (text, re) => (text.match(re) || []).length;

export const completePartialMarkdown = (input = '') => {
  let text = input;

  // Ligne de tableau en cours d'écriture : on la retient jusqu'à ce qu'elle soit terminée.
  const lastBreak = text.lastIndexOf('\n');
  const tail = text.slice(lastBreak + 1);
  if (tail.trimStart().startsWith('|')) {
    const before = text.slice(0, Math.max(lastBreak, 0));
    const prev = before.slice(before.lastIndexOf('\n') + 1);
    const pipes = (s) => (s.match(/\|/g) || []).length;
    const prevIsRow = prev.trimStart().startsWith('|');
    if (!tail.trimEnd().endsWith('|') || (prevIsRow && pipes(tail) < pipes(prev))) {
      text = text.slice(0, lastBreak + 1);
    }
  }

  // Bloc de code ouvert.
  if (count(text, /^\s*```/gm) % 2 === 1) return `${text}${text.endsWith('\n') ? '' : '\n'}${FENCE}`;
  // Formule en bloc ouverte.
  if (count(text, /\$\$/g) % 2 === 1) return `${text}${text.endsWith('\n') ? '' : '\n'}$$`;

  // Gras ouvert dans le dernier paragraphe.
  const lastPara = text.slice(text.lastIndexOf('\n\n') + 2);
  if (count(lastPara, /\*\*/g) % 2 === 1) text += '**';
  return text;
};

/** Vrai si le texte contient peut-être une formule (charge alors KaTeX). */
export const mayContainMath = (text = '') => text.includes('$') || text.includes('\\(') || text.includes('\\[');

/**
 * Les modèles écrivent souvent \( … \) et \[ … \] au lieu de $ … $ : on convertit, hors code.
 */
// Une formule « en bloc » doit avoir ses $$ sur des lignes à part pour être centrée.
const display = (m) => `\n\n$$\n${m.trim()}\n$$\n\n`;

export const normalizeMath = (text = '') => {
  const parts = text.split(/(```[\s\S]*?```|`[^`\n]*`)/g);
  return parts
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part
            .replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => display(m))
            .replace(/\$\$([^\n$]+?)\$\$/g, (_, m) => display(m))
            .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => `$${m.trim()}$`)
    )
    .join('');
};
