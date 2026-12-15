# Export PDF vectoriel et net

Décisions : `decisions.md` (Q1 à Q3, 2026-12-15). Ticket d'origine : `.scratch/refonte-interface/issues/13-export-pdf-vectoriel.md`. S'appuie sur l'ADR 0002 (images de pages dans IndexedDB).

## 1. Le PDF produit (ticket 02)

- **Moteur** : `pdf-lib` (1.17.1) et `@pdf-lib/fontkit` (1.1.1) remplacent jsPDF. Une page de cahier donne une page A4 (595 × 842 pt), avec une échelle de 595 / 900 du repère de page vers les points PDF.
- **Fond de page**, dans cet ordre de priorité :
  - **page d'un PDF importé dont l'original est conservé** : la page d'origine est importée (`embedPdf`). Elle reste vectorielle, et son texte reste sélectionnable ;
  - **page d'un PDF importé sans original** (imports d'avant) : l'image JPEG du magasin, intégrée telle quelle, sans recompression ;
  - **modèle** (Seyès, quadrillé, quadrillé avec marge, millimétré, musique) : le PDF source vectoriel de `public/templates/*.pdf`, importé une fois par export et réutilisé pour chaque page ;
  - **page blanche** : rien.
- **Traits**, dans l'ordre d'affichage (surligneur d'abord, encre ensuite) :
  - stylo Bille et traits existants : chemin lissé (mêmes courbes quadratiques qu'à l'écran), bouts ronds, épaisseur du trait ;
  - Plume et Pinceau : le contour rempli de `variableStrokePath` (le même qu'à l'écran) ;
  - formes et arcs du compas : chemins exacts ;
  - surligneur : mode multiplicatif, opacité 0,5.
- **Zones de texte** : du vrai texte PDF en Inter (normale, et demi-grasse si besoin), avec la même taille, la même couleur et les mêmes retours à la ligne qu'à l'écran. Le texte est sélectionnable.
- **Instruments** : jamais exportés.
- **Mémoire** : une page à la fois. On ne crée aucun canvas, et seules les ressources partagées (polices, modèles, PDF d'origine en cache pendant l'export) restent en mémoire.
- **Même PDF partout** : `notebookToPdfBlob` est utilisé par l'export comme par la synchronisation Drive.

## 2. Conserver l'original à l'import (ticket 01)

- **Magasin** : l'original va dans le même magasin IndexedDB que les images de pages (ADR 0002), dans une table `sources` (clé : identifiant ; valeur : Blob PDF).
- **Référence** : chaque page importée garde `pdfSource: { id, page }` (numéro de page dans l'original, à partir de 1).
- **Imports concernés** : la Bibliothèque, les Communications (PDF reçus) et l'import d'un fichier PDF.
- **Images** reçues en Communication : l'image d'origine est déjà gardée telle quelle comme fond. Elle est intégrée à l'export sans recompression.
- **Place insuffisante** : l'import se fait sans l'original. Un message prévient l'élève : « Ce document sera exporté en image (moins net) : la tablette manque de place. »
- **Ménage** : un original n'est supprimé que si plus aucune page ne le référence, corbeille et copie de secours comprises (même règle que les images).

## 3. Google Drive (ticket 03)

- **Envoi** : chaque original part une seule fois, comme fichier séparé `sources/<id>.pdf` dans le dossier SeNote. L'identifiant du fichier Drive est mémorisé.
- **Fichier des cahiers** : il ne garde que les références.
- **Restauration** : sur une nouvelle tablette, les originaux manquants sont téléchargés après les cahiers. Un original introuvable se replie sur les images.

## 4. Police (ticket 02)

- **Fichiers** : Inter 400 et 600 sont livrés avec l'application (`public/fonts/`, licence OFL). L'application les charge en local à la place de Google Fonts.
- **Dans le PDF** : la police est embarquée et réduite aux caractères utilisés (`subset: true`).
