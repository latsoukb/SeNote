# Papiers dessinés par SeNote, icône de dossier dans un champ neuf

Date : 2026-12-27. Décidé avec Lat.

- Un papier = un type, puis une couleur (`grid`, `grid-yellow`, `grid-black`). Le blanc garde l'ancien identifiant : aucun cahier n'est réécrit.
- Une seule description vectorielle (`lib/paper.js`) sert à l'écran, aux aperçus, au canvas et au PDF. Le quadrillé garde ses carreaux
  de 5 mm aux mêmes places : l'écriture existante reste alignée.
- Sur papier noir, une encre trop sombre est éclaircie à l'affichage et à l'export seulement. Le trait enregistré ne change pas.
- L'icône d'un dossier est dans `symbol`, pas dans l'ancien `icon` : une version plus ancienne remet `icon` à « folder » et
  l'enverrait à tous les appareils, mais elle garde les champs qu'elle ne connaît pas.
- Aucun fichier d'une autre application n'est dans le dépôt : les références de Lat ont servi à comparer, pas à copier.
