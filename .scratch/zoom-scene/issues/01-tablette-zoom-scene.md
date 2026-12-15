# Tablette, 100 % et au-dessus : la page grandit au-delà de l'écran

Status: done (le pincement réel reste à essayer sur la tablette)

Voir `../decisions.md` (1, 2, 4).

**Critères** :
- au pincement, la feuille entière (cadre, ombre, fond autour) grossit autour des doigts et dépasse l'écran ;
- au doigt, on se déplace sur la feuille ; au bord, une marge de fond neutre puis résistance élastique ; tirer encore tourne la page ;
- passage continu entre dézoom (< 100 %) et zoom (> 100 %), sans saut de position ;
- pendant le geste, fluide ; au relâcher, net ;
- le stylet écrit au bon endroit à tout zoom ; les instruments restent atteignables.

**Fait** (`NativeSinglePageView`, `lib/zoomRange`) :
- la vue agrandit la feuille elle-même (`pageW × zoom`), centrée à sa place puis décalée : `writePan` est, à tout zoom, ce décalage (c'était déjà le sens en dézoom) ; `PageSheet` reçoit un zoom interne de 1 et n'a plus de pan propre (`paperZoom` garde le grain du papier) ;
- bornes `sceneOffsetLimits` : plus petite que l'écran, la feuille y reste ; plus grande, on découvre au plus une marge de fond qui passe de 8 à 24 px entre 100 % et 125 % ; le surplus du doigt dans le sens de tourne tourne la page ;
- pincement (sur la page ou dans les marges) : mise en page figée, scène agrandie par une transformation CSS (caméra), la pastille suit ; au relâcher, nouvelle mise en page nette, sans clignotement ;
- tourne en zoom : la nouvelle page s'ouvre sur son bord d'entrée ; les aperçus de la tourne sont plafonnés à 1 400 px de large ;
- boutons et Ctrl + / Ctrl − : le décalage est mis à l'échelle.

**Vérifié** (Chrome sans tête, vue tablette) : pincement ×3 → 300 %, le point sous les doigts reste à 0,04 % près ; bord à 24 px du fond ; tirer plus loin tourne la page, qui s'ouvre sur son bord gauche ; trait au stylet à 300 % au point exact ; pincement 60 % → 150 % : largeur continue (aucun saut, ni au relâcher) ; tourne à 100 % intacte ; règle à 415 % : bouton Retirer à l'écran.
