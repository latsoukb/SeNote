# Dézoomer sous la page entière

Status: done (le pincement réel reste à vérifier sur la tablette, voir plus bas)

Voir `../decisions.md`.

**Critères** :
- tablette : pincement jusqu'à 50 %, page centrée sur fond neutre, déplaçable au doigt sans sortir de l'écran ; tirer au bord tourne la page ;
- web : Ctrl + molette (et Ctrl − / Ctrl +) descend jusqu'à la moitié de la page entière ; les pages rapetissent, centrées, et on défile ;
- double tap du doigt : alterne page entière / 100 % (sur tablette, page entière = 100 % : le double tap ramène à 100 % depuis tout autre zoom) ;
- la pastille du pourcentage s'affiche pendant le zoom ;
- le stylet écrit à tout zoom, au bon endroit ;
- le bouton Retirer de chaque instrument reste visible à l'écran ; un instrument sorti de l'écran se ramène ou se retire depuis une pastille.

**Vérifié le 2026-12-15** (Chrome sans tête, vue web et `?vue-tablette`, clair/sombre, paysage/portrait) :
- Ctrl + molette : tablette jusqu'à 50 %, web jusqu'à la moitié de la page entière (20 % en paysage 1280×800, 50 % en portrait) ; pastille du pourcentage affichée ;
- tablette : la page dézoomée se déplace au doigt (contact simulé de 20 px, pression 0) ; le double tap ramène à 100 % ;
- trait à la souris à 100 % et en dézoom : il tombe à l'endroit visé ;
- règle : à 500 % hors de l'écran, la pastille « Ramener / Retirer » apparaît ; à 50 %, le bouton Retirer reste visible.

Non simulable ici : le pincement à deux doigts réel, la tourne de page en tirant au-delà du bord sur la tablette.
