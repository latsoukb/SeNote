#!/usr/bin/env bash
# Provisionne une tablette SeNote en Device Owner (verrouillage définitif).
#
# PRÉREQUIS (obligatoire) :
#   1. Tablette réinitialisée usine (factory reset)
#   2. Configuration initiale SANS compte Google (Passer / Configurer hors ligne)
#   3. SeNote APK installé
#   4. USB debugging activé
#
# Usage :
#   ./scripts/provision-tablet.sh [appareil] [code_de_la_tablette]
# Le code de la tablette (JokooNote, Administration, Tablettes) active son Premium à vie, une seule fois.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PKG="com.senote.tablet"
ADMIN="${PKG}/.SeNoteDeviceAdminReceiver"
SERIAL="${1:-}"
LOT="${2:-}"

if [ -z "${ANDROID_HOME:-}" ] && [ -d "$HOME/Library/Android/sdk" ]; then
  export ANDROID_HOME="$HOME/Library/Android/sdk"
fi
export PATH="${ANDROID_HOME:+$ANDROID_HOME/platform-tools:}$PATH"

if ! command -v adb >/dev/null 2>&1; then
  echo "❌ adb introuvable. Installez Android Platform-Tools."
  exit 1
fi

ADB=(adb)
if [ -n "$SERIAL" ]; then
  ADB=(adb -s "$SERIAL")
fi

DEVICES="$("${ADB[@]}" devices | awk 'NR>1 && /device$/{print $1}')"
if [ -z "$DEVICES" ]; then
  echo "❌ Aucun appareil connecté."
  exit 1
fi

echo "→ Appareil : ${SERIAL:-$(echo "$DEVICES" | head -1)}"
echo "→ Vérification package SeNote…"
if ! "${ADB[@]}" shell pm list packages | grep -q "$PKG"; then
  echo "❌ SeNote non installé. Installez d'abord l'APK :"
  echo "   ./scripts/run-emulator.sh   (émulateur)"
  echo "   adb install -r SeNote-tablet.apk   (tablette USB)"
  exit 1
fi

if [ -n "$LOT" ]; then
  if ! [[ "$LOT" =~ ^[0-9a-f]{64}$ ]]; then echo "❌ Code de tablette invalide."; exit 1; fi
  # Avant le Device Owner : il coupe le débogage USB.
  echo "→ Code de la tablette…"
  "${ADB[@]}" shell am start -W -a android.intent.action.VIEW -d "senote://tablette?lot=$LOT" "$PKG" >/dev/null
  sleep 3
fi

echo "→ Activation Device Owner…"
set +e
OUT="$("${ADB[@]}" shell dpm set-device-owner "$ADMIN" 2>&1)"
CODE=$?
set -e

if [ "$CODE" -ne 0 ]; then
  echo ""
  echo "❌ Échec Device Owner :"
  echo "$OUT"
  echo ""
  echo "Causes fréquentes :"
  echo "  · Compte Google déjà ajouté → réinitialiser usine et ne pas se connecter"
  echo "  · Autre admin actif → réinitialiser usine"
  echo "  · Émulateur avec compte → créer un AVD sans compte Google"
  echo ""
  echo "Alternative test (émulateur sans compte) :"
  echo "  Android Studio → Device Manager → New Device → API 34+ → pas de Play Store"
  exit 1
fi

echo "✅ Device Owner activé pour SeNote"
echo "→ Lancement SeNote…"
"${ADB[@]}" shell am start -n "${PKG}/.MainActivity" >/dev/null 2>&1 || true

echo ""
echo "  Sur la tablette : connecter le compte Google de l'élève, autoriser Drive, entrer le code de la classe."
echo ""
