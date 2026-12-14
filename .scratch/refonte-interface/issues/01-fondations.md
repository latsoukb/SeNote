# Lot 1 : Fondations

Status: ready-for-agent
Spec : `../spec.md`, section 1

## Objectif
Poser les règles communes et les composants de base de la refonte. **Aucun écran n'est modifié dans ce lot.**

## À faire
- **Couleurs et thème** :
  - des variables neutres pour les barres, en clair et en sombre ;
  - la barre d'onglets n'est plus toujours sombre ;
  - le thème suit le réglage de la tablette, avec le choix clair, sombre ou automatique ;
  - l'accent reste au choix parmi les six de `accentThemes.js` ;
  - la police est `system-ui`, et l'interlettrage dépend de la taille.
- **Icônes** :
  - un point central qui fixe le trait Lucide à 1.75 ;
  - quatre tailles nommées : 16, 20, 24 et 40 px ;
  - la pastille de la couleur d'accent pour l'état actif.
- **Animations** : un fichier central de réglages des ressorts `framer-motion` :
  - un ressort par défaut, sans rebond ;
  - un ressort avec léger rebond, pour les gestes lancés avec de l'élan ;
  - les fonctions qui calculent où l'élan aurait mené et qui transmettent la vitesse du geste ;
  - un repli en fondu quand `prefers-reduced-motion` est activé.
- **Matière translucide** :
  - des classes ou composants « barre » et « panneau » ;
  - un repli opaque quand `prefers-reduced-transparency` est activé ;
  - le réglage « Effets de transparence », activé par défaut et désactivé automatiquement si `navigator.deviceMemory` ≤ 2. Le réglage est stocké ici ; son interface arrive au lot 6.
- **Composants de base** :
  - un bouton icône avec une zone tactile de 44 px, qui réagit dès que le doigt se pose ;
  - un menu qui part de l'élément qui l'ouvre et s'ouvre aussi par appui long ;
  - une feuille qui monte du bas et qu'on peut refermer en la faisant glisser vers le bas ;
  - une notification centrée en bas, avec un bouton Annuler ;
  - une fenêtre de confirmation pour les suppressions définitives ;
  - un écran vide.
- **Notifications** : `<Toaster>` passe de `bottom-right` à une position centrée en bas.

## Critères de validation
- Les composants de base sont réunis sur une page de démonstration temporaire. Ils sont montrés en 1280×800 et 800×1280, en clair et en sombre.
- Avec « réduire les animations » activé, il n'y a plus de glissement, seulement des fondus.
- Avec la transparence désactivée, toutes les barres sont opaques.
- L'application existante fonctionne toujours comme avant.
