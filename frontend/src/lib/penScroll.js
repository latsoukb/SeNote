/**
 * Le stylet fait défiler une liste de pages comme le doigt. Les navigateurs font défiler au doigt
 * (et certains au stylet) : on ne prend la main que si le stylet bouge sans que la page ait défilé.
 * Renvoie la fonction qui retire les écouteurs.
 */
export const dragToScroll = (el) => {
  if (!el) return undefined;
  let from = null;
  const down = (e) => {
    if (e.pointerType === 'pen') from = { id: e.pointerId, x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
  };
  const move = (e) => {
    if (!from || e.pointerId !== from.id) return;
    el.scrollLeft = from.left - (e.clientX - from.x);
    el.scrollTop = from.top - (e.clientY - from.y);
  };
  const end = () => {
    from = null;
  };
  const events = { pointerdown: down, pointermove: move, pointerup: end, pointercancel: end };
  Object.entries(events).forEach(([name, fn]) => el.addEventListener(name, fn));
  return () => Object.entries(events).forEach(([name, fn]) => el.removeEventListener(name, fn));
};
