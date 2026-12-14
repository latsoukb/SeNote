# Lot 5 : Navigation entre les pages

Status: in-review
Blocked by: 03
Spec : `../spec.md`, section 5. ADR : `docs/adr/0001-tablette-une-page-a-la-fois.md`

## À faire
1. **Prototype jetable du geste pour tourner la page**, essayé sur une vraie tablette avec `scripts/share.sh`.
   - On y règle trois choses : le seuil de déclenchement, l'élan et la résistance au bord.
   - **L'utilisateur valide le prototype avant qu'on intègre le geste.**
2. **Panneau des pages flottant** :
   - il s'ouvre par-dessus la page, sans la pousser ;
   - on le ferme en le faisant glisser avec le doigt, et l'élan du geste décide s'il se ferme ;
   - miniatures sur 1 colonne en portrait, 2 en paysage, avec leur numéro ;
   - un appui long sur une miniature ouvre le menu : Insérer avant, Insérer après, Style (sauf pour les pages PDF), Supprimer avec Annuler.
3. **Tourner les pages sur la tablette** (`NativeSinglePageView`) :
   - une seule page est chargée à la fois ;
   - au doigt, la page suit le glissement ;
   - une image fixe de l'ancienne page s'affiche pendant la transition ;
   - après la dernière page, le geste ajoute une nouvelle page (si `autoAddPage` est activé) ;
   - quand la page est zoomée, il y a une résistance au bord avant de tourner ;
   - la pastille « 3 / 12 » s'affiche.
4. **Web** : le défilement continu est conservé, avec le nouveau style.

## Critères de validation
- Sur la tablette, on peut parcourir un cahier de 20 pages au doigt sans plantage, et la mémoire reste stable.
- Le stylet n'est jamais pris pour un geste de changement de page.
- Une animation lancée peut toujours être rattrapée en cours de route.

## Avancement (2026-12-14)

- **Fait** : étape 2 (panneau des pages flottant, menu par appui long, Annuler qui remet la page à sa place) et étape 4 (le web garde le défilement continu).
- **Fait** : étape 1, le prototype jetable, disponible à `/prototype-tourner-page` en développement seulement. Sa logique a été vérifiée dans Chrome : un glissement rapide tourne la page, un glissement lent revient en place, et la première page résiste.
- **Fait** : le prototype a été validé sur la tablette avec les valeurs par défaut, qui sont maintenant dans `PAGE_TURN` (`lib/motion.js`).
- **Fait** : étape 3, le geste est intégré dans `NativeSinglePageView`. Testé dans Chrome avec de vrais événements tactiles : glissement rapide, glissement lent, retour, résistance sur la page 1, ajout d'une page en fin de cahier, tirage au bord quand la page est zoomée, et stylet qui écrit sans tourner la page.
- **À vérifier sur la tablette** : la stabilité de la mémoire sur un cahier de 20 pages, qui fait partie des critères de validation.
