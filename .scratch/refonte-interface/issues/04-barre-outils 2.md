# Lot 4 : Barre d'outils

Status: ready-for-agent
Blocked by: 03
Spec : `../spec.md`, section 4

## À faire
- **Outils**, dans cet ordre : Stylo, Gomme, Surligneur, Texte, Instruments.
  - L'icône fait 24 px, avec une pastille de la couleur d'accent sur l'outil actif.
  - La barre garde la place pour un 6ᵉ et un 7ᵉ outil.
- **Favoris de l'outil actif**, dans une zone de largeur fixe qui garde toujours la place de 6 éléments.
  - Contenu selon l'outil :
    - Stylo et Surligneur : 3 couleurs et 3 épaisseurs ;
    - Gomme : 3 tailles ;
    - Texte : 3 couleurs ;
    - Instruments : rien.
  - Un second tap sur le favori sélectionné ouvre :
    - la palette complète pour une couleur ;
    - le curseur pour une épaisseur ou une taille. Les bornes ne changent pas.
- **Migration des préférences** `senote-tool-colors` et `senote-tool-thickness` :
  - on passe à 3 valeurs par outil, plus l'indice du favori sélectionné ;
  - la valeur actuelle devient le premier favori ;
  - le code doit toujours savoir lire l'ancien format.

## Critères de validation
- Changer d'outil ne déplace aucun bouton de la barre.
- Un élève qui a déjà des préférences garde sa couleur et son épaisseur après la mise à jour.
- Des captures en 1280×800 et 800×1280, en clair et en sombre, pour chacun des cinq outils.
