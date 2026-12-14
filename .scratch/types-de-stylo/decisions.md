# Types de stylo : décisions de la séance de questions

Ces décisions ont été prises question par question avec l'utilisateur, le 2026-12-14. Ticket d'origine : `.scratch/refonte-interface/issues/15-types-de-stylo.md`.

**Constat dans le code** : aujourd'hui, un trait a une seule épaisseur, fixée par la pression au premier point (`pressureWidth`, dans `lib/inkEngine.js`). Les points n'enregistrent que x et y. Les traits sont dessinés à trois endroits : `InkSvgLayer` (le trait en cours), `strokeRenderer` (canvas) et `drawPage` (miniatures et export). La Plume et le Pinceau demandent d'enregistrer la pression et l'heure de chaque point, puis de dessiner des traits d'épaisseur variable. Les traits déjà écrits gardent leur aspect.

1. **Où choisir le type** : un second tap sur l'outil Stylo ouvre un panneau ancré sur le bouton. Il contient :
   - les trois types en segments : Plume, Bille, Pinceau ;
   - un aperçu du trait en direct, dans la couleur et l'épaisseur du favori sélectionné ;
   - pour la Plume et le Pinceau, les curseurs « Finesse de la pointe » et « Sensibilité à la pression » ;
   - la ligne « Ton stylet ne transmet pas la pression : l'effet suit la vitesse du trait », quand c'est le cas.
2. **Portée** : un seul type pour tout l'outil Stylo, avec ses réglages, valable pour toutes les couleurs et épaisseurs favorites. Le choix est mémorisé.
3. **Type par défaut** : Plume pour une nouvelle installation, Bille pour un élève qui écrit déjà, reconnu à ses préférences d'outils enregistrées (`senote-tool-colors` ou `senote-tool-thickness`) ou à un trait déjà écrit dans ses cahiers (précision ajoutée pendant la construction : un élève qui n'a jamais touché à ses favoris n'a pas de préférences enregistrées). Aucun élève ne voit ses nouveaux traits changer d'aspect après la mise à jour.
4. **Portée du type** : les traits libres et les lignes tracées le long de la règle suivent le type de stylo. Les formes reconnues (cercle, rectangle, flèche…) gardent une épaisseur constante, quel que soit le type. La même règle vaudra pour l'équerre et le compas (point 6 de la file).
5. **Bouts des traits** : Plume légèrement effilée, Pinceau nettement effilé (en pointe), Bille ronde comme aujourd'hui. Pas de curseur « Effilé ».

**Réglés sans question (technique)** :
- une largeur par point, enregistrée de façon compacte, pour respecter le plafond de 2 Mo ;
- le même rendu à l'écran, dans les miniatures et à l'export PDF ;
- le surligneur et la gomme inchangés ;
- les traits déjà écrits (sans largeur par point) gardent leur rendu actuel.
