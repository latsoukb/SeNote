# Images de pages hors des cahiers (IndexedDB)

Status: done

Voir `spec.md`, section 2, et l'ADR 0002.

**Critères** :
- Un PDF de Communications de 20 pages s'importe sans toucher au plafond de 2 Mo.
- Les anciennes pages avec image intégrée sont migrées sans perte.
- Les miniatures, l'export PDF et SenIA affichent les fonds.
- Une sauvegarde Drive restaurée sur un navigateur vierge retrouve les fonds.
- Le ménage ne supprime rien qui soit encore référencé.

**Vérifié dans Chrome** :
- une ancienne page à image intégrée est migrée, puis affichée dans l'écran d'écriture et dans les miniatures ;
- un PDF de 22 pages s'importe et les données des cahiers ne grossissent que de 3 Ko ;
- le ménage supprime une image orpheline et rien d'autre.

**Non vérifié en conditions réelles** : l'aller-retour par Google Drive (images incluses dans la sauvegarde, puis restaurées). Il faut un compte connecté pour le tester.
