#!/usr/bin/env bash
# Restauration d'une sauvegarde chiffrée dans une base cible.
#
#   ./restore.sh FICHIER BASE_CIBLE_URL
#   AGE_IDENTITY_FILE        clé PRIVÉE age (pour les fichiers .age)
#   BACKUP_PASSPHRASE_FILE   phrase secrète (pour les fichiers .enc)
#
# Vérifie l'empreinte SHA-256 avant toute restauration. La base cible est écrasée :
# restaurer d'abord dans une base de test, jamais directement en production sans vérification.
set -euo pipefail
FILE="${1:?Fichier de sauvegarde manquant}"
TARGET="${2:?URL de la base cible manquante}"
TARGET="${TARGET%%\?*}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

if [[ -f "$FILE.sha256" ]]; then
  (cd "$(dirname "$FILE")" && sha256sum --check --quiet "$(basename "$FILE").sha256") || { echo "Empreinte invalide : fichier altéré, restauration annulée." >&2; exit 3; }
  echo "Empreinte SHA-256 vérifiée."
else
  echo "Attention : pas de fichier .sha256, intégrité non vérifiée." >&2
fi

case "$FILE" in
  *.age) : "${AGE_IDENTITY_FILE:?AGE_IDENTITY_FILE manquant}"; age --decrypt --identity "$AGE_IDENTITY_FILE" --output "$TMP/db.dump" "$FILE" ;;
  *.enc) : "${BACKUP_PASSPHRASE_FILE:?BACKUP_PASSPHRASE_FILE manquant}"; openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$BACKUP_PASSPHRASE_FILE" -in "$FILE" -out "$TMP/db.dump" ;;
  *) echo "Format inconnu : $FILE" >&2; exit 4 ;;
esac

pg_restore --clean --if-exists --no-owner --exit-on-error --dbname="$TARGET" "$TMP/db.dump"
echo "Restauration terminée dans $TARGET"
