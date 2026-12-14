# SenIA : interface avec réponses simulées

Status: ready-for-agent
Spec : `../spec.md`, sections 2, 3, 4, 6 et 8

## À faire
- **Interface d'accès** `lib/senia/` : une fonction d'envoi unique, branchée sur le module de démonstration (`demoProvider.js`).
- **Stockage des conversations** sur la tablette (`senote-senia-v1`), au plus 30 conversations.
- **Panneau de conversation**, partagé entre l'écran d'écriture et la bibliothèque :
  - bulles, réponse qui s'écrit progressivement, indicateur « SenIA réfléchit… » ;
  - étiquette « Démonstration » ;
  - compteur de quota.
- **Écran d'écriture** :
  - un bouton dans la zone d'actions ;
  - un panneau flottant à droite en paysage, qui monte du bas en portrait, et se ferme au doigt ;
  - le bouton « Joindre ma page », avec un aperçu retirable.
- **Bibliothèque** : une rubrique « SenIA » dans Ma classe, avec la liste des conversations, « Nouvelle conversation » et l'effacement avec Annuler.
- **Niveau et série** : demandés une seule fois à la première ouverture, et modifiables dans une rubrique « SenIA » des Réglages.

## Critères de validation
- Chaque scénario de démonstration se déclenche : question qui guide, indices 1 à 3, refus de contournement, hors sujet, détresse, page jointe, fin de quota.
- La conversation est la même depuis l'écran d'écriture et depuis la bibliothèque.
- Captures en 1280×800 et 800×1280, en clair et en sombre.
