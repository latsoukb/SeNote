# Export PDF vectoriel : décisions de la séance de questions

Décisions prises question par question avec l'utilisateur, à partir du 2026-12-15. Ticket d'origine : `.scratch/refonte-interface/issues/13-export-pdf-vectoriel.md`. Ce ticket a été écrit avant l'ADR 0002 (images de pages dans IndexedDB), qui fournit déjà un stockage séparé.

**Constat dans le code** :
- **Export** : chaque page devient une image JPEG de 595 × 842 px (environ 72 dpi), insérée avec jsPDF.
- **PDF importés** (Bibliothèque, Communications, fichiers) : seules les images de pages sont gardées (900 × 1273 px, environ 109 dpi) ; l'original est jeté.
- **Documents de la Bibliothèque** : leur original reste en ligne, dans `SeNote-bibliotheque`.

1. **Originaux** : on garde le PDF d'origine sur la tablette, dans le même magasin séparé que les images de pages, pour chaque import (Bibliothèque, Communications, fichiers PDF).
   - À l'export, la page d'origine est placée sous l'écriture : elle reste nette, et son texte reste sélectionnable.
   - Si la place manque, l'import se fait quand même, sans l'original. Ce document s'exportera avec ses images, et l'élève en est prévenu.
   - Les PDF déjà importés n'ont plus leur original : ils s'exportent avec leurs images actuelles.
2. **Sauvegarde Google Drive** : les originaux sont envoyés comme fichiers séparés dans le dossier SeNote de Drive, une seule fois chacun, sous leur identifiant. Le fichier des cahiers ne garde que la référence, pour que la synchronisation régulière reste légère. Sur une nouvelle tablette, les originaux sont téléchargés à la restauration.
3. **Police** : Inter est intégrée à l'application (graisses normale et demi-grasse, environ 300 Ko) et embarquée dans le PDF, réduite aux caractères utilisés. Le PDF correspond exactement à l'écran (mêmes largeurs, mêmes retours à la ligne), avec tous les caractères utiles (accents, œ, ², ≠, π). L'application ne dépend plus de Google Fonts : le texte s'affiche aussi pareil hors ligne.

**Réglés sans question (technique)** :
- passage de jsPDF à `pdf-lib` (chemins, polices, import des pages d'un PDF existant) ;
- traits : courbes lissées, contours remplis pour la Plume et le Pinceau, formes et arcs exacts ;
- surligneur : mode multiplicatif ;
- modèles de page en lignes vectorielles ;
- images (fonds de pages, envois du professeur) intégrées telles quelles, sans recompression ;
- une page à la fois, pour que la mémoire reste bornée sur la tablette ;
- synchronisation Drive : elle produit exactement le même PDF que l'export.
