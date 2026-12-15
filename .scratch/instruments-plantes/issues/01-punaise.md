# Instruments plantés : pivoter autour d'un point fixe

Status: done (à essayer au doigt et au stylet sur la tablette)

**Décisions** (questions posées) : punaise à activer ; point figé = coin du bord gradué côté croix (règle) ; aimantation sur les sommets.

**Fait** (`GeometryInstruments`, `inst.pin = {x, y}`) :
- petit rond de 28 px (zone tactile 40 px), vert = libre, rouge = planté, au bout côté croix de la règle, au sommet de l'angle droit de l'équerre, sous le centre du rapporteur ;
- planté : un doigt n'importe où sur l'instrument (ou le bouton de rotation) le fait tourner autour du point planté, qui ne bouge pas ; le déplacement est suspendu ; le stylet trace toujours ;
- aimantation : le bord (règle ; équerre : ses deux côtés) se cale sur un sommet du dessin à moins de 3 mm (anneau bleu) ; posée à moins de 2 mm d'un sommet, la règle y cale son coin, l'équerre son sommet ; rapporteur : sa ligne du 0° garde sa propre aimantation ;
- re-toucher le rond libère l'instrument.

**Vérifié** (Chrome sans tête, doigt) : triangle rectangle, règle de 10 cm posée près d'un sommet → coin calé exactement dessus, plantée, doigt vers le deuxième sommet → rotation de -135° exacte, coin inchangé ; équerre et rapporteur plantés : centre inchangé, rotation 51,6° et -40,1°.
