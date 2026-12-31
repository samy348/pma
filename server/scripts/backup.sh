#!/usr/bin/env bash
# Sauvegarde chiffrée de la base ARTIS PMA.
#
#   DATABASE_URL          base à sauvegarder (obligatoire)
#   BACKUP_DIR            dossier des sauvegardes (défaut : ./backups)
#   AGE_RECIPIENT         clé PUBLIQUE age (recommandé) : la clé privée reste hors du serveur
#   BACKUP_PASSPHRASE_FILE  à défaut, fichier contenant une phrase secrète (chiffrement OpenSSL AES-256)
#   BACKUP_KEEP_DAYS      durée de conservation locale (défaut : 30)
#   RCLONE_REMOTE         copie hors site si Internet est disponible (ex. b2:artis-backups) — facultatif
#
# Produit : artis-AAAAMMJJ-HHMMSS.dump.age (ou .enc), son empreinte .sha256,
# et last-backup.json lu par l'API pour alerter si la dernière sauvegarde est trop ancienne.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL manquant}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP="${BACKUP_KEEP_DAYS:-30}"
mkdir -p "$BACKUP_DIR"
umask 077

STAMP="$(date -u +%Y%m%d-%H%M%S)"
URL="${DATABASE_URL%%\?*}"   # pg_dump ne comprend pas ?schema=public
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

pg_dump --format=custom --compress=9 --no-owner --dbname="$URL" --file="$TMP/db.dump"

if [[ -n "${AGE_RECIPIENT:-}" ]]; then
  OUT="$BACKUP_DIR/artis-$STAMP.dump.age"
  age --encrypt --recipient "$AGE_RECIPIENT" --output "$OUT" "$TMP/db.dump"
  METHOD="age"
elif [[ -n "${BACKUP_PASSPHRASE_FILE:-}" ]]; then
  OUT="$BACKUP_DIR/artis-$STAMP.dump.enc"
  openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$BACKUP_PASSPHRASE_FILE" -in "$TMP/db.dump" -out "$OUT"
  METHOD="openssl-aes-256-cbc"
else
  echo "Refus : aucune clé de chiffrement (AGE_RECIPIENT ou BACKUP_PASSPHRASE_FILE). Une sauvegarde de données de santé ne doit jamais être en clair." >&2
  exit 2
fi

SHA="$(sha256sum "$OUT" | cut -d' ' -f1)"
echo "$SHA  $(basename "$OUT")" > "$OUT.sha256"
SIZE="$(stat -c %s "$OUT")"

OFFSITE="non configurée"
if [[ -n "${RCLONE_REMOTE:-}" ]]; then
  if rclone copy "$OUT" "$RCLONE_REMOTE" && rclone copy "$OUT.sha256" "$RCLONE_REMOTE"; then OFFSITE="ok"; else OFFSITE="échec (nouvel essai à la prochaine sauvegarde)"; fi
fi

# Rotation locale
find "$BACKUP_DIR" -maxdepth 1 -name 'artis-*.dump.*' -mtime +"$KEEP" -delete

printf '{"at":"%s","file":"%s","sizeBytes":%s,"sha256":"%s","encryption":"%s","offsite":"%s"}\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(basename "$OUT")" "$SIZE" "$SHA" "$METHOD" "$OFFSITE" > "$BACKUP_DIR/last-backup.json"

echo "Sauvegarde OK : $OUT ($SIZE octets, $METHOD, copie hors site : $OFFSITE)"
