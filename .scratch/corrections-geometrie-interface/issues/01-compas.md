# Compas : rayon verrouillé au tracé, croix Retirer

Status: done (le geste à deux doigts reste à essayer sur la vraie tablette)

**Avant** : tirer la mine au doigt changeait rayon et angle ensemble ; glisser la pointe changeait aussi le rayon. La croix ne réagissait pas : le calque des instruments est en `pointer-events: none` et le bouton du compas n'avait pas `pointer-events-auto`.

**Maintenant** (`Compass`, `startPart`) :
- un doigt sur la pointe : déplace le compas entier, rayon et angle gardés (aimantation de la pointe conservée) ;
- un doigt sur la mine, ou le rayon tapé : règle le rayon ;
- pointe tenue + second doigt n'importe où : tracé, centre fixe, rayon imposé, seul l'angle compte ; aperçu en direct ; lever le doigt enregistre l'arc parfait ; on peut enchaîner un autre arc sans lâcher la pointe. Le second doigt est intercepté au niveau de la fenêtre (ni page qui défile ou tourne, ni pincement) ;
- stylet sur la mine : même verrouillage.

**Vérifié** (Chrome sans tête, vue tablette) : glisser la pointe → rayon inchangé ; arc à deux doigts avec un doigt qui s'éloigne et se rapproche → arc de 120°, r = rayon réglé ; arc au stylet qui dévie de ±25 % → 90°, même rayon ; croix → compas retiré.
