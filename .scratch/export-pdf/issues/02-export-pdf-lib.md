# Export avec pdf-lib : traits, modèles, texte, originaux

Status: in-review

Voir `spec.md`, sections 1 et 4. Dépend du ticket 01 (pour les originaux).

**Critères** :
- un PDF exporté et zoomé à 800 % montre une écriture et des lignes nettes ;
- le texte des zones de texte est sélectionnable ;
- un PDF importé, annoté puis exporté garde la netteté et le texte de l'original ;
- un cahier de 40 pages s'exporte sur la tablette sans plantage ; on compare la taille du fichier à celle de l'export actuel ;
- la synchronisation Drive produit le même PDF.

**Fait (2026-12-15)** :
- **Moteur** : `pdf-lib` 1.17.1 et `@pdf-lib/fontkit` 1.1.1 (versions figées) ; jsPDF est retiré. Dessin d'une page : `src/lib/pdfPageWriter.js` ; ressources et fonds : `src/lib/exportNotebookPdf.js`.
- **Fond** : original conservé (`embedPage`, découpé à la CropBox ; une page tournée, chiffrée ou introuvable retombe sur l'image), sinon image du magasin intégrée telle quelle (JPEG, PNG ; autre format converti en PNG), sinon modèle vectoriel `public/templates/*.pdf` intégré une fois par export (Lignes et Points : petite page vectorielle générée une fois), page blanche : rien.
- **Traits** : chemins de `strokeToSvgPath` et `variableStrokePath` (les mêmes qu'à l'écran), bouts et jointures ronds, surligneur multiplicatif à 0,5.
- **Correctif pdf-lib** : la commande SVG `T` y est fausse (contrôle réfléchi deux fois, Plume et Pinceau en dents de scie) ; `expandSmoothQuadratics` la remplace par des `Q`.
- **Mémoire** : chaque page terminée est « figée » (`freezePage`) : ses opérateurs deviennent un flux compressé, nombres arrondis au millième, et sont libérés. Repose sur des champs internes de pdf-lib 1.17.1.
- **Texte** : Inter 400 embarquée réduite (`subset: true`), retours à la ligne comme `pre-wrap`, interligne 1,375 (`leading-snug`), même largeur que `TextBox.jsx`.
- **Police** : Inter 400 et 600 dans `public/fonts/` (sous-ensemble latin, latin étendu, grec, symboles et maths : environ 270 Ko ; licence `Inter-OFL.txt`) ; Google Fonts retiré de `index.html`. La police « Sans » des zones de texte passe à Inter, pour que l'écran et le PDF coupent les lignes au même endroit.
- **Vérifié hors navigateur** (Node, rendu PDFKit) : écriture, formes, arcs et modèles nets à 800 % ; texte sélectionnable (accents, œ, ², ≠, π) ; texte de l'original conservé ; aucune image raster sauf les fonds image ; une image partagée par trois pages intégrée une seule fois, sans recompression.
- **Taille** : cahier de test de 40 pages très chargées (150 traits par page) : 5,2 Mo, contre environ 10 Mo estimés pour l'ancien export JPEG. Mémoire après export : environ 15 Mo.

**Reste à vérifier sur la tablette** : export d'un cahier de 40 pages sans plantage, téléchargement du fichier, position du texte face à l'écran, synchronisation Drive (elle appelle le même `notebookToPdfBlob`).

**Point ouvert** : les polices Serif, Mono et Écriture des zones de texte sortent en Inter dans le PDF (la spec ne prévoit qu'Inter) ; leurs retours à la ligne peuvent alors différer de l'écran.
