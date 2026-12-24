/**
 * `.at()` manque avant Chrome 92 et Safari 15.4, et pdf.js l'appelle dès le
 * chargement de son worker (« e.at is not a function »). Sa version legacy ne
 * le fournit pas.
 */
const at = function at(index) {
  const i = Math.trunc(index) || 0;
  const k = i < 0 ? this.length + i : i;
  return k < 0 || k >= this.length ? undefined : this[k];
};

[Array.prototype, String.prototype, Object.getPrototypeOf(Uint8Array.prototype)].forEach((proto) => {
  if (!proto.at) Object.defineProperty(proto, 'at', { value: at, writable: true, configurable: true });
});
