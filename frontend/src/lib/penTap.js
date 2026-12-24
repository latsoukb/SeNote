/**
 * Un appui au stylet vaut un appui au doigt.
 *
 * Android déclare l'« appui long » bien plus tôt au stylet (~0,3 s) qu'au doigt
 * (~0,45 s) et avale alors le clic : un bouton pressé posément ne répond pas.
 * Ici, quand le stylet se relève sur l'élément où il s'est posé, sans avoir
 * glissé, et que le navigateur n'envoie aucun clic, on l'envoie à sa place.
 * Installé une seule fois pour toute l'application : aucun bouton à adapter.
 */
const SLOP_PX = 16;
/** Au-delà, ce n'est plus un appui mais un stylet laissé posé. */
const MAX_HOLD_MS = 2000;
/** Délai laissé au navigateur pour envoyer son propre clic. */
const NATIVE_CLICK_WAIT_MS = 350;
const LATE_CLICK_MS = 700;

const ACTIVATABLE =
  'button, a[href], label, summary, input, [role="button"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"]';
/** Champs de saisie : l'appui long y garde son menu (coller, sélectionner). */
const TEXT_FIELD =
  'textarea, select, [contenteditable="true"], input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])';
/** Surfaces d'écriture : un stylet qui s'y attarde dessine, il ne clique pas. */
const DRAWING = '[data-page-viewport], [data-instrument]';

export const installPenTap = (win = window) => {
  const doc = win.document;
  let press = null; // stylet posé
  let pending = null; // relevé, en attente du clic du navigateur
  let sent = null; // clic envoyé par nous : un clic tardif du navigateur ferait doublon

  const flush = () => {
    if (!pending) return;
    const { el, x, y, timer } = pending;
    pending = null;
    win.clearTimeout(timer);
    if (!el.isConnected) return;
    sent = { el, at: Date.now() };
    el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, detail: 1 }));
  };

  const down = (e) => {
    flush();
    sent = null;
    press = null;
    if (e.pointerType !== 'pen' || e.button > 0) return;
    const el = e.target;
    if (!el?.closest || el.closest(TEXT_FIELD)) return;
    if (el.closest(DRAWING) && !el.closest(ACTIVATABLE)) return;
    press = { id: e.pointerId, el, x: e.clientX, y: e.clientY, at: Date.now() };
  };

  const move = (e) => {
    if (press?.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP_PX) press = null;
  };

  const cancel = (e) => {
    if (press?.id === e.pointerId) press = null;
  };

  // Sur un appui posé au stylet, Android lance aussi le « glisser l'image » ou sélectionne
  // le mot sous la pointe, et annule alors l'appui.
  const drag = (e) => {
    if (press) e.preventDefault();
  };
  const select = (e) => {
    if (press?.el.closest(ACTIVATABLE)) e.preventDefault();
  };

  const up = (e) => {
    const p = press;
    if (!p || p.id !== e.pointerId) return;
    press = null;
    if (Date.now() - p.at > MAX_HOLD_MS || Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP_PX) return;
    // Relevé ailleurs (menu ou fenêtre ouverts entre-temps) : pas de clic.
    const under = doc.elementFromPoint?.(e.clientX, e.clientY);
    const owner = p.el.closest(ACTIVATABLE) || p.el;
    if (under && !owner.contains(under)) return;
    pending = { el: p.el, x: e.clientX, y: e.clientY, timer: win.setTimeout(flush, NATIVE_CLICK_WAIT_MS) };
  };

  const click = (e) => {
    if (!e.isTrusted) return;
    if (pending) {
      win.clearTimeout(pending.timer);
      pending = null;
    } else if (sent && Date.now() - sent.at < LATE_CLICK_MS && sent.el.contains(e.target)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      sent = null;
    }
  };

  const listeners = [
    ['pointerdown', down],
    ['pointermove', move],
    ['pointerup', up],
    ['pointercancel', cancel],
    ['dragstart', drag],
    ['selectstart', select],
    ['click', click],
  ];
  listeners.forEach(([type, fn]) => win.addEventListener(type, fn, true));
  return () => {
    win.clearTimeout(pending?.timer);
    listeners.forEach(([type, fn]) => win.removeEventListener(type, fn, true));
  };
};
