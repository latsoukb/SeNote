# Tablettes SeNote — verrouillage définitif

## Interface tablette (mode OS)

En haut de l'écran, une **barre système SeNote** affiche en permanence :

| Élément | Action |
|---------|--------|
| Heure / date | Information |
| Wi‑Fi + nom du réseau | Ouvre Paramètres → Wi‑Fi |
| Batterie (%) | Information |
| Bouclier vert | Verrou définitif actif (Device Owner) |
| Bouclier orange | Verrou partiel — lancer `setup-tablet.sh` |
| ⚙ Paramètres | Wi‑Fi, verrouillage écran, mises à jour, apparence |

Tout se fait **sans quitter SeNote**.

## Élèves → **Paramètres** (roue dentée ou barre système)

| Section | Rôle |
|---------|------|
| Connexion Wi‑Fi | Se connecter au réseau |
| Verrouillage de la tablette | Son propre PIN anti-vol |
| Mise à jour SeNote | Mettre à jour l'app (installation automatique) |

## Techniciens → **7× logo « SeNote. »** → mot de passe IT

Mot de passe usine : défini au build via le secret GitHub **`REACT_APP_IT_ADMIN_PIN`**
(réglages du repo → Secrets → Actions). Il n'y a **aucun mot de passe par défaut** :
sans secret configuré, le premier accès IT demande de créer un mot de passe
personnalisé sur la tablette (6 caractères minimum, stocké chiffré sur l'appareil).

L'ancien mot de passe par défaut a été publié dans ce repo : il ne fonctionne
plus et doit être considéré comme compromis — ne plus l'utiliser nulle part.

| Action | Usage |
|--------|--------|
| **Activer le verrou** | Tablette bloquée dans SeNote (comportement normal) |
| **Désactiver le verrou** | Maintenance IT (installer/désinstaller une APK, etc.) |

Les élèves **ne connaissent pas** ce mot de passe.

## Déploiement (verrou actif par défaut)

**Une seule commande** (émulateur ou tablette USB, sans compte Google) :

```bash
./scripts/setup-tablet.sh SeNote-tablet.apk
```

Ou développement :

```bash
./scripts/run-emulator.sh
```

(`run-emulator.sh` installe + active Device Owner + lance SeNote.)

## Verrouillage Device Owner

- Pas de sortie SeNote, pas de TikTok / Play Store
- Mises à jour SeNote : installées **automatiquement** (sans fenêtre Android)
- Si échec : mode maintenance IT puis réessayer

## Dépannage

| Problème | Solution |
|----------|----------|
| Mise à jour bloquée / pas de fenêtre | v1.37+ installe en silencieux ; sinon mode maintenance IT |
| Blocked by work policy | 7× logo → IT → Désactiver le verrou (maintenance) |
| Impossible de désinstaller | Désactiver le verrou IT d'abord |
| SeNote pas bloqué après install | Lancer `./scripts/setup-tablet.sh` ou `./scripts/provision-tablet.sh` |
| `Not allowed to set device owner` | Réinitialiser usine, pas de compte Google |
