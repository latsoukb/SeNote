# Compas verrouillé : cercle en plusieurs gestes

Demande : après avoir posé la pointe et réglé le rayon, un bouton Verrouiller fige centre et rayon ; on trace ensuite le cercle en plusieurs gestes (un arc par geste, doigts levés et replacés entre deux), progression affichée, Terminer ou déverrouiller pour sortir.

Décisions (réponses du 15/12/2026) :
1. **Où tracer** : verrouillé, un doigt ou le stylet posé n'importe où sur la page trace sur le cercle (seul l'angle autour du centre compte). Le doigt ne fait plus défiler ni tourner la page ; le pincement à deux doigts zoome toujours (un second doigt annule l'arc en cours).
2. **Arcs** : chaque geste ajoute un arc tout de suite (annulable un par un). À Terminer, si les arcs couvrent les 360°, ils sont remplacés par un seul cercle parfait ; sinon ils restent tels quels.
3. **Cercle complet** : on reste verrouillé, la progression affiche « Cercle complet » ; on sort avec Terminer.
