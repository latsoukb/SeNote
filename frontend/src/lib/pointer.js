/**
 * Capture du pointeur sans erreur (SENOTE-5). Entre l'appui et notre appel, le stylet ou le doigt peut
 * déjà être parti (levé, geste repris par le système) : le navigateur lève alors NotFoundError. Le geste
 * continue sans capture, rien d'autre ne change.
 */
export const capture = (el, pointerId) => {
  try {
    el?.setPointerCapture?.(pointerId);
  } catch {
    /* pointeur déjà levé */
  }
};

export const release = (el, pointerId) => {
  try {
    el?.releasePointerCapture?.(pointerId);
  } catch {
    /* capture déjà perdue */
  }
};

/**
 * Les bibliothèques (feuilles du bas, notifications) capturent aussi le pointeur : la même erreur y est
 * ignorée. Toute autre erreur passe.
 */
export const guardPointerCapture = (proto = typeof Element !== 'undefined' ? Element.prototype : null) => {
  ['setPointerCapture', 'releasePointerCapture'].forEach((name) => {
    const native = proto?.[name];
    if (!native || native.guarded) return;
    const safe = function safe(pointerId) {
      try {
        native.call(this, pointerId);
      } catch (e) {
        if (e?.name !== 'NotFoundError' && e?.name !== 'InvalidStateError') throw e;
      }
    };
    safe.guarded = true;
    proto[name] = safe;
  });
};
