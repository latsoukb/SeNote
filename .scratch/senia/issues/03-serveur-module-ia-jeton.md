# Serveur JokkoNote : module d'IA interchangeable, jeton par tablette, quota

Status: needs-triage (après la démonstration ; aucun coût tant qu'il n'est pas fait)
Décisions 3, 4 et 5 de `../decisions.md`. Spec section 7.

- Créer `POST /senia/messages`, qui envoie la consigne cachée (spec section 5) et l'historique, plus l'image si l'élève a joint sa page.
- Écrire un module d'accès interchangeable : Groq gratuit pour le prototype adulte, puis Claude Haiku 4.5 (SDK `@anthropic-ai/sdk`). La consigne est mise en cache.
- Remettre un jeton secret à chaque tablette après l'inscription, et le révoquer quand l'élève est retiré de la classe.
- Appliquer le quota de 30 messages par jour par tablette, réglable sur le serveur, et fixer un plafond mensuel dans la console.
- Ne stocker aucune conversation sur le serveur : seulement un compteur par tablette.
