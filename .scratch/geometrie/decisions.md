# Matériel de géométrie : décisions de la séance de questions

Décisions prises question par question avec l'utilisateur, à partir du 2026-12-14. Ticket d'origine : `.scratch/refonte-interface/issues/18-materiel-geometrie.md`.

**Constat dans le code** :
- **La règle** (`GeometryInstruments.jsx`, `lib/instrumentSnap.js`) sert de référence :
  - elle se déplace par son corps ;
  - elle pivote avec un bouton, et l'angle s'aimante à 0°, 90°, 180° et 270° à 5° près ;
  - le stylo s'accroche à ses deux bords ;
  - elle est enregistrée dans la page (`page.instruments`), et la gomme peut l'effacer.
- **L'équerre actuelle** est un triangle à 45° de 10 cm, dessiné comme deux bandes de règle en angle droit, et non comme un vrai triangle. Le stylo s'accroche aux deux côtés de l'angle droit seulement. L'hypoténuse est graduée, mais on ne peut pas tracer le long.
- **Le compas et le rapporteur** n'existent pas.

1. **Règles communes** (équerre, compas, rapporteur, et la règle par cohérence) :
   - **ajout** : depuis le menu de géométrie de la barre d'outils ;
   - **un doigt** : déplace l'instrument ;
   - **deux doigts** : le font pivoter de l'angle formé entre eux. L'angle s'aimante aux angles utiles de l'instrument quand on en approche, et il est affiché au degré pendant la rotation ;
   - **le stylet** trace toujours, et ne déplace jamais l'instrument ;
   - **enregistrement** : l'instrument est enregistré dans la page, comme la règle, à raison d'un seul de chaque sorte par page, avec un bouton « Retirer » ;
   - **le bouton de rotation actuel de la règle** reste, pour ne rien changer aux habitudes.
2. **Équerre** :
   - **Formes** : deux formes, 45° et 30°/60°, à choisir dans le menu de géométrie.
   - **Objet** : un vrai triangle transparent. Le stylo s'accroche aux trois côtés, hypoténuse comprise. Le trait s'arrête exactement au sommet de l'angle droit.
   - **Graduations** : en mm et en cm sur les deux côtés de l'angle droit, avec le 0 au sommet de l'angle droit. L'hypoténuse n'est pas graduée.
   - **Taille** : 10 cm pour les côtés de l'angle droit, pour commencer.
   - **Rotation à deux doigts** : l'angle s'aimante aux multiples de 15°.
   - **Glisser le long de la règle** : quand un bord de l'équerre arrive à quelques millimètres d'un bord de la règle, elle s'y colle et ne peut plus que glisser le long, jusqu'à ce qu'on la tire franchement pour la décoller. C'est la technique de classe pour tracer des parallèles et des perpendiculaires.
3. **Compas** :
   - **Apparence** : un compas dessiné, simple et lisible, avec deux branches fines, une charnière ronde et une mine à la couleur du stylo.
   - **Écartement** : on fait glisser la mine avec un doigt. Le rayon s'affiche en direct au millimètre (par exemple « 4,2 cm »). **Toucher le rayon affiché permet de taper la valeur exacte.**
   - **Pointe** : on la fait glisser avec un doigt. À environ 2 mm près, elle s'aimante aux extrémités des segments et aux intersections des traits.
   - **Tracé** : on fait tourner la mine au stylet (ou au doigt si « Stylet seul » est désactivé), et l'arc suit. Lever le stylet termine l'arc. Un cercle complet correspond à un tour entier.
   - **Trait** : l'arc est enregistré comme une forme parfaite (centre, rayon, angles de départ et d'arrivée), à la couleur et à l'épaisseur du stylo. Il s'efface comme un trait.
   - **Déplacement du compas entier**, sans changer l'écartement : un doigt sur la charnière.
4. **Rapporteur** :
   - **Forme et taille** : un demi-cercle de 10 cm de diamètre.
   - **Graduation** : double, de 0 à 180° dans les deux sens, avec un trait par degré et un nombre tous les 10°.
   - **Mesurer un angle** : le centre s'aimante au sommet de l'angle, à environ 2 mm près, comme la pointe du compas. Une aiguille mobile, déplacée au doigt, affiche l'angle lu au degré.
   - **Tracer un angle donné** : le stylo s'accroche le long de l'aiguille. Toucher l'angle affiché permet de taper la valeur exacte.
   - **Orientation** : l'instrument pivote à deux doigts (décision 1). La ligne du 0° s'aimante à un trait existant quand elle en approche, à quelques degrés près.
5. **Gomme, export, zoom** :
   - **Gomme** : elle ne touche plus jamais les instruments. Seul le bouton « Retirer » les enlève. Elle efface ce qui est tracé, arcs du compas compris.
   - **Export PDF et miniatures** : les instruments n'y apparaissent pas, seulement les traits faits avec eux. C'est déjà le cas aujourd'hui, puisque `drawPage` ne dessine pas les instruments.
   - **Zoom** : les instruments gardent leur taille réelle sur la page A4 (10 cm restent 10 cm) et grossissent avec elle quand on zoome.
