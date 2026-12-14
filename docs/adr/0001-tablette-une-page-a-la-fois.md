# La tablette affiche une page à la fois, le web défile en continu

Sur la tablette (APK), une seule page est chargée en mémoire à la fois (`NativeSinglePageView`, remontée complète à chaque changement de page), parce que plusieurs canvas de page ouverts ensemble faisaient planter la WebView Android. Pour tourner la page, l'élève fait un glissement du doigt : la page suit le doigt, l'élan au relâchement décide si elle tourne ou revient à sa place, et une image fixe de l'ancienne page glisse pendant que la nouvelle se charge. Le web garde le défilement continu de toutes les pages (`PdfDocumentView`), car un navigateur de bureau n'a pas cette contrainte de mémoire.

## Options écartées

- **Défilement continu aussi sur la tablette**, avec la page visible et ses deux voisines chargées : on aurait le même comportement partout, mais on reprendrait le risque de plantage, et il faudrait le vérifier sur une tablette qui n'est pas encore choisie. À reconsidérer seulement après des mesures de mémoire sur le modèle retenu.
- **Changer de page uniquement par le panneau des pages** (la situation avant la refonte) : stable, mais trop lent et loin de GoodNotes.

## Conséquences

Les deux affichages divergent volontairement. Une correction qui touche au changement de page doit donc être faite et testée dans `NativeSinglePageView` et dans `PdfDocumentView`.
