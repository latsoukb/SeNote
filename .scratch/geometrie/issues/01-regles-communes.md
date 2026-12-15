# Règles communes : rotation à deux doigts, angle affiché, gomme, menu

Status: done

Voir `spec.md`, section 1.

- Rotation à deux doigts avec aimantation et pastille d'angle, pour la règle et l'équerre actuelles.
- La gomme ne touche plus les instruments.
- Menu : Équerre 45°, Équerre 30°/60°, Compas, Rapporteur.
- Points d'accroche (`lib/geometrySnapPoints.js`), utilisés par les tickets 03 et 04.

**Critères** : la règle se comporte comme avant au bouton ; à deux doigts, l'angle s'aimante et s'affiche ; une gomme passée sur un instrument ne l'efface pas.

**Fait (2026-12-15)** :
- **Gestes** :
  - le stylet posé sur un instrument est confié à la page, qui trace ;
  - un doigt (ou la souris) déplace l'instrument ;
  - deux doigts le font pivoter autour de leur milieu, avec aimantation (règle : 0/90/180/270° à 5° près ; équerre : multiples de 15° à 3° près) et pastille d'angle ;
  - le bouton de rotation reste, avec la même aimantation.
- **La page ignore les doigts posés sur un instrument** (ni pincement, ni déplacement) : sinon, une rotation à deux doigts bloquait le trait suivant au stylet.
- **Gomme** : elle n'efface plus les instruments.
- **`lib/geometrySnapPoints.js`** : il est testé dans Node sur 7 cas (intersections, extrémités, sommets, centre et bouts d'un arc, trop loin, surligneur ignoré).
- **Bug trouvé en production et corrigé** : ajouter l'équerre faisait planter l'application. Les graduations affichaient un objet de style au lieu du nombre.
- **Menu** : les entrées Équerre 45°/30°-60°, Compas et Rapporteur arrivent avec leurs tickets, pour que le menu ne propose jamais un instrument pas encore construit.
