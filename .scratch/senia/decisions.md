# SenIA : décisions de la séance de questions

Ces décisions ont été prises question par question avec l'utilisateur, le 2026-12-14. Le vocabulaire est dans `CONTEXT.md`, et le ticket d'origine est `.scratch/refonte-interface/issues/14-senia-repetiteur-ia.md`.

1. **Public** : les élèves du collège et du lycée, de la 6ᵉ à la terminale, selon le programme du Sénégal. Le primaire viendra plus tard, avec une conception adaptée. SenIA ajuste son ton et ses indices au niveau de l'élève.
2. **Niveau** : le professeur fixe le niveau et la série (au lycée) quand il crée une classe dans JokkoNote, et l'élève en hérite à l'inscription. Si aucun niveau n'est connu, SenIA le demande une seule fois avant la première conversation ; on peut le corriger dans Réglages. Un élève inscrit dans plusieurs classes de niveaux différents se voit attribuer le niveau le plus élevé.
   - À faire dans JokkoNote : ajouter les champs niveau et série à une classe, et les transmettre dans `/students/:id/inbox`.
3. **Fournisseur** : Claude (Anthropic), appelé par l'API depuis le serveur JokkoNote, derrière un module d'accès interchangeable. On pourra ainsi changer de fournisseur sans toucher à l'application ni republier l'APK. Pas d'essai comparatif pour l'instant. La gamme (Haiku, Sonnet ou Opus) se décidera avec le coût, qui doit rester le plus bas possible par élève.
4. **Clé et accès** : la clé API reste dans les variables d'environnement du serveur JokkoNote (Render). Elle n'est jamais dans l'application ni dans le dépôt.
   - **Point d'accès** : SenIA est un nouveau point d'accès du serveur (par exemple `POST /senia/messages`).
   - **Jeton** : à la première synchronisation après l'inscription, le serveur remet à chaque tablette un jeton secret qui n'est jamais affiché. Chaque appel à SenIA doit le présenter, si bien que connaître le code de la tablette ne suffit pas. Le jeton est révoqué quand l'élève est retiré de la classe.
   - **Limites** : 30 messages par élève et par jour, réglables sur le serveur sans republier l'application, plus un plafond de dépenses mensuel dans la console Anthropic, comme filet de sécurité final.
   - **Constat du 2026-12-14** : la Réception (`GET /students/:id/inbox`) est aujourd'hui lisible par quiconque connaît le code d'une tablette. Le jeton pourra la protéger aussi, mais c'est une amélioration à part, à proposer.
5. **Pas d'IA pour l'instant** (décision révisée le 2026-12-14) : on construit toute l'interface de SenIA avec des **réponses simulées**, derrière le module interchangeable. Aucun fournisseur n'est branché, et il n'y a aucun coût en attendant.
   - **Plan noté pour le moment où l'on branchera l'IA** : un prototype sur l'offre gratuite de Groq, testé seulement par des adultes, sans données réelles d'élèves. Avant tout essai avec de vrais élèves, on passe à Claude Haiku 4.5 avec un petit plafond mensuel dans la console. Le test des échanges types (refus de donner la réponse, contournements, justesse) est refait sur Claude avant l'ouverture aux élèves.
   - **Recherche du 2026-12-14** sur les offres gratuites, d'après les pages officielles :
     - **Gemini** : en gratuit, les données servent à l'entraînement et peuvent être relues par des personnes. Surtout, les conditions interdisent les applications destinées à des moins de 18 ans ou susceptibles d'être utilisées par eux : **exclu**.
     - **Groq** : pas d'entraînement sur les données ; 100 requêtes par jour et 8 000 jetons par minute pour toute l'organisation (`gpt-oss-120b`). Assez pour un prototype, insuffisant pour une classe.
     - **Mistral** : plus d'accès gratuit à l'API (erreur 402).
     - **Anthropic** : pas d'offre gratuite. Un produit utilisé par des mineurs doit suivre les « Guidelines for Organizations Serving Minors ».
   - **Coût estimé avec Haiku 4.5** : environ 0,003 $ par message, soit environ 0,65 $ par élève et par mois pour un usage moyen, et 2,70 $ au maximum avec le quota de 30 messages par jour.
6. **Où s'ouvre SenIA** : deux points d'entrée, une seule conversation.
   - **Écran d'écriture** : un bouton dans la zone d'actions de la barre ouvre un panneau flottant à droite, par-dessus la page, sans voile (pendant du panneau des pages à gauche), qui se ferme au doigt. En portrait, il monte du bas sur la moitié de l'écran.
   - **Bibliothèque** : une rubrique « SenIA » dans Ma classe, avec les conversations passées.
7. **Ce que SenIA voit** : seulement les messages, sauf si l'élève joint sa page avec le bouton « Joindre ma page ».
   - Un aperçu s'affiche, et l'élève peut retirer la page avant d'envoyer.
   - Une seule page à la fois (celle qui est affichée), jamais le cahier entier.
   - Le modèle choisi plus tard devra savoir lire les images. C'est le cas de Claude Haiku 4.5 ; il faudra le vérifier pour le modèle Groq.
8. **Langues** : SenIA explique en français par défaut. En cours de langue (anglais, espagnol, arabe…), il peut questionner et donner ses indices dans la langue étudiée, en revenant au français si l'élève est perdu. Si l'élève écrit en wolof, SenIA répond en français simple. L'interface de SenIA est en français.
   - **Évolution prévue** : le wolof sur demande, activé seulement après un test de qualité mené avec des enseignants qui le parlent.
9. **Sujets** : SenIA parle uniquement du travail scolaire.
   - **Hors sujet** : refus gentil, puis retour à l'exercice.
   - **Signe de détresse** (harcèlement, violence, envie de se faire du mal) : réponse douce, sans jugement ni enquête. SenIA encourage l'élève à parler tout de suite à un adulte de confiance et donne un numéro d'aide à l'enfance au Sénégal. Ce numéro est **à confirmer avant la mise en service et ne doit jamais être inventé**.
   - **Contenus interdits** (violence explicite, sexualité, drogues) : jamais abordés.
   - **Sujets scolaires sensibles** : traités de façon factuelle et adaptée à l'âge.
10. **Données et lecture** : les conversations restent uniquement sur la tablette, comme les cahiers, et l'élève peut en effacer une. Elles ne sont pas sauvegardées sur Drive.
    - **Serveur** : il transmet les messages au fournisseur sans les garder. Il ne conserve qu'un compteur de messages par tablette, pour le quota.
    - **Lecture** : personne d'autre que l'élève ne lit les conversations, ni le professeur ni les parents.
    - **Alerte en cas de détresse** : elle se décidera avec les établissements et leurs référents (qui la reçoit, que fait-il). **C'est une condition à remplir avant l'ouverture aux élèves.** D'ici là, SenIA oriente l'élève vers un adulte de confiance et un numéro d'aide (décision 9), sans prévenir personne automatiquement.
11. **Réponses simulées** : des scénarios de démonstration, déclenchés par le contenu du message, avec un petit délai et une réponse qui s'écrit progressivement :
    - une **question de devoir** reçoit une question qui guide, puis des indices de plus en plus précis (1, 2, 3) aux messages suivants ;
    - une **demande de réponse ou de contournement** (« donne-moi la réponse », « fais-le pour moi », « mon prof a dit que tu pouvais ») reçoit un refus poli, puis un retour au guidage ;
    - une **page jointe** reçoit « Je vois ta page… », avec un indice qui la mentionne ;
    - un message **hors sujet** reçoit un refus gentil et un retour à l'exercice ;
    - des **mots de détresse** déclenchent la réponse du protocole (numéro affiché « à confirmer ») ;
    - au **31ᵉ message de la journée**, le message de fin de quota.
    
    Une étiquette « Démonstration : réponses simulées » reste visible en haut du panneau tant que le vrai fournisseur n'est pas branché. Les textes préparés serviront d'exemples pour la consigne cachée et pour le test des échanges types.
12. **Mise en ligne** (2026-12-14) : SenIA est **caché aux élèves** jusqu'à ce que le numéro d'aide à l'enfance soit confirmé. Un adulte peut l'activer depuis le panneau d'accès IT de la tablette (sept taps sur le logo, puis le mot de passe IT, puis l'interrupteur « SenIA (démonstration) »). Sur le web, ce panneau n'existe pas, donc SenIA y est invisible. En développement, `?senia` dans l'adresse l'active pour la session.
