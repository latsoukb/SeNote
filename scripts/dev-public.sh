#!/usr/bin/env bash
# Lance l'ÉDITION PUBLIQUE de SeNote en local (connexion Google, SenIA, Premium).
# Les variables Supabase (publiques) viennent de frontend/.env (modèle : frontend/.env.example).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/frontend"

if [ ! -d node_modules ]; then
  echo "→ Installation des dépendances…"
  npm install --legacy-peer-deps
fi

if ! grep -q '^REACT_APP_SUPABASE_URL=.\+' .env 2>/dev/null; then
  echo "Il manque REACT_APP_SUPABASE_URL dans frontend/.env (voir frontend/.env.example)." >&2
  exit 1
fi

echo ""
echo "  SeNote — édition PUBLIQUE, développement local"
echo "  ──────────────────────────────────────────────"
echo "  Ouvre : http://localhost:3000/"
echo "  La connexion Google exige que http://localhost:3000/ soit dans"
echo "  Supabase → Authentication → URL Configuration → Redirect URLs."
echo ""

REACT_APP_EDITION=public \
REACT_APP_BETA_PIN= \
REACT_APP_USE_BACKEND=false \
PORT=3000 \
CI=false \
npm start
