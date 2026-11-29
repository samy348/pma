#!/usr/bin/env bash
# Lance une sauvegarde chaque jour à BACKUP_HOUR (heure locale TZ, défaut 2 h du matin),
# et immédiatement au démarrage si la dernière date de plus de 24 h. En cas d'échec, nouvel essai toutes les heures.
set -uo pipefail
HOUR="${BACKUP_HOUR:-2}"
DIR="${BACKUP_DIR:-/backups}"
last_age_h() {
  [[ -f "$DIR/last-backup.json" ]] || { echo 9999; return; }
  local at; at=$(sed -E 's/.*"at":"([^"]+)".*/\1/' "$DIR/last-backup.json")
  echo $(( ( $(date -u +%s) - $(date -u -d "$at" +%s) ) / 3600 ))
}
while true; do
  if [[ "$(last_age_h)" -ge 24 ]] || { [[ "$(date +%H)" -eq "$HOUR" ]] && [[ "$(last_age_h)" -ge 1 ]]; }; then
    artis-backup || echo "Échec de la sauvegarde — nouvel essai dans une heure" >&2
  fi
  sleep 3600
done
