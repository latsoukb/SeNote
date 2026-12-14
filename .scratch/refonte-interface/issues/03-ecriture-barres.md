# Lot 3 : Écran d'écriture, les barres

Status: ready-for-agent
Blocked by: 01
Spec : `../spec.md`, section 3

## À faire
- **Barres selon l'orientation** :
  - en paysage, une seule barre translucide d'environ 56 px ;
  - en portrait, deux rangées ;
  - la page défile sous les barres.
- **Onglets** : la rangée n'apparaît qu'à partir de deux cahiers ouverts, et elle prend la même matière que les barres.
- **Zone de navigation** : retour à la bibliothèque, panneau des pages, titre modifiable sur place.
- **Zone d'actions** :
  - Annuler et Rétablir ;
  - « + » : un tap ajoute la page directement, un appui long ouvre le choix complet ;
  - Partager, qui contient Exporter en PDF ;
  - « ⋯ », qui contient Style du cahier, Aller à la page… et Réglages.
- **Pastilles** :
  - la pastille « 3 / 12 » apparaît pendant le défilement et disparaît au bout d'une seconde ;
  - la pastille de zoom s'affiche pendant le pincement, et un tap dessus réinitialise le zoom.
- **On retire** : le logo, l'indication du sens de défilement, le bouton de thème, le compteur et les boutons de zoom dans la barre.
- **Raccourcis clavier** : Ctrl + et Ctrl − pour zoomer sur ordinateur.
- Les outils restent ceux d'aujourd'hui. On les place dans la nouvelle barre sans les modifier, car leur refonte fait l'objet du lot 4.

## Critères de validation
- Des captures en 1280×800 et 800×1280, en clair et en sombre, avec un seul cahier ouvert puis avec deux cahiers ouverts.
- En paysage, la page récupère au moins 90 px de hauteur par rapport à aujourd'hui.
