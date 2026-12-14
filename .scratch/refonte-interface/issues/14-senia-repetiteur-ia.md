# SenIA, le répétiteur IA de SeNote

Status: in-progress (séance de questions faite, voir `.scratch/senia/`)
Priorité : file de travail n° 2 (demande du 2026-12-14)

L'élève écrit dans un chatbot. Chaque requête part avec une consigne cachée qui oblige l'IA à jouer le rôle d'un répétiteur, jamais d'une machine à réponses :
- elle ne donne jamais la réponse directement et ne fait jamais le devoir à la place de l'élève ;
- elle explique la méthode, pose des questions qui guident, donne des indices de plus en plus précis et encourage l'élève à essayer lui-même ;
- si l'élève insiste ou cherche à la contourner, elle refuse poliment et revient au guidage.

Une séance de questions doit avoir lieu avant de coder, une question à la fois. Points à trancher :
- le fournisseur d'IA ;
- où vit la clé API (jamais dans l'application ; piste : passer par le serveur JokkoNote) ;
- le coût par élève ;
- où le chatbot s'ouvre dans l'interface ;
- si SenIA voit la page en cours ou seulement le message ;
- les langues ;
- les garde-fous pour les élèves jeunes.
