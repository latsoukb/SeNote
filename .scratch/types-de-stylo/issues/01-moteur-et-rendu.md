# Moteur d'encre à épaisseur variable

Status: in-review

Voir `spec.md`, sections 2 et 3.

- `lib/penStyle.js` : réglages, défaut selon l'élève (nouveau ou existant), mémorisation, `usePenStyle`.
- `lib/inkOutline.js` : signal (pression ou vitesse, lissé), contour avec `perfect-freehand`, cache par trait.
- Rendu dans `InkSvgLayer`, le trait en cours (`PageSheet`), `strokeRenderer` et `drawPage` (miniatures, export PDF).
- La gomme garde le signal et n'effile pas les coupures ; `moveStroke` garde le signal.

**Critères** : la Bille et les traits existants sont identiques à avant ; la Plume et le Pinceau varient sans à-coups, au doigt comme au stylet ; aucun ralentissement visible pendant l'écriture.
