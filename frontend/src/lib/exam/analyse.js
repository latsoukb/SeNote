/** Lecture d'un sujet (texte de chaque page du PDF) et de la note rendue par SeNia. */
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

/** Dernière ligne « NOTE : 14,5/20 » de la correction, ou null. */
export const parseScore = (text, outOf = 20) => {
  const all = [...String(text || '').matchAll(/\bNOTE\s*(?:FINALE)?\s*\**\s*:\s*\**\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*\/\s*(\d{1,3})/gi)];
  const last = all[all.length - 1];
  if (!last) return null;
  const score = Number(last[1].replace(',', '.'));
  return Number(last[2]) === outOf && score <= outOf ? score : null;
};
