# Bibliothèque (espace des documents) : décisions de la séance de questions

Ces décisions ont été prises question par question avec l'utilisateur, à partir du 2026-12-14. Ticket d'origine : `.scratch/refonte-interface/issues/16-espace-bibliotheque.md`.

**Constats dans le code** :
- Les PDF reçus (Communications) ne sont pas hébergés comme des fichiers : ils voyagent dans la base de JokkoNote (Supabase), encodés dans les messages.
- Un PDF importé devient des images de pages dans le cahier. Ces images comptent dans le plafond de 2 Mo de stockage sur la tablette (`checkPdfImportFits`).

1. **Vocabulaire** : l'écran des cahiers s'appelle désormais **Mes cahiers**. Le mot **Bibliothèque** désigne l'espace des documents : fascicules, livres, devoirs, annales et documents. Les définitions sont dans `CONTEXT.md`. Le bouton de retour de l'écran d'écriture et celui de la rangée des onglets s'appellent « Mes cahiers ». Leur icône (une étagère de livres) ira à la Bibliothèque quand l'espace sera construit, et Mes cahiers en prendra une autre.
2. **Qui publie** : l'utilisateur seul pour commencer. Les professeurs (depuis JokkoNote) viendront plus tard. Le modèle de données prévoit dès maintenant l'auteur de la publication (`publishedBy`) et la source.
3. **Hébergement** : un dépôt GitHub séparé, `latsoukb/SeNote-bibliotheque`, publié avec GitHub Pages. Il contient `catalogue.json` et les PDF.
   - Gratuit, et GitHub Pages autorise le téléchargement depuis une autre adresse (CORS).
   - Limites : environ 1 Go pour le site, 100 Mo par fichier, environ 100 Go de téléchargements par mois.
   - Chaque entrée du catalogue désigne son fichier par une URL. Un hébergement futur (par exemple Supabase, quand les professeurs publieront) ne changera pas l'application.
4. **Stockage des documents téléchargés** : les images de pages vont dans un stockage séparé sur la tablette (IndexedDB), hors des données des cahiers. Le cahier ne garde qu'une référence. Le plafond de 2 Mo reste réservé à l'écriture. Les PDF de Communications profitent du même changement. Les deux points suivants doivent aller chercher les images dans ce stockage :
   - la sauvegarde Google Drive ;
   - l'export PDF.
   Les anciennes pages avec image intégrée sont migrées. Voir l'ADR `docs/adr/0002-images-de-pages-hors-des-cahiers.md`. C'est un ticket à part, construit avant l'écran Bibliothèque.
5. **Droits** : aucun document n'entre sans **source** et **licence**, et c'est le catalogue lui-même qui le vérifie, avec un script de validation dans le dépôt `SeNote-bibliotheque`.
   - **Licences admises** : œuvre de l'auteur, autorisation écrite de l'ayant droit (on note où elle est conservée), licence libre (Creative Commons, avec la version), sujet officiel d'examen (avec une note pour vérifier les conditions de l'organisme).
   - **Côté élève** : l'application affiche la source et la licence de chaque document.
   - **`PUBLIER.md`** : il explique la règle et la procédure de retrait. On retire l'entrée, et le document disparaît au prochain chargement.
   - **Document payant** : un contrat avec l'éditeur reste obligatoire avant toute mise en ligne.
   - **Annales** : la republication libre des sujets officiels reste à vérifier auprès des organismes avant de publier en volume.
6. **Téléchargement** : le bouton demande « Nouveau cahier » (choisi par défaut) ou « Ajouter à un cahier existant ».
   - **Nouveau cahier** : il prend le titre du document, une couverture à la couleur de la matière, et se range dans le dossier de cette matière s'il existe.
   - **Cahier existant** : les pages s'ajoutent à la fin, dans un nouvel intercalaire qui porte le nom du document.
   - **Dans les deux cas** : le cahier garde le lien vers le document d'origine (source et licence), visible dans ses informations.
7. **Documents payants** : le champ `prix` (gratuit, ou payant avec un montant) existe dès maintenant. Les documents payants restent masqués dans l'application tant que le paiement n'existe pas, pour qu'aucun élève ne tombe sur une impasse.
8. **Parcours** : la Bibliothèque s'ouvre sur le niveau de l'élève (fixé dans JokkoNote, ou choisi une fois, le même que pour SenIA). Un menu permet de voir les autres niveaux. Les matières sont des filtres en puces (Toutes, Maths, Français…), avec un filtre par type (Fascicules, Livres, Devoirs, Annales, Documents). Les documents sont présentés en cartes : type, source, nombre de pages. La recherche viendra plus tard.
9. **Premiers documents** : des exemples écrits par Claude, sous licence « œuvre de l'auteur », avec la source « SeNote (exemple) », clairement marqués comme exemples. L'utilisateur autorise la création du dépôt **public** `latsoukb/SeNote-bibliotheque`, avec GitHub Pages activé.

**Réglés sans question (technique)** :
- le catalogue est gardé en cache sur la tablette, ce qui permet de parcourir la Bibliothèque hors ligne ; seul le téléchargement demande une connexion ;
- l'icône « étagère de livres » passe à la Bibliothèque, et Mes cahiers prend une autre icône.
