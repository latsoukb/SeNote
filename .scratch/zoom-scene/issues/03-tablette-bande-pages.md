# Tablette, sous 100 % : bande de pages voisines

Status: done (à essayer au doigt et au stylet sur la tablette)

Voir `../decisions.md` (1, 5, 6). Dépend de 01.

**Critères** :
- sous 100 %, les pages voisines apparaissent dans le sens de tourne choisi ; elles arrivent progressivement depuis 100 % (pas de saut) ;
- le doigt fait défiler la bande avec élan ; la page la plus au centre devient courante au lâcher ;
- le stylet sur une voisine la rend courante et garde le trait commencé ;
- mémoire : une seule page vivante, les voisines en aperçus.

**Fait** (`NativeSinglePageView`) :
- sous 100 %, les voisines (aperçus, au plus 8 de chaque côté, seulement celles à l'écran) se placent dans le sens de tourne, espacées de 5 % d'une largeur de page ; elles arrivent en fondu entre 100 % et 90 %, aussi pendant un pincement ; une seule `PageSheet` vivante ;
- le doigt fait défiler la bande (bornes : de la première à la dernière page) ; au lâcher, élan freiné comme sur iOS, puis la page la plus au centre devient courante sans que rien ne bouge à l'écran ; molette : même recalage à l'arrêt ; pas de tourne sous 100 % ;
- stylet sur une voisine : elle devient la page vivante et le début du trait lui est rejoué (événements mis en file, puis renvoyés à la nouvelle `PageSheet`), quel que soit l'outil ;
- pincement ou Ctrl + molette qui repasse 100 % au-dessus d'une voisine : c'est elle qui devient courante, sous les doigts ;
- aperçus plus fidèles (aussi pour la tourne) : lissage de qualité et densité de l'écran, la marge rouge et les lignes fines ne disparaissent plus.

**Vérifié** (Chrome sans tête, vue tablette, 5 pages) : pincement 100 → 50 % : voisines en fondu (0,80 à 92 %), positions continues, rien ne bouge au relâcher ; lancer au doigt : la bande glisse puis la page 2 (la plus centrée) devient courante, à sa place ; stylet sur la voisine droite : page 3 courante, trait gardé (x départ 180 = attendu) ; pincement sur la voisine gauche jusqu'au-delà de 100 % : page 2 courante, point sous les doigts au centre ; zoom > 100 %, tourne et marge de fond inchangés.

**Limite** : en repassant 100 % au pincement, les voisines encore visibles sur les côtés disparaissent d'un coup au relâcher (à 100 % et plus, la tourne reprend, décision 1).
