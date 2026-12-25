/**
 * Un panneau qui se ferme en glissant ne doit pas prendre l'appui posé sur un de
 * ses boutons : la pointe du stylet tremble de quelques pixels, le panneau partait
 * avec elle et la croix ne répondait pas.
 */
const CONTROL = 'button, a[href], input, textarea, select, label, [role="button"], [contenteditable="true"]';

export const startPanelDrag = (controls) => (e) => {
  if (!e.target.closest?.(CONTROL)) controls.start(e);
};
