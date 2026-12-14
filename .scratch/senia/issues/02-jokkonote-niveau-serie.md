# JokkoNote : niveau et série d'une classe

Status: needs-triage
Dépôt : `latsoukb/JokkoNote`. Décision 2 de `../decisions.md`.

- Ajouter les champs « niveau » (6ᵉ à Tle) et « série » (lycée) à la création et à la modification d'une classe.
- Transmettre le niveau et la série à SeNote dans `GET /students/:id/inbox`. Un élève inscrit dans plusieurs classes prend le niveau le plus élevé.
- Dans SeNote, préférer ce niveau à celui que l'élève a choisi lui-même.
