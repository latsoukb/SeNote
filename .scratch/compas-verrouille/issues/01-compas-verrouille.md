# Compas : verrouiller, tracer le cercle en plusieurs arcs

Status: done (à essayer au doigt et au stylet sur la tablette)

Voir `../decisions.md`.

**Critères** :
- bouton Verrouiller près du rayon ; verrouillé, centre et rayon ne bougent plus (pointe, mine, charnière inertes) ;
- chaque geste (doigt ou stylet, n'importe où sur la page) ajoute un arc sur le même cercle, avec aperçu en direct ;
- progression affichée (degrés couverts, cercle complet), cercle guide en pointillés ;
- Terminer : déverrouille ; cercle couvert → un seul cercle parfait ;
- pincement toujours possible ; annuler retire un arc et la progression suit.

**Fait** (`GeometryInstruments` › `Compass`, `lib/compassLock.js`, `PageSheet.mergeLockedArcs`) :
- bouton Verrouiller sous le rayon (un cran plus loin, la pointe reste saisissable) ; l'état `inst.locked` (identifiant) est gardé avec la page ;
- verrouillé : pointe, mine et charnière inertes ; un écouteur sur la fenêtre prend tout geste posé sur la page (doigt, stylet, souris) et trace sur le cercle ; un second doigt abandonne l'arc et laisse pincer ; la paume est ignorée pendant le stylet ;
- chaque arc est un trait (annulable) marqué `shape.lockId` ; la progression se calcule sur les traits présents (annuler la fait reculer) ;
- barre fixe sous le cercle (au-dessus faute de place) : rayon, degrés couverts ou « Cercle complet », Terminer ; cercle guide en pointillés ;
- Terminer : déverrouille ; cercle couvert (à 2° près) et arcs de même couleur et épaisseur → un seul cercle parfait (annulable).

**Vérifié** (Chrome sans tête) : demi-cercle au doigt (doigt loin du cercle : seul l'angle compte), pincement → 207 % sans rien tracer, autre moitié au stylet → « Cercle complet », Terminer → un seul trait de 360° ; centre et rayon inchangés ; trois quarts en trois gestes → 270°, annuler → 180°, rétablir → 270° ; même parcours sur le web ; geste à deux doigts de la v1.55 (pointe tenue + second doigt) intact.
