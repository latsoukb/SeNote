# Publicités (édition publique, Android)

Interstitiel Google AdMob à l'ouverture, **comptes gratuits seulement**. L'édition école n'en montre jamais :
le code d'affichage est retiré du paquet à la compilation (`REACT_APP_EDITION`).

## Règles (`frontend/src/lib/ads/policy.js`, testées)
- Jamais pour un Premium, ni tant que le statut Premium n'est pas connu (cache ou serveur, jamais un défaut).
- Une seule par ouverture (lancement ou retour au premier plan), seulement si l'app n'a pas été utilisée depuis 30 minutes.
- Jamais à la première utilisation de l'appareil.
- Seulement sur la Bibliothèque : pas dans un cahier, pas dans SeNia. Si un dialogue est ouvert, on attend ; au bout de 10 s on renonce.

## Identifiants (variables d'environnement)
- `REACT_APP_ADMOB_INTERSTITIAL_ID` : unité interstitielle (vide = identifiant de test de Google).
- `ADMOB_APP_ID` : identifiant d'application, lu par Gradle à la construction de l'APK (vide = identifiant de test).
  Les identifiants de test n'affichent aucune vraie pub et ne rapportent rien.

## Construire l'APK avec la publicité
```
cd frontend
npm run build:public            # ou build:school pour l'APK école
npx cap sync android
# puis construire l'APK avec Android Studio / Gradle ; en production :
ADMOB_APP_ID=ca-app-pub-XXXX~YYYY REACT_APP_ADMOB_INTERSTITIAL_ID=ca-app-pub-XXXX/ZZZZ ...
```
Le SDK AdMob est présent dans les deux APK (le manifeste doit déclarer l'identifiant d'application), mais il n'est
initialisé et n'affiche quelque chose qu'en édition publique.
