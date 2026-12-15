# Export PDF vectoriel et net

Status: in-progress (voir .scratch/export-pdf)
Priorité : haute
Type : correction hors refonte (signalée le 2026-12-14). C'est le document que l'élève envoie à son professeur.

## Problème

L'export PDF est pixelisé. Chaque page du PDF exporté n'est qu'une image de faible résolution, au lieu de contenir des traits vectoriels.

## Cause (constatée dans le code)

- **Écriture**. `lib/exportNotebookPdf.js` dessine chaque page dans un canvas de **595 × 842 px**, soit 72 dpi pour une page A4. Il le convertit en **JPEG** (qualité 0,92), puis l'insère comme image dans le PDF avec jsPDF (`pdf.addImage`). Les traits, le texte et le modèle de page sont donc pixelisés, avec en plus des artefacts JPEG autour de l'encre.
- **Pages issues d'un PDF importé**. `lib/pdfImport.js` les enregistre comme une image JPEG de **900 × 1273 px** (qualité 0,82, environ 109 dpi). Le PDF d'origine est jeté après l'import. Même avec un export vectoriel, ces fonds resteraient flous tant qu'on ne garde pas l'original.
- **Stockage**. Le workspace est plafonné à 2 Mo dans `localStorage` (`WORKSPACE_SIZE_LIMIT`, `checkPdfImportFits`). On ne peut donc pas y stocker des fonds en haute résolution ni les PDF d'origine.
- **Texte**. Il est dessiné dans le canvas avec la police `Inter`, qui n'est pas chargée. La police réellement utilisée n'est donc pas maîtrisée.

## Ce qu'il faut obtenir

1. **Traits vectoriels.** Chaque trait (stylo, surligneur, formes, traits tracés à la règle) devient un chemin PDF, avec des courbes lissées et une épaisseur qui reproduit la pression. Le surligneur garde sa transparence (mode multiplicatif ou opacité). Le résultat doit rester net à tous les zooms.
2. **Modèles de page vectoriels.** Seyès, quadrillé, millimétré, musique : ce sont des lignes, pas une image.
3. **Texte.** Les zones de texte deviennent du vrai texte PDF, sélectionnable, avec une police intégrée.
4. **PDF importés.** Les pages d'un PDF importé reprennent **la page d'origine**, vectorielle ou en pleine résolution, et l'écriture de l'élève est posée par-dessus.
5. **Images importées.** Toute image (fonds, envois du professeur) est intégrée à sa résolution d'origine, sans recompression destructive.
6. **Fonctionnement sur la tablette.** L'export doit marcher dans la WebView Android de l'APK. Les commentaires de l'ancien code signalent déjà ce point (« canvas plus petit = export fiable sur WebView Android »). Pas de canvas géant : la mémoire doit rester bornée pour un cahier de 80 pages.
7. **Synchronisation Drive.** `syncNotebookPdfsToDrive`, qui utilise `notebookToPdfBlob`, doit produire le même PDF que l'export.

## Piste technique (à confirmer)

- **Passer de jsPDF à `pdf-lib`.** `pdf-lib` sait dessiner des chemins (`drawSvgPath` ou les opérateurs bas niveau), intégrer des polices, et surtout **importer les pages d'un PDF existant** (`embedPdf` / `copyPages`), ce que jsPDF ne sait pas faire.
- **Conserver le PDF d'origine à l'import**, hors `localStorage`. On peut utiliser IndexedDB sur le web et `@capacitor/filesystem` sur la tablette (la dépendance est déjà présente), avec une référence depuis la page (`pdfSourceId` et le numéro de page). Le fond JPEG actuel resterait l'aperçu affiché à l'écran.
- **Les PDF déjà importés** n'ont plus leur original. Pour eux, on garde le fond JPEG actuel, et seule l'écriture devient vectorielle.

## Décisions à prendre avant de coder

- Où stocker les PDF d'origine (IndexedDB ou fichiers sur la tablette), et que faire quand l'espace manque.
- Faut-il aussi conserver les originaux dans la sauvegarde Google Drive, pour qu'ils survivent à un changement de tablette ?
- Quelle police intégrer pour le texte (une police libre, par exemple Inter ou Roboto, embarquée dans l'application).

## Critères de validation

- Un PDF exporté, zoomé à 800 % dans un lecteur PDF, montre une écriture et des lignes de page nettes, sans pixels ni artefacts JPEG.
- Le texte du PDF est sélectionnable.
- Un PDF importé, annoté, puis exporté garde la netteté de l'original. Pour un PDF de texte, le texte d'origine reste sélectionnable.
- Un cahier de 40 pages s'exporte sur la tablette sans plantage, et le fichier a une taille raisonnable (à mesurer, à comparer avec l'export actuel).
- Le PDF envoyé sur Drive est identique à l'export.
