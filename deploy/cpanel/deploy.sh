#!/bin/bash
# GenTrack cPanel deploy: copies this ready-to-run build into the live folders.
#   site/     -> ~/gentrack.nek.co.ke      (website)
#   backend/  -> ~/neutrongen/backend      (API code; .env and storage/ are never in the build, so they stay)
# Then runs the database updates if PHP can be found; otherwise the Super Admin presses
# "Run database updates" in GenTrack → System update.
set -u
SRC="$(cd "$(dirname "$0")" && pwd)"
SITE="${GENTRACK_SITE:-$HOME/gentrack.nek.co.ke}"
BACKEND="${GENTRACK_BACKEND:-$HOME/neutrongen/backend}"
LOG="$HOME/gentrack-deploy.log"
exec >>"$LOG" 2>&1
echo "==== $(date '+%Y-%m-%d %H:%M:%S') deploy $(cat "$SRC/backend/VERSION.json" 2>/dev/null)"

if [ ! -d "$SITE" ] || [ ! -d "$BACKEND" ]; then
  echo "STOP: $SITE or $BACKEND does not exist. Nothing was changed."; exit 1
fi
if [ ! -f "$BACKEND/.env" ]; then
  echo "STOP: $BACKEND/.env is missing (wrong folder?). Nothing was changed."; exit 1
fi

# Backend: overwrite code files only
/bin/cp -R "$SRC/backend/." "$BACKEND/"
rm -f "$BACKEND/database/seed.php"          # never on the live server (it wipes data)
rm -f "$BACKEND/database/migrations/"*" - Copy.sql"   # stray copies made in File Manager
mkdir -p "$BACKEND/storage" && chmod 755 "$BACKEND/storage"

# Website: copy the new build, then remove old build files (hashed names) the new build no longer uses
/bin/cp -R "$SRC/site/." "$SITE/"
for f in "$SITE"/chunk-*.js "$SITE"/main-*.js "$SITE"/polyfills-*.js "$SITE"/styles-*.css; do
  [ -e "$f" ] || continue
  [ -e "$SRC/site/$(basename "$f")" ] || rm -f "$f"
done

# Database updates (safe to repeat)
for PHP in /usr/local/bin/php /opt/cpanel/ea-php83/root/usr/bin/php /opt/cpanel/ea-php82/root/usr/bin/php /usr/bin/php; do
  if [ -x "$PHP" ]; then
    "$PHP" "$BACKEND/database/migrate.php" || echo "Database update failed: open GenTrack → System update to see and retry."
    break
  fi
done
echo "Deploy finished."
exit 0
