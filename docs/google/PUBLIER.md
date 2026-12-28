# Publier l'application Google (édition publique)

Pour les tablettes gérées (QR), voir `APPROBATION-TABLETTES.md`. La connexion Google passe par le navigateur : la nouvelle clé de
signature ne change rien dans Google Cloud Console.

À faire à la main dans [Google Cloud Console](https://console.cloud.google.com), projet du client OAuth qui commence par `261072208915`.

1. **Google Auth Platform → Branding**
   - Nom : `SeNote` ; e-mail d'assistance : le tien (ou une adresse dédiée) ; logo : `docs/google/logo-120.png`
   - Page d'accueil : `https://senote-20v.pages.dev/a-propos.html`
   - Confidentialité : `https://senote-20v.pages.dev/confidentialite.html`
   - Conditions : `https://senote-20v.pages.dev/conditions.html`
   - Domaines autorisés : `senote-20v.pages.dev` et `yftgvqbqrflqcikmotcm.supabase.co`
2. **Data Access** : garder seulement `drive.file`, `openid`, `userinfo.email`, `userinfo.profile` (aucun n'est sensible).
3. **Audience** : type « External » → **Publish app**. Les testeurs ajoutés à la main ne servent alors plus.
4. Avec le logo, Google demande une **vérification de la marque** (Verification Center). Il faut prouver que
   `senote-20v.pages.dev` est à toi dans [Search Console](https://search.google.com/search-console)
   (propriété « préfixe d'URL », fichier HTML à mettre dans `frontend/public/`). Sans logo, rien à vérifier.
5. Essai : avec un compte Google qui n'a jamais été testeur, se connecter puis « Connecter Google Drive ».
