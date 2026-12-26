/** Marque une rangée `.scroll-row` pendant qu'elle défile : sa barre n'est visible que là. */
export const HINT_MS = 800;

export const watchScrollRows = (root = document) => {
  const timers = new WeakMap();
  const onScroll = (e) => {
    const el = e.target;
    if (!el?.classList?.contains('scroll-row')) return;
    el.setAttribute('data-scrolling', '');
    clearTimeout(timers.get(el));
    timers.set(el, setTimeout(() => el.removeAttribute('data-scrolling'), HINT_MS));
  };
  // `scroll` ne remonte pas : on l'écoute à la capture.
  root.addEventListener('scroll', onScroll, { capture: true, passive: true });
  return () => root.removeEventListener('scroll', onScroll, { capture: true });
};
