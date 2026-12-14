# Lot 2 : Bibliothèque

Status: ready-for-agent
Blocked by: 01
Spec : `../spec.md`, section 2

## À faire
- **Barre latérale**, organisée en trois groupes : Ma classe, Mes cahiers, Corbeille.
  - En haut, le logo, qui garde le geste des sept taps pour ouvrir le panneau IT.
  - En bas, le bloc élève : code appareil, Synchroniser, Se déconnecter.
  - Elle reste ouverte en paysage. En portrait, elle est repliée et s'ouvre par-dessus la grille, par un bouton ou en glissant depuis le bord gauche.
  - On supprime la rangée de navigation en double sur mobile et les copies du code appareil.
- **Barre du haut** : un grand titre qui se réduit quand on fait défiler la grille, puis la loupe, le tri, « Sélectionner » et Réglages.
- **Grille unique** : la carte Nouveau, puis les dossiers, puis les cahiers, sur 4 colonnes en portrait et 5 à 6 en paysage.
- **Carte de cahier** :
  - une couverture mate et unie, sans texte, en reprenant les identifiants `COVER_TEMPLATES` ;
  - le titre et la date en dessous ;
  - une étoile si le cahier est un Favori ;
  - le menu s'ouvre par la flèche ⌄ ou par un appui long.
- **Carte de dossier** : une chemise à onglet de la même taille qu'un cahier. On retire le sac à dos, et le choix d'icône disparaît de la création de dossier.
- **Carte Nouveau**, qui propose Cahier, Dossier et Importer un PDF. La création d'un cahier se fait dans une feuille avec un aperçu en direct.
- **Menus du cahier et du dossier** : Renommer, Couverture ou Couleur, Favoris, Déplacer, Exporter, Supprimer avec Annuler.
- **Suppression d'un dossier** : son Annuler recrée le dossier et y remet ses cahiers.
- **Tri** : Dernière modification ou Titre, et le choix est mémorisé.
  - `togglePinNotebook` et `moveNotebookToFolder` ne doivent plus modifier `updatedAt`.
- **Sélection** : une coche sur chaque carte et une barre d'actions en bas, avec Déplacer, Favoris et Supprimer.
- **Recherche** : elle porte sur tous les cahiers, et les résultats s'affichent dans la même grille.
- **Noms des rubriques** : on reprend le tableau de la spec. Par exemple, « Épingler (raccourci) » devient « Ajouter aux favoris ».

## Critères de validation
- Des captures en 1280×800 et 800×1280, en clair et en sombre, de chacune de ces vues : Tous les cahiers, un dossier, Favoris, recherche, la sélection active et la feuille de création.
- Sur la tablette, chaque action est accessible sans survol.
- Annuler restaure exactement l'état d'avant, qu'il s'agisse d'un cahier supprimé ou d'un dossier supprimé.
