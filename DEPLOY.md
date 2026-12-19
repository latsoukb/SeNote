# Déployer SeNote en ligne

## GitHub Pages — repo public (recommandé)

URL : **https://latsoukb.github.io/SeNote/**

### Étapes (une seule fois)

1. **Activer Pages**  
   [github.com/latsoukb/SeNote/settings/pages](https://github.com/latsoukb/SeNote/settings/pages)  
   → **Build and deployment** → Source : **GitHub Actions**

2. **Code PIN (optionnel)**  
   [Settings → Secrets → Actions](https://github.com/latsoukb/SeNote/settings/secrets/actions)  
   → **New repository secret**  
   - Name : `REACT_APP_BETA_PIN`  
   - Value : `1234` (ou votre code)

3. **Premier déploiement**  
   ```bash
   git push origin main
   ```
   Ou manuellement : [Actions](https://github.com/latsoukb/SeNote/actions) → **Deploy GitHub Pages** → **Run workflow**

4. **Vérifier**  
   Après ~2 min : [Settings → Pages](https://github.com/latsoukb/SeNote/settings/pages) affiche l'URL verte.  
   Ouvrez **https://latsoukb.github.io/SeNote/** et entrez le code PIN.

Chaque `git push` sur `main` redéploie automatiquement.

### Messagerie prof (JokkoNote → SeNote)

1. Déployer le serveur sync (Render, 1 clic) — voir [JokkoNote/DEPLOY.md](https://github.com/latsoukb/JokkoNote/blob/main/DEPLOY.md)
2. Secret GitHub `REACT_APP_JOKKO_SYNC_URL` = URL Render (script `configure-sync.sh` dans JokkoNote)
3. Les élèves voient les envois dans **Réception**

### iPad / iPhone

Safari → URL → code PIN → Partager → **Sur l'écran d'accueil**.

---

## Tester en local (sur votre Mac)

```bash
chmod +x scripts/dev.sh
./scripts/dev.sh
```

Ouvre **http://localhost:3000** — pas de code PIN, notes sauvegardées dans le navigateur.

---

## Option B — Vercel (repo privé)

```bash
npx vercel login          # une seule fois
./scripts/deploy.sh 1234
```

Le script build en local puis upload. URL du type `https://se-note.vercel.app`.

---

## Option C — Même Wi-Fi (30 sec)

```bash
./scripts/share.sh 1234
```

Envoyez l'IP affichée + le code. Pas d'URL permanente.

---

## Mode stylet (déjà activé)

- **Stylet** → écrit · **Doigt** → défile · **Paume** → ignorée

Réglage : Paramètres → « Stylet uniquement pour écrire ».

## Éditions : école et grand public

Une seule base de code, deux éditions, choisies à la fabrication par `REACT_APP_EDITION` :

| Édition | Commande (dans `frontend/`) | Usage |
|---|---|---|
| `school` (défaut) | `npm run build:school` (ou `npm run build`) | APK des tablettes d'école |
| `public` | `npm run build:public` | App Store / Play Store |

L'édition `public` masque : kiosque, codes appareil, accès IT, Ma classe, JokkoNote, Réception, Échéances.
SenIA y est toujours accessible (sans le panneau IT). Pour une app native, enchaîner ensuite avec `npx cap sync`.

### Connexion Supabase (édition publique)

Variables : `REACT_APP_SUPABASE_URL` et `REACT_APP_SUPABASE_ANON_KEY` (valeurs publiques, voir `frontend/.env.example`; copier en `frontend/.env` avant `npm run build:public`). Jamais de clé `service_role` dans l'app.

URL de redirection à autoriser dans Supabase (Authentication → URL Configuration → Redirect URLs) :
- `senote://auth-callback` (app Android)
- l'URL web de l'app publique, avec `/` final (ex. `https://<domaine>/`)
- en développement : `http://localhost:3000/`

iOS : schéma `senote` à déclarer plus tard dans `Info.plist` quand le projet iOS existera.
