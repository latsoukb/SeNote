# Bibliothèque : l'espace des documents

Décisions : `decisions.md` (Q1 à Q9 du 2026-12-14). ADR : `docs/adr/0002-images-de-pages-hors-des-cahiers.md`. Ticket d'origine : `.scratch/refonte-interface/issues/16-espace-bibliotheque.md`.

## 1. Vocabulaire (fait)

L'écran des cahiers s'appelle **Mes cahiers**. **Bibliothèque** désigne l'espace des documents : fascicules, livres, devoirs, annales et documents (voir `CONTEXT.md`).

## 2. Images de pages hors des cahiers (ticket 01, à faire d'abord)

- `lib/pageImages.js` : un magasin IndexedDB `senote-page-images`, avec une table `images` (clé : identifiant ; valeur : Blob JPEG).
  - Une page importée enregistre `pdfBackground: "img:<id>"` au lieu d'une image `data:` intégrée.
  - `putPageImage(dataUrl)` renvoie la référence.
  - `resolvePageImage(src)` renvoie une URL `blob:` (mise en cache) pour une référence, et la valeur telle quelle sinon.
  - `usePageImageSrc(src)` sert à l'affichage.
- **Lecteurs** :
  - `PageSheet` (fond de page) affiche via `usePageImageSrc` ;
  - `drawPage` (miniatures, export PDF, SenIA) résout avant de charger.
- **Plafond** : l'import ne compte plus les images dans les 2 Mo. `checkPdfImportFits` vérifie la place disponible dans IndexedDB (`navigator.storage.estimate`) et garde une marge.
- **Migration** au démarrage : chaque `pdfBackground` en `data:` est écrit dans le magasin, puis remplacé par sa référence. Le cahier n'est réenregistré qu'après la confirmation de l'écriture. Rien n'est perdu si IndexedDB est indisponible : on garde alors l'ancien format.
- **Ménage** au démarrage : une image n'est supprimée que si aucune page ne la référence, ni dans les cahiers, ni dans la corbeille, ni dans la copie de secours.
- **Sauvegarde Google Drive** :
  - le JSON envoyé contient `pageImages: { id: dataUrl }` pour les images référencées ;
  - à la restauration, ces images sont réécrites dans le magasin avant d'appliquer les cahiers.
- **Synchronisation backend** : elle est désactivée en production. Elle n'est pas touchée, et c'est noté.

## 3. Le dépôt `latsoukb/SeNote-bibliotheque` (ticket 02)

- Public, avec GitHub Pages activé (branche `main`, racine). Il contient `catalogue.json`, `documents/*.pdf`, `PUBLIER.md`, `scripts/valider.mjs`, et un workflow qui lance la validation à chaque poussée.
- **Une entrée de `catalogue.json`** :
  ```json
  {
    "id": "maths-3e-equations",
    "titre": "Équations du premier degré — fiche de révision",
    "type": "fascicule",
    "matiere": "maths",
    "niveaux": ["3e"],
    "series": [],
    "pages": 3,
    "fichier": "documents/maths-3e-equations.pdf",
    "taille": 123456,
    "source": "SeNote (exemple)",
    "licence": { "type": "oeuvre-auteur", "detail": "Écrit pour SeNote" },
    "prix": { "gratuit": true },
    "publiePar": "latsoukb",
    "ajouteLe": "2026-12-14",
    "exemple": true
  }
  ```
  - **Types** : `fascicule`, `livre`, `devoir`, `annale`, `document`.
  - **Licences** : `oeuvre-auteur`, `autorisation-ecrite` (avec `detail` : où l'autorisation est conservée), `creative-commons` (avec `version`), `sujet-officiel` (avec `detail` : organisme et conditions).
  - **Prix** : `{ "gratuit": true }` ou `{ "gratuit": false, "montant": 500, "devise": "XOF" }`.
  - **Matières** : une liste fermée dans le catalogue (`matieres`), avec un libellé et une couleur.
- **Validation** : le script rejette toute entrée sans `source` ni `licence` valide, ou avec un type, un niveau ou une matière inconnus, ainsi qu'un fichier absent ou une taille fausse.
- **Exemples** : 3 PDF écrits par Claude, marqués « Exemple », licence `oeuvre-auteur`.

## 4. L'écran Bibliothèque (ticket 03)

- **Barre latérale** : une ligne « Bibliothèque » (icône étagère) entre Ma classe et Mes cahiers. Mes cahiers prend une icône de cahiers.
- **Ouverture sur le niveau de l'élève** (le même que pour SenIA ; s'il est inconnu, il est demandé une fois). Le menu du niveau permet de voir les autres niveaux. Puis viennent les puces de matières, le filtre par type, et les cartes (type, titre, matière, source, nombre de pages, taille).
- **Documents payants** : jamais affichés.
- **Fiche d'un document** : titre, type, matière, niveaux, source, licence (en clair), pages, taille, bouton « Télécharger dans mes cahiers ».
- **Téléchargement** : on choisit « Nouveau cahier » (par défaut) ou « Ajouter à un cahier existant ».
  - Le nouveau cahier prend la couverture de la matière et se range dans le dossier de cette matière s'il existe.
  - L'ajout à un cahier existant crée un nouvel intercalaire au nom du document.
  - Une barre de progression s'affiche pendant le téléchargement et la conversion.
  - Le cahier garde `origine: { bibliothequeId, titre, source, licence }`, visible dans ses informations.
- **Catalogue** : il est chargé depuis l'URL de GitHub Pages et gardé en cache (`senote-bibliotheque-catalogue`), ce qui permet de parcourir la Bibliothèque hors ligne. Sans réseau, le téléchargement l'indique gentiment.
