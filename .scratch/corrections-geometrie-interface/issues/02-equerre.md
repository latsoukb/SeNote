# Équerre : angle droit en un seul geste

Status: done

**Avant** : quand le stylet passait d'un côté de l'équerre à l'autre, le trait repartait de zéro sur le nouveau côté (`PageSheet.moveDraw`) : le premier segment disparaissait.

**Maintenant** : passer d'un côté au côté voisin (a↔b à l'angle droit, et aussi aux deux autres sommets) fait tourner le trait au sommet commun (`setSquareCorner`), sans lever le stylet, dans les deux sens. Les sommets sont doublés dans les points (`guidedPolyline`) : le lissage du tracé garde un coin net (écran, miniatures, export PDF). Un trait qui a tourné un coin prend une épaisseur régulière, comme les arcs du compas (le lissage du stylo à épaisseur variable arrondirait le coin). Les traits droits le long d'un seul bord ne changent pas.

**Vérifié** (Chrome sans tête, stylet simulé avec ±1 px de tremblement) : a → coin → b et b → coin → a : 3 sommets, coin exactement au sommet de l'angle droit, 90°.
