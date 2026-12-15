# Dézoom : décisions de la séance de questions (2026-12-15)

Demande : comme GoodNotes et Notability, dézoomer sous la taille de l'écran jusqu'à voir la page entière, avec des marges sur fond neutre. Pincement sur tablette, Ctrl + molette sur le web, double tap pour alterner page entière / taille normale, indicateur du pourcentage. Page centrée, déplaçable au doigt quand elle est dézoomée. Les instruments et leur bouton Retirer restent toujours atteignables.

**Constat dans le code** : le zoom va de 100 % à 500 %. Sur tablette (`NativeSinglePageView`), 100 % montre déjà la page entière (marge de 8 px). Sur le web (`PdfDocumentView`), 100 % donne une page sur toute la largeur de la colonne, et les pages défilent.

1. **Repères** : le 100 % actuel ne change pas. Le minimum est la moitié de la « page entière » :
   - tablette : page entière = 100 %, minimum 50 % ;
   - web : page entière = la page qui tient en hauteur dans la colonne ; minimum = la moitié.
2. **Web** : en dézoom, toutes les pages rapetissent, centrées dans une colonne plus étroite ; on voit plusieurs pages et on défile comme d'habitude.
3. **Tablette, doigt** : quand la page est dézoomée, le doigt la déplace, sans qu'elle sorte de l'écran ; tirer au-delà du bord tourne la page, avec la même résistance qu'en zoom avant. Le stylet écrit toujours.
4. **Instruments** : le bouton Retirer reste collé au bord visible de l'écran ; si un instrument sort entièrement de l'écran, une pastille « Ramener / Retirer » apparaît en bas.
