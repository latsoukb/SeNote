# Refonte de l'interface de SeNote

Status: ready-for-agent

Objectif : amener l'interface de SeNote au niveau de GoodNotes, sans ajouter de nouvelles fonctions. Les principes de mouvement et de matière viennent du skill `apple-design`. Ce plan a été validé question par question avec l'utilisateur le 2026-12-14. Le vocabulaire est défini dans `CONTEXT.md` (Cahier, Dossier, Favori, Intercalaire, Onglet, Corbeille, Communication, Réception, Échéance), et le code comme l'interface doivent l'utiliser.

## 1. Règles pour toute l'application

### Cible
- L'interface est conçue pour une **tablette Android d'élève de 10 à 11 pouces** en mode kiosque (APK), en **portrait (≈ 800 × 1280 dp) et en paysage (≈ 1280 × 800 dp)**, utilisée au stylet et au doigt.
- Le web reprend la même interface, sans conception séparée.
- Toute zone tactile fait **au moins 44 px**, même si l'élément dessiné est plus petit.
- **Aucune action n'est accessible seulement au survol** (`group-hover`, `opacity-0 group-hover:opacity-100`…). Sur tablette, tout ce qui est caché au survol passe dans un menu (flèche ⌄ ou appui long).

### Identité visuelle
- **L'interface est neutre**, à la manière de GoodNotes. Toutes les barres, en clair comme en sombre, sont faites de la même matière translucide. Les icônes sont gris foncé, ou gris clair en thème sombre.
- **La couleur d'accent** reste au choix de l'élève parmi les six de `accentThemes.js`. Elle ne sert qu'à l'outil actif, au bouton principal et à la sélection. Les barres ne sont jamais teintées.
- **La page reste blanche**, quel que soit le thème.
- **La police est celle du système** (`system-ui`, c'est-à-dire Roboto sur Android). L'interlettrage varie avec la taille : légèrement négatif sur les grands titres, proche de 0 sur le texte courant.
- **Le thème sombre suit le réglage de la tablette** (clair, sombre ou automatique). Le bouton de thème disparaît de toutes les barres et passe dans Réglages › Apparence.
- **La barre d'onglets n'est plus toujours sombre** : elle prend la même matière que les autres barres.

### Icônes
- On utilise **uniquement Lucide** (`lucide-react`), sans emoji ni icône d'une autre bibliothèque.
- **Le trait fait 1.75 partout**, réglé de façon centrale et non icône par icône.
- **Quatre tailles seulement** :
  - 16 px dans les menus et à côté d'un texte ;
  - 20 px dans les barres et les listes ;
  - 24 px dans la barre d'outils d'écriture ;
  - 40 px dans les écrans vides.
- **L'état actif** est signalé par une pastille de la couleur d'accent derrière l'icône. Lucide n'a pas de version pleine des icônes.
- **Chaque icône correspond à son sens** :

  | Usage | Icône |
  |---|---|
  | Bibliothèque | livres (pas une maison) |
  | Favoris | étoile (pas une punaise) |
  | Dossier | une seule icône de dossier |

- **L'icône « sac à dos » des dossiers disparaît.** Les dossiers existants dont `icon: 'bag'` s'affichent avec l'icône dossier, et le choix d'icône est retiré de la création de dossier.
- Les SVG de `GeometryInstruments` et `InkSvgLayer` sont du contenu de page, pas des icônes : ils ne sont pas concernés par ces règles.

### Animations
- Les animations utilisent `framer-motion`, déjà installé mais pas encore utilisé. **Un fichier central** définit les réglages des ressorts, et tous les écrans s'en servent.
- **Par défaut**, le ressort est amorti sans rebond (`bounce: 0`, ≈ 0,35 s). Il s'applique aux menus, aux feuilles et aux changements de rubrique.
- **Un léger rebond** (`bounce` ≈ 0,2) n'est permis qu'après un geste lancé avec de l'élan : tourner la page, refermer le panneau d'un glissement, jeter une feuille vers le bas.
- **Toute animation peut être interrompue** et repart de la position affichée à l'écran. On n'utilise pas de transition CSS ni de `@keyframes` pour ce qui suit un geste.
- **Les éléments suivent le doigt au pixel près** pendant un glissement. Au relâchement, l'animation reprend la vitesse du geste et vise l'endroit où l'élan aurait mené.
- **Le retour visuel apparaît dès que le doigt se pose** (au `pointerdown`), pas au relâchement.
- **Les menus, popovers et feuilles partent de l'élément qui les a ouverts** (`transform-origin`) et repartent par le même chemin.
- Si l'appareil demande de **réduire les animations** (`prefers-reduced-motion: reduce`), les glissements et les ressorts deviennent de simples fondus.

### Matière translucide
- Les barres sont faites d'un fond semi-transparent avec `backdrop-filter: blur() saturate()`, et le contenu défile dessous.
- Les panneaux flottants utilisent une matière plus opaque que les barres. On ne superpose jamais deux matières claires translucides.
- La frontière entre une barre et le contenu se fait par un léger dégradé de flou ou de masque, pas par une bordure d'un pixel.
- Si l'appareil demande de **réduire la transparence** (`prefers-reduced-transparency: reduce`), les barres deviennent opaques.
- **Réglage « Effets de transparence »** (Réglages › Apparence) :
  - il est activé par défaut ;
  - il se désactive automatiquement si `navigator.deviceMemory` ≤ 2 ;
  - une fois désactivé, toutes les barres sont opaques, et l'interface reste par ailleurs identique.

### Suppressions
- **Une suppression qui peut être annulée ne demande pas de confirmation.** Elle se fait tout de suite, et une notification propose un bouton **Annuler**. Aujourd'hui, ces notifications n'ont pas de bouton Annuler. Sont concernés :
  - un cahier ou une page envoyés à la Corbeille ;
  - la suppression d'un dossier.
- **Une suppression définitive demande une confirmation.** C'est le cas de « Vider la corbeille » et de « Supprimer définitivement ».
  - La fenêtre dit exactement ce qui sera perdu, par exemple « Supprimer définitivement 3 cahiers et 5 pages ? Cette action est irréversible. ».
  - Le bouton de confirmation est rouge et reprend le nom de l'action.
  - Le bouton par défaut est « Annuler ».
  - Aujourd'hui, ces deux actions ne demandent aucune confirmation.

### Notifications
- Elles s'affichent **centrées en bas de l'écran**, au lieu du coin en bas à droite (`<Toaster position="bottom-right">` dans `App.js`).
- Elles utilisent la matière translucide et peuvent porter un bouton Annuler.
- Sur tablette, on les retire en les faisant glisser vers le bas.

### Ce qui n'entre pas dans la refonte
La refonte ne fait que **changer le rendu et les interactions de ce qui existe déjà**. Ce qui suit fait l'objet de tickets séparés, à traiter après la refonte :
- l'outil Formes ;
- l'outil Lasso ;
- réordonner les pages ;
- dupliquer une page ;
- afficher les Intercalaires.

La barre d'outils prévoit quand même la place pour un 6ᵉ et un 7ᵉ outil.

## 2. Bibliothèque (`pages/Library.jsx`)

### Barre latérale
- **En paysage**, elle est toujours ouverte.
- **En portrait**, elle est repliée. On l'ouvre avec le bouton de la barre du haut ou en glissant depuis le bord gauche, et elle passe par-dessus la grille. Quand elle est fermée et qu'il y a du nouveau en Réception ou des Échéances en cours, un point rouge s'affiche sur son bouton.
- **En haut** : le logo SeNote. Le geste des sept taps, qui ouvre le panneau IT (`Logo.jsx`, `onItAdminTap`), doit continuer de fonctionner.
- **Groupe « Ma classe »** (ce groupe s'appelait « JokkoNote ») : Réception, avec le badge du nombre de nouveautés, puis Échéances.
- **Groupe « Mes cahiers »** : Tous les cahiers (anciennement « Accueil »), Favoris (anciennement « Raccourcis »), puis la liste des dossiers, chacun avec son nom et une icône dossier de sa couleur.
- **En bas** :
  - **le bloc élève** : une pastille avec ses initiales et son nom. Un tap ouvre un menu avec :
    - le code appareil, avec un bouton pour le copier ;
    - « Synchroniser », avec la date de la dernière synchronisation ;
    - « Se déconnecter ».
  - **la Corbeille**, avec le nombre d'éléments.
- **Le code appareil n'apparaît qu'à cet endroit.** On le retire de la barre du haut et du haut de la grille sur mobile.
- **La rangée de boutons en double** (`md:hidden`), qui répétait la navigation en haut de la grille sur mobile, est supprimée.

### Barre du haut
- **À gauche** : le bouton de la barre latérale, seulement en portrait.
- **Le titre** de la rubrique (« Tous les cahiers », le nom d'un dossier, « Favoris »…) s'affiche en grand. Il se réduit en titre compact quand on fait défiler la grille.
- **À droite** : la loupe, qui se déploie en champ de recherche, le bouton de tri, « Sélectionner » et Réglages.
- On retire de cette barre le logo, le nom de l'élève, Synchroniser, Déconnexion, la puce du code appareil et le bouton de thème.

### Grille
- **Une seule grille**, dans cet ordre : la carte « Nouveau », puis les dossiers, puis les cahiers. Il n'y a plus d'intertitre « DOSSIERS ».
- **Colonnes** : 4 en portrait et 5 à 6 en paysage sur la tablette. Sur le web, le nombre s'adapte à la largeur.
- **Les dossiers** n'apparaissent que dans « Tous les cahiers ». On ne peut pas mettre un dossier dans un dossier.
- **Le tri** choisi s'applique à l'intérieur de chaque groupe.
- **La carte « Nouveau »** apparaît dans « Tous les cahiers » et dans chaque dossier, mais pas dans Favoris, la Corbeille ni Ma classe.

### Carte de cahier
- **La couverture est mate et unie**, sans dégradé, sans reflet et sans texte. Seuls un dos discret et une ombre douce la mettent en relief.
- **Les huit `COVER_TEMPLATES` gardent leurs identifiants**, donc aucune migration de données n'est nécessaire. Ils deviennent huit couleurs unies : « Papier » devient un crème mat, « Cuir » un brun mat.
- **Sous la couverture** : le titre sur deux lignes au maximum, puis la date de modification. Le nombre de pages n'apparaît que dans le menu.
- **Un Favori** porte une petite étoile sur sa couverture.
- **La flèche ⌄** à côté du titre (zone tactile de 44 px) ouvre le menu. **L'appui long** sur la carte l'ouvre aussi.

### Carte de dossier
- Elle a la même taille qu'une couverture de cahier et a la forme d'une chemise à onglet, mate, de la couleur du dossier.
- En dessous : le nom, puis le nombre de cahiers (« 4 cahiers »).
- La flèche ⌄ ou l'appui long ouvre son menu.

### Création (carte « Nouveau »)
Un tap ouvre un menu, rattaché à la carte, qui propose trois choix :
- **Cahier** ouvre une feuille qui monte du bas de l'écran. Elle contient :
  - en haut, un aperçu de la couverture, mis à jour en direct ;
  - le champ du titre ;
  - huit pastilles de couleur pour la couverture ;
  - les modèles de page, en grandes miniatures ;
  - le bouton « Créer ».

  Sans titre, le cahier s'appelle « Sans titre », comme dans `Library.jsx:438`. Créé depuis un dossier, il est rangé dans ce dossier.
- **Dossier** ouvre une petite fenêtre avec le nom et la couleur. On ne choisit plus d'icône.
- **Importer un PDF** ouvre directement le sélecteur de fichiers, avec la même logique que `handlePdfImport`.

### Menus
**Menu d'un cahier.** En tête, en petit : le nombre de pages et la date de création si elle existe. Puis :
- Renommer
- Changer la couverture : les huit pastilles s'affichent dans un sous-menu « Couverture » (décision du 2026-12-14 à la validation du lot 2 : le menu principal resterait trop long)
- Ajouter aux favoris / Retirer des favoris
- Déplacer vers…
- Exporter en PDF
- Supprimer, en rouge et en dernier. Le cahier part à la Corbeille, avec un bouton Annuler.

**Menu d'un dossier :**
- Renommer
- Changer la couleur, dans un sous-menu « Couleur ». `updateFolder` existe déjà mais n'est branché à aucune interface.
- Supprimer, en rouge

**Suppression d'un dossier.** On garde le comportement de `deleteFolder` : le dossier est supprimé et ses cahiers reviennent dans « Tous les cahiers ». La notification indique « Dossier supprimé · N cahiers déplacés dans Tous les cahiers ». Le bouton Annuler recrée le dossier avec le même identifiant, le même nom et la même couleur, et y remet les mêmes cahiers.

### Tri
- Le bouton de tri de la barre du haut propose **« Dernière modification »** (par défaut) et **« Titre (A→Z) »**. Le choix est mémorisé.
- **`updatedAt` ne doit changer que lorsque le contenu du cahier change ou qu'on le renomme.**
  - Aujourd'hui, `togglePinNotebook` et `moveNotebookToFolder` modifient aussi `updatedAt` (`NotesContext.jsx`) : il faut arrêter.
  - La synchronisation Drive ne dépend pas de `updatedAt`, car la restauration se fait sur `savedAt` (`googleDriveSync.js:1094`).
- On ne propose pas de tri par date de création, parce que les cahiers créés normalement n'ont pas de `createdAt`.
- On ne propose pas non plus de réordonner les cahiers par glisser-déposer.

### Sélection
- Le bouton « Sélectionner » fait apparaître une coche sur chaque carte de cahier.
- Une barre d'actions s'affiche alors en bas de l'écran, avec : Déplacer vers…, Ajouter aux favoris et Supprimer (avec Annuler).

### Recherche
- La recherche porte sur les titres de tous les cahiers, quel que soit leur dossier.
- Les résultats s'affichent dans la même grille, et la rubrique d'où l'on vient reste rappelée.

## 3. Écran d'écriture (`pages/NotebookEditor.jsx`)

### Disposition des barres
- **En paysage, une seule barre d'environ 56 px.** De gauche à droite :
  - la zone de navigation, d'environ 300 dp ;
  - les outils, d'environ 220 dp ;
  - les favoris de l'outil, d'environ 264 dp ;
  - la zone d'actions, d'environ 220 dp.
  
  Le total fait environ 1 000 dp sur 1 280.
- **En portrait, deux rangées** : la navigation et les actions en haut, puis les outils et leurs favoris centrés en dessous (environ 500 dp sur 800).
- **Toutes les barres sont translucides, et la page défile dessous.**
- **La rangée d'onglets** (`OpenNotebookTabBar`) n'apparaît que lorsque **deux cahiers ou plus** sont ouverts. Elle prend la même matière que les autres barres.
- **On retire de l'en-tête** :
  - le logo ;
  - l'indication du sens de défilement ;
  - le bouton de thème ;
  - le compteur « 3 / 12 » ;
  - le bouton « + Page » et sa fenêtre.

### Zone de navigation (à gauche)
- Retour à la bibliothèque, avec l'icône de livres.
- Ouvrir ou fermer le panneau des pages.
- Le titre du cahier : un tap permet de le modifier sur place, comme aujourd'hui.

### Zone d'actions (à droite)
- **Annuler et Rétablir**, déplacés depuis la barre d'outils.
- **« + »** :
  - un tap ajoute immédiatement une page du même modèle après la page en cours (une page PDF donne une page vierge) ;
  - un appui long ouvre le choix complet : avant, après ou à la fin, puis le modèle.
- **Partager**, qui contient Exporter en PDF.
- **« ⋯ »**, qui contient :
  - Style de page pour tout le cahier ;
  - Aller à la page… ;
  - Réglages.

### Compteur de pages et zoom
- **Le compteur de pages** devient une pastille « 3 / 12 », centrée en bas de l'écran et faite de la matière translucide. Elle apparaît quand la page change ou pendant le défilement, et disparaît une seconde après.
- **Le zoom** se fait seulement en pinçant. Les boutons − et + ainsi que le pourcentage dans la barre sont supprimés.
  - Pendant le pincement, une pastille translucide affiche le pourcentage. Un tap sur cette pastille revient au zoom par défaut (`DEFAULT_WRITE_ZOOM`).
  - Sur ordinateur, on garde Ctrl + molette et le pincement au pavé tactile, et on ajoute les raccourcis Ctrl + / Ctrl −.

## 4. Barre d'outils (`components/Toolbar.jsx`)

### Outils
- Les outils sont, dans l'ordre : **Stylo, Gomme, Surligneur, Texte, Instruments**. Le menu Instruments propose la règle de 30 cm, la règle de 10 cm et l'équerre de 10 cm.
- Chaque bouton d'outil a une icône de 24 px dans une zone tactile de 44 px. L'outil actif est signalé par une pastille de la couleur d'accent.
- On prévoit la place pour un 6ᵉ et un 7ᵉ outil (Formes et Lasso, plus tard).

### Favoris de l'outil actif
La zone à droite des outils a une **largeur fixe** : elle garde toujours la place de 6 éléments, pour que rien ne se décale quand on change d'outil.

| Outil | Contenu de la zone |
|---|---|
| Stylo | 3 couleurs et 3 épaisseurs |
| Surligneur | 3 couleurs et 3 épaisseurs |
| Gomme | 3 tailles (petite, moyenne, grande) |
| Texte | 3 couleurs |
| Instruments | rien |

- **Un tap** sur un favori le sélectionne.
- **Un second tap** sur le favori déjà sélectionné ouvre :
  - la palette complète pour une couleur (`PEN_COLORS` ou `HIGHLIGHTER_COLORS`), et la couleur choisie remplace ce favori ;
  - le curseur pour une épaisseur ou une taille de gomme. Les bornes restent les mêmes qu'aujourd'hui : stylo 1 à 12, surligneur 1 à 30, gomme 4 à 40.
- Chaque pastille fait 28 px, dans une zone tactile de 44 px.
- **Migration des données** : les préférences `senote-tool-colors` et `senote-tool-thickness` passent d'une valeur par outil à 3 valeurs par outil, avec en plus l'indice du favori sélectionné. La valeur actuelle devient le premier favori, et les deux autres reçoivent des valeurs par défaut. Le code doit continuer à lire l'ancien format.

## 5. Navigation entre les pages

### Panneau des pages
- **Il s'ouvre par-dessus la page** sans la redimensionner, en entrant par la gauche. Il est fait d'une matière plus opaque que les barres. Il remplace l'`aside` de 224 px qui poussait le contenu.
- **Il ressort par la gauche.** On peut aussi le faire glisser vers la gauche avec le doigt : il suit le doigt, puis l'élan décide s'il se ferme ou revient en place, avec un léger rebond.
- **Il n'y a plus de couverture en haut du panneau**, puisque le titre est déjà dans la barre.
- **Les miniatures** sont sur une colonne en portrait et deux colonnes en paysage. Le numéro de page s'affiche sous chacune, et la page en cours est entourée de la couleur d'accent.
- **Un tap sur une miniature** affiche cette page, et le panneau reste ouvert.
- **Un appui long sur une miniature** ouvre un menu avec :
  - Insérer une page avant ;
  - Insérer une page après ;
  - Style de cette page (absent pour une page PDF) ;
  - Supprimer (avec Annuler).
  
  Ce menu remplace les boutons qui n'apparaissaient qu'au survol.
- En mode kiosque, on garde le comportement actuel : le panneau est fermé à l'ouverture d'un cahier.

### Tourner les pages sur la tablette
Voir `docs/adr/0001-tablette-une-page-a-la-fois.md`.
- **Une seule page reste chargée à la fois** (`NativeSinglePageView`).
- **Au zoom par défaut, la page entière tient à l'écran** (décision du 2026-12-14, à l'intégration). Avant, la page prenait toute la largeur et son bas était inaccessible en paysage. On zoome au pincement pour écrire plus grand.
- **Au zoom par défaut**, un glissement du doigt dans le sens de défilement tourne la page : vers le haut en vertical, vers la gauche en horizontal. Le stylet, lui, écrit toujours.
- **La page suit le doigt.** Au relâchement, l'élan décide si la page tourne ou revient en place.
- **Pendant la transition**, une image fixe de l'ancienne page glisse, le temps que la nouvelle se charge, sur le même principe que `PageLiveThumbnail`.
- **Après la dernière page**, le même geste fait apparaître « Nouvelle page » et l'ajoute, si `autoAddPage` est activé, comme sur le web.
- **Quand la page est zoomée**, le doigt la déplace. Arrivé au bord, il faut tirer plus loin contre une résistance pour tourner la page.
- La pastille « 3 / 12 » s'affiche à chaque changement de page.
- **Prototype obligatoire** : avant d'intégrer ce geste, on construit un prototype jetable, qu'on règle sur une vraie tablette avec `scripts/share.sh`.

### Web
Le web garde le défilement continu (`PdfDocumentView`), avec le nouveau style.

## 6. Réglages (`components/SettingsDialog.jsx`)

- C'est une **feuille qui occupe presque tout l'écran**, au-dessus d'un voile sombre.
- **En paysage**, elle a deux colonnes : la liste des rubriques à gauche, chacune avec son icône, et le contenu de la rubrique choisie à droite.
- **En portrait**, on voit d'abord la liste. Choisir une rubrique la fait glisser depuis la droite, et une flèche retour ramène à la liste.
- **Les rubriques :**

  | Rubrique | Contenu |
  |---|---|
  | Apparence | thème (clair, sombre, automatique), couleur d'accent, effets de transparence |
  | Écriture | stylet seul, sens de défilement, nouvelle page automatique |
  | Sauvegarde | Google Drive |
  | Tablette | Wi‑Fi, verrou d'écran, mises à jour |
  | À propos | — |

- **La rubrique Tablette est masquée sur le web.**
- `focusSection` doit ouvrir directement la rubrique demandée, par exemple le Wi‑Fi depuis la barre d'état.

## 7. Écrans secondaires

On ne les redessine pas un par un. On leur applique les règles de la section 1, plus les corrections ciblées ci-dessous.

- **Corbeille** :
  - elle utilise la même grille que la bibliothèque, avec des couvertures grisées et « Supprimé il y a… » en dessous ;
  - les pages supprimées s'affichent en miniatures ;
  - un appui long propose Restaurer ou Supprimer définitivement (avec confirmation) ;
  - le bouton « Vider la corbeille » se trouve dans la barre du haut (avec confirmation).
- **Écrans vides** : ils utilisent tous un même composant, avec une icône de 40 px, une phrase et, si c'est utile, un bouton d'action.
- **Recherche** et **notifications** : voir les sections 2 et 1.
- **Réception (`StudentInbox`), Échéances (`DeadlineView`), visionneuse (`CommViewer`), écrans d'accès (`AccessGate`, `StudentLogin`, `StudentWaiting`, `StudentScreenLockGate`), barre d'état (`TabletStatusBar`)** : on garde leur structure et on leur applique les règles communes.

## 8. Livraison

Les sept lots sont livrés dans l'ordre, sur la branche `refonte-interface`, et chacun est validé par l'utilisateur avant le suivant :

| Lot | Contenu |
|---|---|
| 1 | Fondations |
| 2 | Bibliothèque |
| 3 | Écran d'écriture : les barres |
| 4 | Barre d'outils |
| 5 | Navigation entre les pages |
| 6 | Réglages |
| 7 | Écrans secondaires |

Le détail de chaque lot est dans son ticket (`issues/01-…` à `issues/07-…`).

**Pour valider un lot :**
- des captures d'écran en 1280×800 et 800×1280, en thème clair et en thème sombre ;
- un essai sur tablette avec `scripts/share.sh`.

Le dépôt n'a pas de tests automatisés. On fusionne dans `main` à la fin des sept lots.
