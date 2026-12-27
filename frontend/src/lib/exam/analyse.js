/** Lecture d'un sujet (texte de chaque page du PDF) et note tirée de la correction de SeNia. */
const CORRIGE = /^\s*(?:exemple\s+)?(?:corrig[ée]|correction|[ée]l[ée]ments?\s+de\s+(?:correction|r[ée]ponses?)|bar[èe]me\s+et\s+corrig[ée])/i;

/**
 * `subjectPages` : pages à montrer pendant l'épreuve (le corrigé, à partir de sa première page, est écarté).
 * `durationMin`, `outOf` : lus dans le sujet quand il les annonce, sinon null / 20.
 */
export const analysePages = (texts) => {
  const corrige = texts.findIndex((t, i) => i > 0 && CORRIGE.test(t || ''));
  const subjectPages = corrige < 0 ? texts.length : corrige;
  const subject = texts.slice(0, subjectPages).join('\n');
  const d = /dur[ée]e\s*:?\s*(?:(\d{1,2})\s*(?:h(?:eures?)?)(?![a-zé])\s*(\d{1,2})?|(\d{1,3})\s*min)/i.exec(subject);
  const durationMin = d ? (d[3] ? Number(d[3]) : Number(d[1]) * 60 + Number(d[2] || 0)) : null;
  const n = /(?:bar[èe]me|not[ée])\s+sur\s+(\d{1,3})/i.exec(subject);
  return {
    subjectPages,
    subject: subject.trim(),
    correction: texts.slice(subjectPages).join('\n').trim(),
    durationMin: durationMin >= 5 && durationMin <= 360 ? durationMin : null,
    outOf: n && Number(n[1]) > 0 ? Number(n[1]) : 20,
  };
};

const num = (t) => Number(t.replace(',', '.'));
const near = (a, b) => Math.abs(a - b) < 0.01;

/**
 * La note : somme des lignes « Points : 3/5 », jamais une note annoncée par l'IA. Elle n'est donnée que si chaque
 * exercice a ses points et que leurs totaux font `outOf`. `source` : le texte du sujet, quand il a été lu sans image ;
 * un total qui n'y est pas écrit est inventé. Renvoie { score, reason }.
 */
export const gradeFrom = (text, outOf = 20, source = null) => {
  const none = (reason) => ({ score: null, reason });
  const lines = [...String(text || '').matchAll(/\bPoints\s*\**\s*:\s*\**\s*(\?|(\d{1,3}(?:[.,]\d{1,2})?)\s*\/\s*(\d{1,3}(?:[.,]\d{1,2})?|\?))/gi)];
  if (!lines.length) return none('SeNia n’a pas donné les points de chaque exercice.');
  if (lines.some((l) => !l[3] || l[3] === '?')) return none('Le barème n’est pas écrit partout sur le sujet, ou une réponse n’a pas été lue.');
  const points = lines.map((l) => [num(l[2]), num(l[3])]);
  const written = (n) => new RegExp(`(^|[^\\d.,])${String(n).replace('.', '[.,]')}(?!\\d|[.,]\\d)`).test(source);
  if (points.some(([got, of]) => got > of) || !near(points.reduce((n, p) => n + p[1], 0), outOf) || (source !== null && points.some((p) => !written(p[1])))) {
    return none('Les points donnés par SeNia ne correspondent pas au barème du sujet.');
  }
  return { score: Math.round(points.reduce((n, p) => n + p[0], 0) * 100) / 100, reason: null };
};

/** Une note finale écrite malgré la consigne pourrait contredire celle calculée : sa ligne est retirée. */
export const withoutScore = (text) =>
  String(text || '').replace(/^[^\n\w]*NOTE\s*(?:FINALE|GLOBALE|TOTALE)?\s*\**\s*:[^\n]*$/gim, '').trim();
