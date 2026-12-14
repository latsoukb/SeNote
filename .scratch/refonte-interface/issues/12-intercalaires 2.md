# Afficher les Intercalaires

Status: needs-triage
Type: après la refonte (hors périmètre, voir `../spec.md` section 1)

Le modèle prévoit déjà des Intercalaires (`sections`, avec `addSection`, `updateSection` et `deleteSection` dans `NotesContext`), mais l'éditeur n'affiche que `sections[0]`. Il faut concevoir leur affichage dans le panneau des pages, sans les confondre avec les Onglets (voir `CONTEXT.md`). Renommer `sections` dans le code reste un choix à faire.
