/**
 * L'application ne doit jamais se décaler sous le doigt : sans ceci, glisser vers le bas tire toute
 * la page (rebond élastique) et laisse un grand vide en haut. Un glissement n'est laissé au
 * navigateur que si une zone sous le doigt a réellement de quoi défiler dans ce sens.
 */
const scrolls = (v) => v === 'auto' || v === 'scroll';

export const canScroll = (target, dx, dy) => {
  const vertical = Math.abs(dy) >= Math.abs(dx);
  const d = vertical ? dy : dx;
  for (let el = target; el && el.nodeType === 1; el = el.parentElement) {
    const max = vertical ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
    if (max <= 1) continue;
    const style = window.getComputedStyle(el);
    if (!scrolls(vertical ? style.overflowY : style.overflowX)) continue;
    const pos = vertical ? el.scrollTop : el.scrollLeft;
    // Doigt vers le bas (d > 0) : on remonte dans le contenu.
    if (d > 0 ? pos > 0 : pos < max - 1) return true;
  }
  return false;
};

// Curseurs et champs de saisie gèrent eux-mêmes le glissement (réglage, sélection du texte).
const OWN_GESTURE = 'input, textarea, select, [contenteditable="true"]';

export default function installNoBounce(doc = document) {
  let x = 0;
  let y = 0;
  doc.addEventListener('touchstart', (e) => {
    x = e.touches[0].clientX;
    y = e.touches[0].clientY;
  }, { passive: true });
  doc.addEventListener('touchmove', (e) => {
    if (!e.cancelable || e.touches.length !== 1) return; // défilement déjà lancé, ou pincement
    const t = e.target.nodeType === 1 ? e.target : e.target.parentElement;
    if (t?.closest(OWN_GESTURE)) return;
    if (!canScroll(t, e.touches[0].clientX - x, e.touches[0].clientY - y)) e.preventDefault();
  }, { passive: false });
  // iPhone : le clavier fait glisser la page et ne la remet pas toujours en place.
  doc.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!doc.activeElement?.matches?.(OWN_GESTURE)) window.scrollTo(0, 0);
    }, 100);
  });
}
