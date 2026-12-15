# Originaux dans la sauvegarde Google Drive

Status: in-review

Voir `spec.md`, section 3. Dépend du ticket 01.

**Critères** : un original n'est envoyé qu'une fois ; sur un navigateur vierge, la restauration récupère les originaux, et l'export reste net.

**Fait (2026-12-15)** :
- **Envoi** : à chaque sauvegarde (`syncWorkspaceToDrive`), chaque original référencé et pas encore envoyé part dans `SeNote/sources/<id>.pdf`. Le dossier est repéré par sa propriété `senoteSources`, pas par son nom (pas de confusion avec un classeur nommé « sources »). L'identifiant Drive est mémorisé (préférence `senote_drive_source_map`) : les synchronisations suivantes n'envoient rien. Un original déjà présent sur Drive (autre tablette du même compte) n'est pas renvoyé.
- **Échec d'envoi** : il n'empêche pas l'envoi du fichier des cahiers ; on retente au cycle suivant.
- **Fichier des cahiers** : il ne garde que `pdfSource: { id, page }`, inchangé.
- **Restauration** : au démarrage, après la fusion avec Drive et l'affichage des cahiers, `restoreMissingPdfSources` télécharge en arrière-plan les originaux référencés mais absents de la tablette. Sur Android, le téléchargement passe par CapacitorHttp (base64), car `fetch` abîmerait le binaire. Un fichier qui ne commence pas par `%PDF-`, ou un original introuvable, est ignoré : la page garde ses images.
- **Vérifié en Node, avec un faux Drive** : 1ʳᵉ sauvegarde = dossier `sources` + 2 originaux ; 2ᵉ = seulement le fichier des cahiers ; tablette vierge = 2 originaux restaurés à l'octet près, une page sans original ignorée.
- **Non supprimés** : les originaux sur Drive restent quand plus aucune page ne les référence (la spec ne prévoit pas de ménage sur Drive).

**Reste à vérifier avec un vrai compte** : envoi depuis la tablette, puis restauration sur un navigateur vierge et export net.
