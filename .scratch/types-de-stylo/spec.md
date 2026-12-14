# Types de stylo : Plume, Bille, Pinceau

Les décisions viennent de `decisions.md` (questions Q1 à Q5 du 2026-12-14). Ticket d'origine : `.scratch/refonte-interface/issues/15-types-de-stylo.md`.

## 1. Ce que voit l'élève

- **Second tap sur l'outil Stylo** (déjà sélectionné) : un panneau s'ouvre, ancré sur le bouton, comme les réglages des favoris. Il contient :
  - **Type** : trois segments, Plume, Bille, Pinceau ;
  - **Aperçu** : une courbe d'exemple (une boucle d'écriture), redessinée à chaque réglage, dans la couleur et l'épaisseur du favori sélectionné, avec le vrai moteur de rendu ;
  - pour la Plume et le Pinceau, deux curseurs : **Finesse de la pointe** et **Sensibilité à la pression** ;
  - la ligne « Ton stylet ne transmet pas la pression : l'effet suit la vitesse du trait », tant qu'aucun stylet avec pression n'a été vu sur l'appareil.
- **Le choix est mémorisé** (`senote-pen-style`) et vaut pour toutes les couleurs et épaisseurs favorites du Stylo.
- **Par défaut** : Plume pour une nouvelle installation, Bille pour un élève qui écrit déjà : préférences d'outils (`senote-tool-colors` ou `senote-tool-thickness`) ou au moins un trait dans ses cahiers. La valeur est écrite dès la première lecture, pour ne plus changer ensuite.

## 2. Comportement des types

| | Épaisseur le long du trait | Bouts |
|---|---|---|
| **Bille** | constante (calcul actuel, inchangé) | ronds |
| **Plume** | varie avec la pression ou la vitesse, amplitude modérée | légèrement effilés |
| **Pinceau** | forte variation, le trait gonfle quand on appuie ou ralentit | nettement effilés, en pointe |

- **Signal** : la pression du stylet quand elle existe. Sinon, la vitesse : un trait lent est épais, un trait rapide est fin. Le signal est lissé pour éviter les à-coups.
- **Finesse de la pointe** : plus elle est haute, plus le trait est fin dans l'ensemble.
- **Sensibilité à la pression** : l'amplitude de la variation.
- **Lignes à la règle** : elles suivent le type. **Formes reconnues** : épaisseur constante.
- **Surligneur et gomme** : inchangés.

## 3. Données et rendu

- Un trait de Plume ou de Pinceau porte `pen: { type, finesse, sensitivity }`, son épaisseur de base dans `thickness`, et un signal par point `p` (0 à 1, deux décimales). Les coordonnées des nouveaux points sont arrondies au centième pour compenser la place prise.
- **Rendu** : contour rempli, calculé par `perfect-freehand` (MIT, 1.2.3) à partir des points, du signal et des réglages enregistrés dans le trait. Le même chemin sert à l'écran (SVG), sur canvas et dans les miniatures et l'export PDF (`Path2D`).
- **Pendant l'écriture**, la fin du trait n'est pas effilée ; elle l'est au lever du stylet.
- **Gomme** : un fragment coupé n'est pas effilé du côté de la coupure (`cutStart`, `cutEnd`).
- Les traits sans `pen` (tous les traits existants et la Bille) gardent le rendu actuel.

## 4. Hors du périmètre

- Pas de type pour le surligneur.
- Pas de curseur « Effilé ».
- Pas de conversion des traits existants.
