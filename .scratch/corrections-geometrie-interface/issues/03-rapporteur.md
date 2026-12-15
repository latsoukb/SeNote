# Rapporteur : le stylet s'accroche au bord courbe, croix Retirer

Status: done

**Avant** : le stylet ne s'accrochait qu'à l'aiguille. La croix ne réagissait pas (même cause que le compas : pas de `pointer-events-auto` sous un calque en `pointer-events: none`).

**Maintenant** :
- un trait commencé près du bord courbe (même seuil que la règle) s'y accroche (`projectOnProtractorCurve`). Ensuite il est verrouillé : seul l'angle du stylet compte, même s'il dévie, et le trait est un arc parfait, au rayon exact du rapporteur (`protractorArcShape`), d'épaisseur régulière comme les arcs du compas ;
- le bord courbe ne s'accroche qu'au début d'un trait : un trait le long de l'aiguille qui croise l'arc reste droit ;
- l'aiguille et la ligne du 0° ne changent pas.

**Vérifié** (Chrome sans tête, stylet simulé) : arc de 20° à 149°, stylet qui dévie de ±15 % → r = 5 cm exactement ; trait le long de l'aiguille à 60° → droit, à 60° ; croix → rapporteur retiré.
