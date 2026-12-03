#!/usr/bin/env bash
# Restore the database from a backup made by backup.sh. REPLACES ALL CURRENT DATA.
#   ./deploy/restore.sh /var/backups/neutrongen/neutrongen-20261203-013000.sql.gz
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
load_db_env

BACKUP="${1:-}"
[ -f "$BACKUP" ] || { echo "Usage: $0 <backup-file.sql.gz>"; ls -1t "${BACKUP_DIR:-/var/backups/neutrongen}"/*.sql.gz 2>/dev/null | head -5; exit 1; }
gzip -t "$BACKUP" || { echo "Backup file is damaged: $BACKUP" >&2; exit 1; }

echo "This will REPLACE all data in database '$DB_NAME' with: $BACKUP"
read -r -p "Type RESTORE to continue: " ok
[ "$ok" = "RESTORE" ] || { echo "Cancelled."; exit 1; }

echo "Taking a safety backup of the current data first..."
"$(dirname "${BASH_SOURCE[0]}")/backup.sh"
gunzip -c "$BACKUP" | mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME"
php "$APP_DIR/backend/database/migrate.php"   # bring an older backup up to the current version
echo "Restore complete."
