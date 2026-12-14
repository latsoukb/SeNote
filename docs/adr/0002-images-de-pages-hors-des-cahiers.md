# Les images de pages sont stockées hors des données des cahiers

Les cahiers d'un élève sont enregistrés dans `localStorage`, avec un plafond de 2 Mo pour l'ensemble. Jusqu'ici, un PDF importé (Communications) devenait des images de pages en JPEG, encodées dans ces mêmes données. Une page pèse de 100 à 200 Ko, donc 10 à 15 pages importées suffisaient à remplir tout l'espace. La Bibliothèque (téléchargement de fascicules, livres et annales dans les cahiers) rendait ce plafond bloquant.

Nous stockons désormais les images de pages dans un stockage séparé sur la tablette (IndexedDB). Une page ne garde qu'une référence à son image. Le plafond de 2 Mo reste réservé à l'écriture. Ce qui lit les images (affichage, miniatures, export PDF, sauvegarde Google Drive) passe par ce stockage. Les pages qui contiennent encore une image intégrée sont migrées.

## Options écartées

- **Garder les images dans les cahiers** : rien à construire, mais un ou deux sujets par élève au plus.
- **Annoter le PDF sans le copier, à partir d'un fichier mis en cache** : léger, mais le cahier dépendrait d'un cache que le système peut vider. Les pages s'afficheraient alors vides, ou hors ligne.

## Conséquences

- Une sauvegarde Google Drive doit contenir les images, pas seulement les références. Sinon, une restauration sur une autre tablette perdrait les fonds de page.
- Une image n'est supprimée que lorsque plus aucune page ne la référence, corbeille comprise.
