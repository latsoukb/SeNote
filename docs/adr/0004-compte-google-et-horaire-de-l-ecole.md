# Compte Google partout, blocage selon l'horaire de l'école

Statut : accepté (décision de Lat, décembre 2026). Le point sur le Premium est remplacé par l'ADR 0005.

## Contexte

Les tablettes d'école s'ouvraient avec un code par tablette et un mot de passe technicien. Le verrou était permanent. Les cahiers d'une tablette ne suivaient pas l'élève sur un autre appareil.

## Décision

- L'élève se connecte avec Google dans les deux éditions. Le code de tablette et le mot de passe technicien n'existent plus. Le seul code est celui de la classe, et l'enseignant accepte chaque demande.
- Les cahiers de l'édition école vont sur le Drive de l'élève, comme dans l'édition publique (ADR 0003). L'ancienne sauvegarde Drive de l'école continue seulement tant que la nouvelle n'est pas connectée.
- SeNote est propriétaire de l'appareil (Device Owner), installée par un QR. Elle bloque la tablette du premier au dernier cours, pauses comprises, selon l'horaire mis par l'école dans JokooNote et gardé sur la tablette.
- L'heure du serveur, prolongée par l'horloge de la puce, sert de référence. Une horloge reculée ne libère pas la tablette.
- Le Premium à vie est donné par la base au premier compte Google connecté sur une tablette d'un lot. L'APK ne contient aucun droit.

## Conséquences

- L'édition école n'est plus illimitée par elle-même : un compte gratuit y a les limites du compte gratuit.
- Sans horaire, ou sans Device Owner, la tablette reste libre : mieux vaut une tablette libre qu'un élève enfermé.
- Un horaire que le serveur n'a pas confirmé depuis 60 jours ne bloque plus.
- Une remise à zéro par les boutons de la tablette reste possible : Android ne permet pas de l'empêcher.
- Google doit approuver SeNote comme outil de gestion avant que le QR marche sur les tablettes certifiées.
- La messagerie garde ses fonctions pour les anciens identifiants d'appareil : aucune donnée n'est effacée.
