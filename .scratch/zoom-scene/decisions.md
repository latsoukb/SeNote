# Zoom de toute la scène : décisions de la séance de questions (2026-12-15)

Demande : comme GoodNotes, le zoom agrandit la page et l'arrière-plan ensemble. Aujourd'hui, au-dessus de 100 %, le contenu grossit à l'intérieur du rectangle de la page, qui reste fixe et coupé, et l'arrière-plan ne bouge pas. En zoomant, la page doit dépasser l'écran et on se déplace dessus au doigt. Transition continue du dézoom (plusieurs pages visibles) jusqu'au zoom fort sur une page, sans saut. Le stylet écrit au bon endroit à tout zoom ; les instruments restent atteignables.

**Constat dans le code** :
- `PageSheet` zoome son contenu dans son propre cadre (`overflow-hidden`, `scale` + `translate` du pan, `clampPan` : on ne voit jamais au-delà du bord de la feuille).
- Web (`PdfDocumentView`) : seule la page active zoome, dans sa case ; la colonne ne bouge pas.
- Tablette (`NativeSinglePageView`) : une page vivante à la fois ; les voisines ne sont que des aperçus (`PageSnapshot`) pour la tourne. Le dézoom (v1.54) rapetisse la page dans l'écran.

1. **Tablette, navigation** : la tourne est gardée. À 100 % et au-dessus, une page, la scène zoome, tirer au bord tourne la page comme aujourd'hui. Sous 100 %, les pages voisines apparaissent à côté (dans le sens de tourne choisi) ; le passage par 100 % est continu (pas de saut).
2. **Bord, zoomé** : on voit le bord de la feuille et une marge de fond neutre autour (quelques mm), puis résistance élastique ; au-delà, la tourne (tablette) ou la page suivante (web).
3. **Web** : toute la colonne de pages grossit ensemble ; on défile dans les deux sens (molette, pavé tactile, barres) et on passe d'une page à l'autre sans rupture.
4. **Pendant le pincement** : la scène est agrandie comme une image (fluide, un peu floue à fort zoom) ; au relâcher, l'encre et le papier sont redessinés nets.
5. **Tablette sous 100 %, doigt** : le doigt fait défiler la bande de pages, avec élan ; la page la plus au centre devient la page courante quand on lâche. Plus de tourne animée sous 100 %. (Remplace la décision 3 du dézoom.)
6. **Tablette sous 100 %, stylet sur une voisine** : elle devient la page courante et le trait commencé est gardé en entier.

Inchangé : zoom de 50 % de la page entière à 500 %, pincement centré sur les doigts, double tap, pastille du pourcentage, instruments toujours atteignables (bouton Retirer au bord, pastille Ramener / Retirer).
