# Les cahiers de l'édition publique sont sur le Google Drive de l'utilisateur

Pour ne plus payer leur stockage, les cahiers, images et PDF ne sont plus sur Supabase mais dans le Drive de chacun (portée `drive.file`, dossier « SeNote »). Supabase garde le compte, Premium, les amis, la messagerie.

Drive n'a pas d'écriture conditionnelle : on ne réécrit jamais un fichier de cahier. Chaque envoi crée une **révision** qui nomme ses ancêtres ; deux têtes signalent un conflit, résolu en « copie en conflit ». Le moteur (`lib/sync/engine.js`) est inchangé dans son principe : `lib/drive/repo.js` remplace le serveur.

## Ce qui reste sur Supabase, et pourquoi

- **Cahiers partagés en direct** (`collab_*`) : plusieurs comptes écrivent en même temps, les droits sont vérifiés à chaque écriture et les changements poussés en temps réel. `drive.file` ne permet ni cela ni de lire le fichier d'un autre compte sans sélection manuelle.
- **Envoi d'un cahier à un ami** (`shared-notebooks`) : fichier temporaire, supprimé après réponse (30 jours au plus).

## Conséquences

- Sans autorisation Drive, les cahiers restent sur le seul appareil (limite locale d'environ 2 Mo de cahiers, hors images).
- Effacer un fichier à la main dans Drive ne supprime rien sur les appareils : il est renvoyé.
- L'édition école est inchangée. _(Remplacé par l'ADR 0004 : elle utilise le même Drive.)_
