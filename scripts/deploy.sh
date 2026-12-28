#!/usr/bin/env bash
# Redéploie SeNote sur Vercel (build local → upload rapide)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

cd "$ROOT/frontend"

if [ ! -d node_modules ]; then
  echo "→ Installation des dépendances…"
  npm install --legacy-peer-deps
fi

echo "→ Build local (1-2 min)…"
PUBLIC_URL="" \
REACT_APP_USE_BACKEND=false \
CI=false \
npm run build

cp vercel.json build/vercel.json

cd "$ROOT"
echo "→ Upload Vercel (quelques secondes)…"
echo ""

npx vercel deploy frontend/build --prod --yes

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Envoyez à votre ami :"
echo "  • URL : celle affichée ci-dessus (ou https://se-note.vercel.app)"
echo "  iPad : Safari → URL → Sur l'écran d'accueil"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
