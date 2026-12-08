#!/usr/bin/env bash
# Back up the NeutronGen database (.sql.gz) and uploaded photos (files-*.tar.gz).
#   ./deploy/backup.sh                    -> /var/backups/neutrongen/neutrongen-YYYYmmdd-HHMMSS.sql.gz
#   BACKUP_DIR=/path KEEP_DAYS=30 ./deploy/backup.sh
# Daily at 01:30 (crontab -e):
#   30 1 * * * /var/www/neutrongen/deploy/backup.sh >> /var/log/neutrongen-backup.log 2>&1
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
load_db_env

BACKUP_DIR="${BACKUP_DIR:-/var/backups/neutrongen}"
KEEP_DAYS="${KEEP_DAYS:-14}"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR" 2>/dev/null || true

FILE="$BACKUP_DIR/${DB_NAME}-$(date +%Y%m%d-%H%M%S).sql.gz"
TMP="$FILE.part"
umask 077
mysqldump --single-transaction --routines --triggers --no-tablespaces --default-character-set=utf8mb4 \
  -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" | gzip -9 > "$TMP"
gzip -t "$TMP"            # verify the archive before keeping it
mv "$TMP" "$FILE"

# Uploaded photos (job cards, daily work)
STORAGE="$(grep -E '^STORAGE_PATH=' "$ENV_FILE" 2>/dev/null | cut -d= -f2- || true)"
STORAGE="${STORAGE:-$APP_DIR/backend/storage}"
if [ -d "$STORAGE" ]; then
  PHOTOS="$BACKUP_DIR/${DB_NAME}-files-$(date +%Y%m%d-%H%M%S).tar.gz"
  tar -czf "$PHOTOS" -C "$STORAGE" . && echo "$(date '+%F %T') photos OK: $PHOTOS ($(du -h "$PHOTOS" | cut -f1))"
fi

find "$BACKUP_DIR" -name "${DB_NAME}-*.sql.gz" -type f -mtime +"$KEEP_DAYS" -delete
find "$BACKUP_DIR" -name "${DB_NAME}-files-*.tar.gz" -type f -mtime +"$KEEP_DAYS" -delete
echo "$(date '+%F %T') backup OK: $FILE ($(du -h "$FILE" | cut -f1)); keeping $KEEP_DAYS days"
