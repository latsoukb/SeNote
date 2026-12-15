# Effet de page qui tourne ; horizontal par défaut

Status: done (une vérification au doigt reste à faire, voir plus bas)
Priorité : file de travail n° 5

- **Mode horizontal par défaut**, comme un cahier normal : la page tourne sur le côté, de droite à gauche.
- **Mode vertical**, comme un carnet à spirale en haut : la page se soulève vers le haut.

Dans les deux modes, la page tourne comme en vrai (dans l'esprit de la transition PowerPoint) au lieu de s'afficher d'un coup. La fluidité passe avant tout :
- le geste suit le doigt en continu ;
- on peut revenir en arrière en plein geste ;
- l'ombre et la courbure sont réalistes ;
- l'effet reste fluide sur une tablette faible.

On commence par un prototype séparé, à essayer au doigt dans les deux sens. Si la fluidité n'est pas au rendez-vous sur du matériel modeste, il faut le dire franchement et proposer l'alternative la plus proche (par exemple un glissement avec ombre et légère courbure). L'intégration ne se fait qu'après validation, et le geste déjà validé sur la tablette doit rester aussi réactif.

## Prototype (2026-12-14)

- **Fichier** : `.scratch/effet-page/prototype.html`, une page autonome, sans React. Lien d'essai : https://claude.ai/artifact/LSipM2A59cSP3t9ys6rHSu
- **Trois effets à comparer** :
  - Courbure (défaut) : pli le long de la médiatrice entre le point saisi et le doigt, dos de la page réfléchi avec l'encre en transparence, ombres dessinées sur un canvas ;
  - Retournement 3D : la page rigide pivote ; c'est l'alternative la plus proche si la courbure n'est pas fluide ;
  - Glissement : c'est le geste actuel.
- **Deux sens** : horizontal par défaut, vertical en option (reliure en haut, la page tourne vers le haut, sans décoration de spirale : demande de l’utilisateur du 2026-12-14).
- **Geste** :
  - le point du papier touché reste sous le doigt ;
  - on peut revenir en arrière en plein geste, et rattraper la page pendant qu'elle retombe ;
  - au lâcher, l'élan est projeté (même fonction que `project` dans `lib/motion.js`) ;
  - ressort amorti critique de 0,35 s ;
  - seuil de 10 px avant de choisir le sens, comme le geste actuel.
- **Vérifié dans Chrome** (toucher simulé) : avancer, revenir à mi-geste, tourner, rattraper, page précédente, dans les trois effets et les deux sens. Avec le processeur ralenti 6 fois : 60 images par seconde et 17 ms pour la pire image. Cette mesure ne remplace pas un essai sur la tablette.
- **Décision attendue** : l'essai au doigt de l'utilisateur sur la tablette, avant toute intégration.

## À vérifier au doigt sur une vraie tablette (2026-12-14)

- **Page zoomée** : tirer au-delà du bord doit replier la page et la tourner (au-delà de `PAGE_TURN.edgePull`), ou la laisser revenir à plat. Ce cas n'a pas été joué dans les tests automatiques, faute de pouvoir simuler un pincement dans Chrome.
