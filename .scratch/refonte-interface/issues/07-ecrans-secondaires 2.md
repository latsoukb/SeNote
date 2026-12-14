# Lot 7 : Écrans secondaires

Status: ready-for-agent
Blocked by: 01, 02
Spec : `../spec.md`, section 7

## À faire
- **Corbeille** :
  - même grille que la bibliothèque, avec des couvertures grisées et la mention « Supprimé il y a… » ;
  - les pages supprimées s'affichent en miniatures ;
  - un appui long propose Restaurer ou Supprimer définitivement ;
  - « Vider la corbeille » se trouve dans la barre du haut ;
  - les deux suppressions définitives demandent une confirmation.
- **Écrans vides** : ils utilisent tous le composant commun.
- **Écrans auxquels on applique seulement les règles communes** (sans les redessiner) :
  - Réception (`StudentInbox`) ;
  - Échéances (`DeadlineView`) ;
  - la visionneuse `CommViewer` ;
  - les écrans d'accès (`AccessGate`, `StudentLogin`, `StudentWaiting`, `StudentScreenLockGate`) ;
  - la barre d'état `TabletStatusBar`.

## Critères de validation
- Aucune suppression définitive ne peut se faire sans confirmation.
- Il n'existe plus d'écran vide fait sur mesure.
- Des captures en 1280×800 et 800×1280, en clair et en sombre, pour chaque écran touché.
