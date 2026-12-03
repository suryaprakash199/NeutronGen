#!/usr/bin/env bash
# Update a live server to the newest code on GitHub, with no manual SQL steps.
#   cd /var/www/neutrongen && ./deploy/update.sh
# 1) backs up the database  2) pulls the code  3) applies new database migrations
# 4) builds the frontend into a temporary folder and swaps it in (the site stays up)
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$APP_DIR"

echo "== 1/5 Backup database"
"$APP_DIR/deploy/backup.sh"

echo "== 2/5 Pull latest code"
OLD="$(git rev-parse --short HEAD)"
git pull --ff-only
NEW="$(git rev-parse --short HEAD)"
echo "   $OLD -> $NEW"
git --no-pager log --oneline "$OLD..$NEW" 2>/dev/null | sed 's/^/   /' || true

echo "== 3/5 Database migrations"
php backend/database/migrate.php

echo "== 4/5 Build frontend"
cd frontend
npm ci --no-audit --no-fund --loglevel=error
rm -rf dist-new
if ! npx ng build --configuration production --output-path dist-new/frontend > /tmp/neutrongen-build.log 2>&1; then
  cat /tmp/neutrongen-build.log >&2; echo "Build FAILED; the live site was not changed." >&2; exit 1
fi
echo "   build OK"
[ -f dist-new/frontend/browser/index.html ] || { echo "Build output missing; site left unchanged" >&2; exit 1; }
rm -rf dist-old
[ -d dist ] && mv dist dist-old
mv dist-new dist
rm -rf dist-old
cd "$APP_DIR"

echo "== 5/5 Health check"
URL="$(env_get APP_URL http://localhost)"
if command -v curl >/dev/null && curl -fsS "$URL/api/health" >/dev/null 2>&1; then
  echo "   $URL/api/health OK"
else
  echo "   Could not reach $URL/api/health. Check Apache and backend/.env (APP_URL)." >&2
fi
echo "Update finished: now running $NEW"
