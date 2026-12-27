#!/bin/bash
# Pose le secret d'un client Google Drive sur Supabase, sans l'afficher ni le garder.
#   bash scripts/poser-secret-drive.sh          → édition publique
#   bash scripts/poser-secret-drive.sh ecole    → édition école (client 880635748627-…)
# Où le trouver : Google Cloud Console → API et services → Identifiants → le client OAuth « Application Web ».
set -euo pipefail
umask 077
case "${1:-public}" in
  public) name=GOOGLE_DRIVE_CLIENT_SECRET ;;
  ecole) name=GOOGLE_DRIVE_SCHOOL_CLIENT_SECRET ;;
  *) echo 'Choix : public ou ecole.'; exit 1 ;;
esac
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
printf 'Colle le secret du client OAuth (rien ne s’affiche), puis Entrée : '
read -rs secret
echo
[ -n "$secret" ] || { echo 'Rien saisi.'; exit 1; }
printf '%s=%s\n' "$name" "$secret" > "$tmp"
unset secret
supabase secrets set --env-file "$tmp" --project-ref yftgvqbqrflqcikmotcm
