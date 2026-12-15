# Règles communes : rotation à deux doigts, angle affiché, gomme, menu

Status: ready-for-agent

Voir `spec.md`, section 1.

- Rotation à deux doigts avec aimantation et pastille d'angle, pour la règle et l'équerre actuelles.
- La gomme ne touche plus les instruments.
- Menu : Équerre 45°, Équerre 30°/60°, Compas, Rapporteur.
- Points d'accroche (`lib/geometrySnapPoints.js`), utilisés par les tickets 03 et 04.

**Critères** : la règle se comporte comme avant au bouton ; à deux doigts, l'angle s'aimante et s'affiche ; une gomme passée sur un instrument ne l'efface pas.
