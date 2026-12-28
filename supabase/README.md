# Supabase : SQL et fonctions

Ordre d'exécution (SQL Editor) : `fix-premium-until.sql` (seulement si la table `profiles` existe déjà avec l'ancienne colonne `plan_expires_at`), puis `profiles.sql`, puis `payments.sql`, puis `senia.sql`. Tous sont rejouables.

## Rôles, enseignants et classes (`roles.sql`)

À exécuter après `profiles.sql`, puis redéployer `senia-chat` (il lit le niveau imposé par la classe).
SeNote n'a que deux rôles, élève et autre. L'accès enseignant se demande dans JokooNote (`ask_teacher`, table `teacher_asks`),
sans lien avec le rôle SeNote ; l'administrateur valide dans JokooNote (rubrique Administration), ou dans le SQL Editor :

```sql
select * from public.teacher_requests();
select public.approve_teacher('prof@exemple.sn');   -- retirer : select public.revoke_teacher('…');
```

**Demandes d'adhésion (2.25)** : le code de classe crée une demande ; seul `teacher_decide_join` fait un membre.
Mise à jour d'une base existante : rejouer `roles.sql`, `push.sql`, puis `notify.sql`, **avant** de déployer les
applications. Les membres déjà inscrits le restent.

**Accès enseignant à part (2.26)** : rejouer `roles.sql`, `notify.sql`, `devoirs.sql`, puis `admin.sql`. L'ancien rôle « enseignant »
devient une demande (la validation est gardée) et le compte passe à « autre ». Les versions déjà ouvertes continuent de marcher.

Authentication → URL Configuration → Redirect URLs doit aussi contenir
`https://latsoukb.github.io/SeNote/` (édition école web) et `https://latsoukb.github.io/JokkoNote/`.

## Paiement GeniusPay (`create-payment`, `verify-payment`, `webhook-paiement`)

SQL : `payments.sql` puis `geniuspay.sql`. Doc fournisseur : https://v4.geniuspay.ci/doc

```bash
supabase functions deploy create-payment
supabase functions deploy verify-payment
supabase functions deploy webhook-paiement --no-verify-jwt   # la signature fait foi
```

Secrets, à saisir dans le tableau de bord (Edge Functions → Secrets), jamais dans le code :

| Nom | Rôle |
| --- | --- |
| `GENIUSPAY_API_KEY`, `GENIUSPAY_API_SECRET` | clés sandbox : `sk_sandbox_…` (publique) / `ss_sandbox_…` (secrète) au tableau de bord |
| `GENIUSPAY_WEBHOOK_SECRET` | `whsec_…`, donné à la création du webhook |
| `GENIUSPAY_TEST_EMAILS` | en sandbox, seuls ces comptes peuvent payer (séparés par des virgules) |
| `APP_URL` | adresse web de SeNote, pour le retour après paiement (facultatif) |
| `GENIUSPAY_ALLOW_LIVE` | `true` seulement au passage en production ; sans lui les clés live sont refusées |

Webhook : `https://<projet>.supabase.co/functions/v1/webhook-paiement`, événements `payment.success`,
`payment.failed`, `payment.cancelled`, `payment.expired`, `payment.refunded`.

Tests : `cd supabase/tests && npm install && npm test`.

Avant le live, retirer le Premium obtenu en sandbox (paiements `environment = 'sandbox'`) :

```sql
update public.profiles set plan = 'free', premium_until = null
 where id in (select user_id from public.payments where environment = 'sandbox' and status <> 'pending');
```

## Règles appliquées

- Montant décidé par le serveur selon le plan ; l'app n'envoie qu'un nom d'offre.
- Premium seulement si GeniusPay, interrogé par le serveur, répond `completed` au bon montant.
- Mensuel / annuel : +1 mois / +1 an à partir de la fin actuelle si l'abonnement est encore actif, sinon à partir de maintenant.
- À vie : `plan = lifetime`, sans expiration, jamais rétrogradé.
- Un événement rejoué ne fait rien. Échec, annulation, expiration et remboursement sont consignés dans
  `payments` (`provider_status`) ; un remboursement ne retire pas le Premium automatiquement.

## Offres et couronnes

Les trois offres donnent les mêmes avantages ; seules la durée et la couronne changent (bronze, argent, or).
SQL à exécuter (ou rejouer) : `payments.sql` (passage mensuel → annuel), puis `premium-tiers.sql` (couronnes entre
amis, après `friends.sql`).

## SeNia grand public (`functions/senia-chat`)

```bash
supabase functions deploy senia-chat
supabase secrets set GROQ_API_KEY=… GEMINI_API_KEY=… CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… OPENROUTER_API_KEY=…   # serveur uniquement
```

SeNia essaie les fournisseurs gratuits dans l'ordre, une fois chacun par message. Tout échec avant le premier mot (429,
panne, réponse vide, 20 s sans rien) passe au suivant. S'il n'en reste aucun : message rendu et `503 {"error":"saturated"}` ;
l'app bascule alors sur la clé personnelle si elle existe. Seuls les 6 derniers messages sont transmis.

Réglages (secrets, pris en compte sans republier l'app) :

| Secret | Rôle | Défaut |
| --- | --- | --- |
| `SENIA_PROVIDERS` | ordre et activation (un nom retiré = désactivé) | `groq,gemini,cloudflare,openrouter` |
| `GROQ_MODEL` / `GROQ_VISION_MODEL` | modèles Groq | `openai/gpt-oss-120b` / `qwen/qwen3.8-27b` |
| `GEMINI_MODEL` | | `gemini-3.5-flash-lite` |
| `CLOUDFLARE_MODEL` / `CLOUDFLARE_VISION_MODEL` | | `@cf/google/gemma-4-26b-a4b-it` |
| `OPENROUTER_MODEL` / `OPENROUTER_VISION_MODEL` | | `openrouter/free` |
| `OPENROUTER_DATA_COLLECTION` | `deny` : hébergeurs qui ne conservent pas les messages ; `allow` sinon | `deny` |

Un fournisseur sans clé est ignoré. Si un ancien secret `GROQ_MODEL=llama-3.3-70b-versatile` existe, supprime-le :
Groq a retiré ce modèle du palier gratuit le 16 août 2026.
Journaux (Edge Functions → senia-chat → Logs) : `réponse par <fournisseur>` ou `<fournisseur> indisponible : …`, sans clé.

Données : le palier gratuit de Gemini autorise Google à réutiliser et faire relire les messages, et ses conditions
interdisent ce palier pour des utilisateurs de l'EEE, de Suisse ou du Royaume-Uni (retirer `gemini` si l'app y est ouverte).

Quota (défini dans `senia.sql`, fonction `senia_daily_limit`) : 20 messages par jour en gratuit, 100 pour un compte
Premium actif ou à vie. Le jour est en UTC (heure de Dakar). Aucune conversation n'est stockée côté serveur.
Avec sa propre clé (Réglages → Connecte Gemini), l'app passe d'abord par la fonction ; la clé ne sert qu'en secours
(saturation, quota atteint, panne) et ne quitte jamais l'appareil.
Tests : `node --test supabase/functions/senia-chat/*.test.ts` ; côté app : `CI=true npx craco test --watchAll=false`.

Noms des fonctions SQL attendues par `senia-chat` (définies dans `senia.sql`, rien d'autre) :
`consume_senia_message(uuid)`, `refund_senia_message(uuid)`, `senia_daily_limit(uuid)` et, pour l'app, `senia_quota()`.
Un 500 « consume_senia_message a échoué » dans les journaux (`PGRST202`, « function not found ») signifie que `senia.sql` n'a pas été exécuté tel quel.

## SeNia voix (`functions/senia-transcribe`, `senia-voice.sql`)

Voix → texte pour les comptes Premium, via Groq Whisper (`whisper-large-v3-turbo`, modèle « production » de Groq ; surchargeable avec `GROQ_WHISPER_MODEL`). Même secret `GROQ_API_KEY` que `senia-chat`, aucun nouveau secret.

1. SQL Editor : exécuter `supabase/senia-voice.sql` (après `profiles.sql` et `senia.sql`). Il crée `senia_voice_usage`, `senia_is_premium`, `consume_senia_voice` (40 par jour) et `refund_senia_voice`.
2. Déployer : `supabase functions deploy senia-transcribe --project-ref yftgvqbqrflqcikmotcm`
3. Redéployer aussi `senia-chat` (il accepte maintenant plusieurs images et des documents).

Le statut Premium est vérifié côté serveur (403 `premium_required` pour un compte gratuit) ; l'app ne fait que refléter cette décision. L'audio n'est jamais stocké. Limites : 10 Mo par fichier, 2 minutes par enregistrement, 3 pièces jointes, 30 000 caractères lus par document.

## Cahiers sur Google Drive (`google-drive-auth`)

Édition publique. Les cahiers, images et PDF vont sur le Google Drive de l'utilisateur ; Supabase garde le compte, Premium, les amis et la messagerie. **À faire avant de redéployer le site public**, sinon « Connecter Google Drive » répond « pas encore activée » et les cahiers restent sur chaque appareil.

1. Google Cloud (le même projet que la connexion Google) : activer **Google Drive API** ; écran de consentement : ajouter la portée `.../auth/drive.file` (non sensible, pas de vérification) et **publier l'application** (en mode « Test », Google coupe l'accès au bout de 7 jours).
2. Client OAuth **Application Web** (celui de Supabase Auth convient) → URI de redirection autorisée : `https://yftgvqbqrflqcikmotcm.supabase.co/functions/v1/google-drive-auth`
3. Secrets et déploiement :
   ```bash
   supabase secrets set GOOGLE_DRIVE_CLIENT_ID=… GOOGLE_DRIVE_CLIENT_SECRET=… --project-ref yftgvqbqrflqcikmotcm
   supabase functions deploy google-drive-auth --no-verify-jwt --project-ref yftgvqbqrflqcikmotcm
   ```
   `DRIVE_RETURN_URLS` (facultatif) : adresses de retour autorisées, séparées par des virgules. Défaut : `senote://drive-callback,https://senote-20v.pages.dev/,http://localhost:3000/`.
4. Vérifier : `curl "https://yftgvqbqrflqcikmotcm.supabase.co/functions/v1/google-drive-auth?config=1"` renvoie `clientId`.
5. Plus tard, une fois les utilisateurs migrés : `notebooks-retrait.sql`.

## Ancienne synchronisation (`notebooks.sql`), lue pour la migration

L'application n'écrit plus dans ces tables : elle les lit pour copier les cahiers existants sur Drive.

`notebooks.sql` (tables `notebooks`, `folders`, stockage `senote-images`) n'est à exécuter que (ou l’a déjà été sur le projet actuel). RLS activée et forcée : chacun ne lit que ses lignes. La Corbeille des pages n'a jamais été synchronisée.

### Drive de l'édition école

La même fonction échange les jetons de l'école : `POST …/google-drive-auth?school=1`, avec le client Google déjà utilisé par
les tablettes (en changer ferait perdre l'accès à leurs fichiers). Un seul secret à poser :
`bash scripts/poser-secret-drive.sh ecole`. `GET …?school=1` répond `{"ok":true}` quand tout est prêt.

## Amis, messagerie et partage (`friends.sql`)

1. SQL Editor : exécuter `supabase/friends.sql` en entier (rejouable, après `notebooks.sql`). Il crée `public_profiles` (nom, photo, code d'ami — jamais l'e-mail), `friendships`, `blocks`, `reports`, `messages`, `shares`, les fonctions d'écriture (`send_request`, `respond_request`, `send_message`, `send_share`, `respond_share`, `block_user`, `report_user`…) et le stockage privé `shared-notebooks`.
2. Aucune écriture directe n'est possible depuis l'app : tout passe par des fonctions qui lisent l'identité dans `auth.uid()` et vérifient l'amitié, les blocages et les plafonds (200 amis, 30 messages/min, 20 partages en attente, 25 Mo par fichier, 10 recherches/min).
3. Temps réel : le script ajoute `messages`, `friendships` et `shares` à la publication `supabase_realtime`. Vérifie dans Database → Replication que Realtime est actif ; sans lui, l'app se met à jour à l'ouverture et chaque minute.
4. Les signalements (`reports`) ne sont lisibles que par toi, dans le tableau de bord (rôle `service_role`) : `select * from public.reports order by created_at desc;`.
5. Les fichiers partagés sont supprimés du stockage quand le destinataire accepte ou refuse, et par l'expéditeur au démarrage suivant pour les partages périmés (30 jours).

## Cahiers partagés en temps réel (`collab.sql`)

1. SQL Editor : exécuter `supabase/collab.sql` en entier (rejouable, **après `friends.sql`** : il s'appuie sur ses fonctions d'amitié). Il crée `collab_notebooks`, `collab_members`, `collab_invites`, `collab_elements`, les fonctions `collab_*` et le stockage privé `collab-files`.
2. Un cahier partagé est stocké **élément par élément** (une ligne par section, page, trait, texte, instrument) avec un numéro de séquence serveur. Aucune écriture directe : tout passe par `collab_push`, qui lit l'identité dans `auth.uid()` et vérifie le rôle (`owner`, `editor`, `viewer`) **à chaque appel** — une révocation est donc immédiate. Rien n'est jamais supprimé réellement (marque `deleted`).
3. Règles de fusion côté serveur : un trait ne peut pas entrer en conflit (ajout ou effacement) ; une modification l'emporte sur une suppression concurrente ; deux modifications simultanées d'un même texte → le serveur garde la première, l'appareil retardataire garde la sienne comme copie décalée (rien n'est perdu).
4. Realtime : les tables `collab_*` sont ajoutées à la publication `supabase_realtime` (vérifier Database → Replication). La présence (« qui est dans le cahier ») utilise un canal **privé** `collab:<id du cahier>` : vérifier dans Realtime → Settings que « Allow public access » est **désactivé** ; les politiques sur `realtime.messages` du script réservent ces canaux aux membres. Tous les canaux de l'app sont privés (`collab:`, `collab-feed:`, `friends:`) : un nouveau canal a besoin de sa politique de lecture.
5. Limites : 8 membres par cahier, 50 cahiers partagés par propriétaire, 60 000 éléments par cahier, 500 éléments et 4 Mo par envoi.

## Invitations, envois et rappels (`notify.sql`)

Après `friends.sql`, `collab.sql` et `push.sql` : exécuter `notify.sql` (active `pg_cron`, gratuit ; rejouable), puis
redéployer `push-message`. Les déclencheurs écrivent dans `push_outbox`, la tâche `senote-planning` y ajoute chaque
minute les rappels dus (`planning_reminders`, un jeu par appareil abonné).

## Notifications des messages (`push.sql`, `functions/push-message`)

Édition publique sur le web seulement. Web Push, gratuit. Après `friends.sql` :

1. Clés VAPID (une seule fois) : secrets `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY`. La clé publique est aussi dans
   `frontend/src/lib/push/push.js`. Changer de clés oblige chaque appareil à se réabonner.
2. `supabase functions deploy push-message --no-verify-jwt` (la base l'appelle sans session ; elle ne reçoit qu'un
   identifiant de message, qui ne donne qu'une notification).
3. Exécuter `push.sql` (active `pg_net`, gratuit ; l'adresse de la fonction y est écrite).

## Devoirs de classe (`devoirs.sql`)

À exécuter après `roles.sql` et `notify.sql`, **avant** de déployer le web. Crée les tables `devoirs` et `devoir_copies`
(fermées à l'application), le stockage privé `devoirs` (PDF, 20 Mo par fichier) et la tâche `senote-devoirs`
(rappel la veille). Rien à redéployer côté fonctions.

« Supprimer » une classe l'archive (`school_classes.archived_at`) : élèves, devoirs, copies et notes restent, et
`teacher_restore_class` la rétablit. La base refuse d'effacer une classe qui a des devoirs. Après une mise à jour :
rejouer `roles.sql`, puis `devoirs.sql`.

« Supprimer » un devoir l'archive aussi (`devoirs.archived_at`) : copies, notes et fichiers restent, `devoir_restore`
le rétablit. Supprimer le compte d'un professeur archive ses classes ; les élèves gardent leurs copies et leurs notes.
Le bureau du professeur est dans JokooNote.

Destinataires : `devoir_create(…, p_students)` donne le devoir à des élèves choisis (`devoir_targets`) ; sans ce
paramètre, à toute la classe. Un élève non choisi ne voit ni le devoir, ni son sujet, ni sa notification.

## La classe en direct (`direct.sql`)

À exécuter après `collab.sql`, `roles.sql`, `devoirs.sql` et `messages.sql`. Un compteur par compte (`class_signals`) change
quand un devoir, une copie, une note, une demande ou un message le concerne ; l'application relit alors ses listes. Aucun
contenu scolaire n'y passe. Sans ce fichier, les applications relisent chaque minute, comme avant.

## Mise à jour du 27 décembre 2026 (destinataires, messages aux comptes, direct, note vérifiée)

Dans l'ordre : `messages.sql`, `devoirs.sql`, `library.sql` (si installé), `admin.sql`, `direct.sql` ; puis
`supabase functions deploy correction-assist` ; puis SeNote et JokooNote. Les anciennes applications continuent de marcher
avec la nouvelle base, et les nouvelles avec l'ancienne base (devoir ou message à des élèves choisis : refusé avec une phrase).

## École, emploi du temps et tablettes (`ecole.sql`)

À exécuter après `profiles.sql`, `roles.sql`, `classes.sql`, `admin.sql` et `direct.sql` ; rejouable, n'ajoute que des tables et une
colonne (`school_classes.group_id`). Toutes les tables sont fermées : on passe par les fonctions. L'administration d'une école
demande l'accès dans JokooNote, l'administrateur de SeNote valide. `my_timetable` donne à l'élève l'horaire des classes où un
enseignant l'a accepté. L'école accepte
chaque enseignant (`school_teachers`) : sans accord, aucun horaire ne descend.
Puis `supabase functions deploy google-drive-auth --no-verify-jwt` : le site de l'école est une adresse de retour de Drive.
Sans ce fichier, les applications marchent comme avant, sans horaire ni blocage.

## Premium des tablettes (`tablettes.sql`, `functions/tablet`)

À exécuter après `ecole.sql`, puis `supabase functions deploy tablet --no-verify-jwt` : la tablette prouve son identité par sa puce,
sans compte. `trust.ts` contient les racines de Google et l'empreinte de signature de l'APK (la même que
`frontend/android/signature-sha256.txt`) : si la clé change, redéployer. Seule la fonction peut enregistrer une tablette ; seul
l'administrateur peut créer, remplacer, arrêter, rétablir ou libérer.

Puis désigner UNE fois le compte Google dédié qui déverrouille une tablette remise à zéro (déjà administrateur ; l'adresse n'est
jamais écrite dans le dépôt). Sans lui, aucune protection n'est posée ; les autres administrateurs n'ouvrent rien :

```sql
select public.set_rescue_admin('adresse-du-compte-dedie');
```

**Mise à jour 2.30** (nom choisi partout, compte de secours unique) : rejouer dans l'ordre `roles.sql`, `messages.sql`, `admin.sql`,
`chat.sql`, `tablettes.sql`, puis `set_rescue_admin`, **avant** de publier le web. Rien n'est effacé.

## Administration (`admin.sql`)

À exécuter après `friends.sql`, `notify.sql`, `roles.sql` et `devoirs.sql` (`library.sql` facultatif). Puis, une fois,
dans le SQL Editor, désigner l'administrateur (l'adresse n'est jamais écrite dans le dépôt) :

```sql
select public.set_admin('adresse-du-compte-google');
```

Dans JokooNote, la rubrique « Administration » (demandes, enseignants, classes) apparaît alors pour ce seul compte ; dans SeNote,
« Signalements » (documents et comptes). La base refuse tout autre compte. Les notifications de nouvelle demande arrivent dans
JokooNote, une fois activées dans Profil.

## Pré-correction SeNia (`functions/correction-assist`)

`supabase functions deploy correction-assist` (mêmes secrets que `senia-chat`). Réservée au professeur validé,
propriétaire du devoir ; n'écrit ni note ni remarque ; chaque aide compte comme un message SeNia (même compteur : 20 par jour, 100 en Premium ; exécuter `senia.sql` avant `devoirs.sql`). Gemini gratuit est écarté par défaut pour les
copies ; `CORRECTION_PROVIDERS` change la liste (`groq,cloudflare,openrouter`).

Le sujet est lu en image avec la copie. La note est la somme des points, calculée par le code, et seulement si chaque réponse a
été lue et si le barème (sujet, consignes ou champ « Barème ») est complet ; sinon aucune note, et la raison est affichée. Les
mêmes règles sont dans JokooNote (`frontend/src/lib/correctionPrompt.js`) pour la clé Gemini : à changer ensemble.

## Messagerie : nom affiché, présence, accusés, groupes, photos, vocaux, réponses, suppression, recherche (`chat.sql`)

À exécuter après `friends.sql`, `push.sql`, `notify.sql`, `roles.sql` et `devoirs.sql`, **avant** de déployer les
applications. Aucune fonction à redéployer : les notifications de groupe passent par `push_outbox` et `push-message`.

Photos et vocaux : seau privé `chat-media` (4 Mo par fichier, 60 par jour et par personne), lisible par ceux qui lisent le
message. L'app de l'expéditeur efface les siens après 90 jours ou à la suppression du message.

## Classes JokooNote : école, matière, classe, code unique (`classes.sql`)

À exécuter après `roles.sql` et `messages.sql`, avant de publier JokooNote. Les classes existantes ne changent pas.

## Messages JokooNote → élèves (`messages.sql`, `functions/jokko-login`)

Un élève accepté dans la classe lit les messages avec son compte (`my_class_messages`), sans tablette inscrite.
`jokko_send_to` écrit à des comptes choisis.

À exécuter après `roles.sql`, **avant** de déployer les applications. Les tables `jokko_*` sont fermées : les tablettes
(sans compte) et les enseignants passent par des fonctions qui vérifient leur identifiant ou leur compte.
« Supprimer » un message le retire de l'affichage sans l'effacer. Les fichiers joints sont gardés dans la base (500 Mo
en offre gratuite).

`supabase functions deploy jokko-login --no-verify-jwt` : seulement pour les anciens comptes à identifiant.

Reprendre les données de l'ancien serveur : `scripts/reprendre-anciens-messages.mjs` dans le dépôt JokkoNote.
