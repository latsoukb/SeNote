# Google Drive — tester sur Mac

Sync optionnelle vers votre Drive personnel (gratuit, 15 Go). Les cahiers restent toujours sauvegardés en local ; Drive = copie de secours dans le cloud.

---

## 1. Google Cloud (10 min, une seule fois)

1. Ouvrez [console.cloud.google.com](https://console.cloud.google.com)
2. Créez un projet **SeNote** (ou réutilisez un projet existant)
3. **APIs & Services → Library** → cherchez **Google Drive API** → **Activer**
4. **APIs & Services → OAuth consent screen**
   - Type : **External** (ou Internal si compte Google Workspace)
   - Nom de l'app : `SeNote`
   - Email de support : le vôtre
   - Scopes : ajoutez `.../auth/drive.file` (fichiers créés par l'app) et `.../auth/drive.appdata` (espace privé : sauvegarde complète, jamais visible)
   - Utilisateurs test : ajoutez **votre adresse Gmail** (obligatoire tant que l'app n'est pas publiée)
5. **APIs & Services → Credentials → Create credentials → OAuth client ID**
   - Type : **Application Web**
   - Nom : `SeNote Web (dev Mac)`
   - **Origines JavaScript autorisées** :
     ```
     http://localhost:3000
     ```
   - **Obligatoire pour le site en ligne** :
     ```
     https://latsoukb.github.io
     ```
   - **URI de redirection autorisées** (obligatoire) :
     ```
     https://latsoukb.github.io/SeNote/
     http://localhost:3000/
     https://localhost/
     ```
6. Copiez le **Client ID** (se termine par `.apps.googleusercontent.com`)

Le flux utilise **OAuth code + PKCE** (pas de popup `gsi/transform`). L’URI de redirection doit correspondre **exactement** à celle utilisée par l’app.

Le **client_secret** ne doit jamais être dans l’app : il est gardé par la fonction Supabase `google-drive-auth`, qui échange le code (`?school=1` pour l’édition école). Pour le poser ou le changer : `bash scripts/poser-secret-drive.sh ecole` (il ne s’affiche pas). Vérifier : `…/functions/v1/google-drive-auth?school=1` répond `{"ok":true}`. L’adresse est dans les deux workflows GitHub.

---

## 2. Activer Google Drive sur le site

Éditez `frontend/public/app-config.json` :

```json
{
  "googleWebClientId": "VOTRE_CLIENT_ID_WEB.apps.googleusercontent.com"
}
```

Puis `git push` sur `main`. Le Client ID OAuth est **public** (pas un mot de passe).

**Ou** ajoutez le secret GitHub `REACT_APP_GOOGLE_WEB_CLIENT_ID` (Settings → Secrets → Actions) : il sera injecté au déploiement sans modifier le dépôt.

```bash
gh secret set REACT_APP_GOOGLE_WEB_CLIENT_ID --body "VOTRE_CLIENT_ID_WEB.apps.googleusercontent.com"
```

---

## 3. Configurer SeNote (local)

Éditez `frontend/.env` :

```bash
REACT_APP_GOOGLE_WEB_CLIENT_ID=VOTRE_CLIENT_ID_WEB.apps.googleusercontent.com
```

Redémarrez le serveur de dev :

```bash
cd frontend
npm start
```

---

## 4. Connecter votre compte

1. Ouvrez http://localhost:3000
2. **Paramètres** (icône engrenage)
3. Section **Google Drive** → **Connecter Google Drive**
4. Choisissez votre compte Google → autoriser l'accès
5. Un dossier **SeNote** apparaît dans votre Drive : les mêmes dossiers que « Tous les cahiers », un PDF par cahier, rien d’autre

---

## 5. Vérifier que ça marche

- Créez un cahier, écrivez quelques traits
- Cliquez **Sync maintenant** dans les paramètres
- Sur [drive.google.com](https://drive.google.com) → dossier **SeNote** → vos dossiers et vos PDF (la sauvegarde complète est dans l’espace privé de l’app, invisible)
- Ouvrez SeNote dans un autre navigateur (ou videz le localStorage) → reconnectez Drive → vos cahiers reviennent

---

## Dépannage

| Erreur | Solution |
|--------|----------|
| `redirect_uri_mismatch` (APK) | Client **Application Web** → URI de redirection : `https://localhost/` (pas le client Android) |
| `redirect_uri_mismatch` (site) | Vérifiez `https://latsoukb.github.io/SeNote/` dans les URI de redirection |
| `access_denied` | Ajoutez votre Gmail dans « Utilisateurs test » de l'écran de consentement |
| Connexion indisponible | Renseigner `googleWebClientId` dans `frontend/public/app-config.json` puis redéployer |

---

## APK Android (tablette)

L’APK utilise le **même Client ID Web** que le site (`googleWebClientId`). La connexion passe par une **redirection OAuth** (comme le site) vers `https://localhost/` — ajoutez cette URI dans les **URI de redirection autorisées** du client Web (voir §1).

### Credentials Google Cloud (obligatoire pour l’APK)

En plus du client **Application Web**, créez un client **Android** :

1. **APIs & Services → Credentials → Create credentials → OAuth client ID**
2. Type : **Android**
3. Nom : `SeNote Tablet`
4. **Nom du package** : `com.senote.tablet`
5. **Empreinte SHA-1** (certificat release) :
   ```
   EA:C2:52:64:8D:12:03:EA:A4:CE:38:18:43:D7:B7:CA:4A:0A:66:B8
   ```
6. Créez le client (l’ID Android n’est pas copié dans l’app — Google lie package + SHA-1 au Client ID Web)

### Vérifier dans l’app

1. **Paramètres → Sauvegarde cloud**
2. Le bouton **Connecter Google Drive** doit apparaître (plus le message « non disponible »)
3. Connexion → **Chrome s’ouvre** (onglet Google) → retour automatique dans l’app → dossier **SeNote** sur Drive

Google bloque la connexion dans la WebView intégrée : l’APK ouvre donc un onglet Chrome (Custom Tab).

Si la connexion échoue avec `redirect_uri_mismatch` : ajoutez `https://localhost/` dans les URI de redirection du client Web OAuth.

---
| Popup bloquée | Autoriser les popups pour le site |
| Accès refusé | Ajouter le compte Google dans « Utilisateurs test » (Google Cloud) |
| Popup ne s’ouvre pas | Fermez les paramètres et réessayez ; autorisez les popups pour le site |
| `origin_mismatch` | Ajoutez `https://latsoukb.github.io` dans les origines JavaScript OAuth |
| `Non connecté à Google Drive` | Reconnectez via Paramètres (token expiré) |
