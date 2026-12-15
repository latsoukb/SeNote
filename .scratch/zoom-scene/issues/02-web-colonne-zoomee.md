# Web : toute la colonne de pages zoomée

Status: done

Voir `../decisions.md` (2, 3, 4).

**Critères** :
- Ctrl + molette, pincement du pavé tactile, Ctrl + / Ctrl − : toutes les pages grossissent ensemble, autour du pointeur ;
- défilement dans les deux sens, d'une page à l'autre sans rupture ;
- continu depuis le dézoom (plusieurs pages) jusqu'à 500 % ;
- le stylet écrit au bon endroit sur n'importe quelle page visible ; les instruments restent atteignables.

**Fait** (`PdfDocumentView`) :
- la colonne (pages, espaces, marges) prend `zoom × largeur` ; plus étroite elle est centrée, plus large on défile dans les deux sens (doigt compris : `PageSheet.panBothAxes`) ; chaque feuille reçoit sa largeur exacte (plus de zoom interne ni de pan propre) ;
- Ctrl + molette / pavé tactile et pincement au doigt : caméra CSS pendant le geste, mise en page nette à la fin, le point sous le pointeur ne bouge pas ; Ctrl + / Ctrl − gardent le centre ;
- changer de page en défilant garde le zoom et ne recale plus sur le haut de la page (le recalage faisait sauter l'affichage) ;
- un instrument ajouté hors de la partie visible y est posé (`placeInView`, aussi sur tablette).

**Vérifié** (Chrome sans tête) : Ctrl + molette → 386 %, point sous la souris 0,3391 → 0,3391 ; trait à 386 % au point exact (544,3 ; 287,0) ; défilement jusqu'à la page 2 en gardant le zoom ; 20 % → 400 % d'un geste : largeurs 281 → 5103 sans saut, rien ne bouge au relâcher ; pincement ×3 au doigt : point fixe ; doigt horizontal à 300 % : défile ; règle ajoutée à 300 % : à l'écran ; défilement à 100 % sans recalage.
