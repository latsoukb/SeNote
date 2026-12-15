# Matériel de géométrie : équerre, compas, rapporteur

Décisions : `decisions.md` (Q1 à Q5, du 2026-12-14 au 2026-12-15). Ticket d'origine : `.scratch/refonte-interface/issues/18-materiel-geometrie.md`. La règle actuelle sert de référence pour le comportement.

## 1. Règles communes à tous les instruments

- **Menu de géométrie** (icône règle de la barre d'outils) :
  - Règle 30 cm, Règle 10 cm ;
  - Équerre 45°, Équerre 30°/60° ;
  - Compas ;
  - Rapporteur.

  Un seul instrument de chaque sorte par page. Les deux équerres comptent comme une seule sorte : en choisir une remplace l'autre.
- **Un doigt** : déplace l'instrument, en suivant le doigt à l'échelle de la page et du zoom.
- **Deux doigts** sur l'instrument : rotation de l'angle formé par les deux doigts, autour de leur milieu.
  - L'angle s'aimante quand on approche d'un angle utile : 0°, 90°, 180° et 270° pour la règle ; multiples de 15° pour l'équerre et le rapporteur.
  - Une pastille affiche l'angle au degré pendant la rotation.
- **Stylet** : il trace toujours et ne déplace jamais un instrument. Si « Stylet seul » est désactivé, le doigt qui commence sur le corps d'un instrument le déplace, et ailleurs il écrit.
- **« Retirer »** : un petit bouton sur chaque instrument. Le bouton de rotation de la règle reste.
- **Gomme** : elle n'efface plus les instruments.
- **Export PDF et miniatures** : sans instruments.
- **Zoom** : taille réelle sur la page A4.
- **Points d'accroche** (compas, rapporteur) : les extrémités des segments, les sommets des formes, les centres des arcs et les intersections de traits droits (segments, côtés des formes, traits faits à la règle). Rayon d'accroche : environ 2 mm sur la page.

## 2. Équerre

- **Formes** : un triangle transparent, soit 45° (deux côtés de l'angle droit de 10 cm), soit 30°/60° (10 cm et 10/√3 ≈ 5,77 cm).
- **Tracé** : le stylo s'accroche aux trois côtés. Sur un côté de l'angle droit, le trait s'arrête exactement au sommet de l'angle droit.
- **Graduations** : en mm et en cm sur les deux côtés de l'angle droit, avec le 0 au sommet de l'angle droit. L'hypoténuse n'est pas graduée.
- **Rotation** : l'angle s'aimante aux multiples de 15°.
- **Contre la règle** : si un côté de l'équerre arrive à moins de 3 mm d'un bord de la règle, avec un angle de moins de 5° entre les deux, l'équerre se colle contre ce bord (même angle, sans espace). Elle ne glisse ensuite que le long du bord. Pour la décoller, on la tire de plus de 8 mm perpendiculairement au bord.

## 3. Compas

- **Dessin** : la pointe, deux branches fines, une charnière ronde et la mine à la couleur du stylo.
- **Écartement** : on fait glisser la mine au doigt. Le rayon s'affiche en direct (« 4,2 cm »). Toucher cette pastille ouvre un champ numérique pour taper la valeur exacte, en cm au dixième de mm près.
- **Pointe** : on la fait glisser au doigt. Elle s'aimante aux points d'accroche, et un petit anneau signale l'accroche.
- **Charnière** : un doigt dessus déplace tout le compas sans changer l'écartement.
- **Tracé** : le stylet posé sur la mine la fait tourner autour de la pointe, et l'arc se dessine en direct. Lever le stylet termine l'arc. Un tour complet donne un cercle.
- **Enregistrement** : une forme `arc` avec centre, rayon, angle de départ, angle de fin et sens, à la couleur et à l'épaisseur du stylo. Le rendu est le même à l'écran, dans les miniatures et à l'export. La gomme efface l'arc entier, comme les autres formes.

## 4. Rapporteur

- **Forme** : un demi-cercle transparent de 10 cm de diamètre.
- **Graduation** : double (0 à 180° dans les deux sens), un trait par degré, un trait plus long tous les 5°, un nombre tous les 10°.
- **Centre** : il s'aimante aux points d'accroche.
- **Ligne du 0°** : en rotation, elle s'aimante à un trait droit passant près du centre, à 3° près.
- **Aiguille** : déplacée au doigt, elle pivote autour du centre. L'angle s'affiche au degré. Toucher cette pastille permet de taper l'angle exact.
- **Tracé** : le stylo s'accroche le long de l'aiguille, ce qui permet de tracer le second côté d'un angle donné.

## 5. Données

- **Instruments** : ils restent dans `page.instruments`.
  - `{ type: 'setSquare', variant: '45' | '30-60', … }` (les équerres existantes, sans `variant`, sont lues comme `'45'`) ;
  - `{ type: 'compass', x, y, radius, rotation }`, où (x, y) est la pointe et l'angle va de la pointe à la mine ;
  - `{ type: 'protractor', x, y, rotation, needle }`, où (x, y) est le centre.
- **Arc** : `shape: { type: 'arc', cx, cy, r, start, end, ccw }`, ajouté à `shapeGeometry`, `strokeSvg`, `drawPage`, au gommage et au déplacement.
