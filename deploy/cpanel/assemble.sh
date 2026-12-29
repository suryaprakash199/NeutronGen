#!/bin/bash
# Build the ready-to-run tree for NeutronGen-deploy into $1 (keeps $1/.git if present).
# Run from the repository root after "npm run build" in frontend/.
set -euo pipefail
OUT="$1"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
mkdir -p "$OUT"
find "$OUT" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +

mkdir -p "$OUT/site" "$OUT/backend"
cp -R "$ROOT/frontend/dist/frontend/browser/." "$OUT/site/"
(cd "$ROOT/backend" && tar cf - \
   --exclude=./.env --exclude='./.env.*' --exclude=./storage --exclude=./vendor \
   --exclude=./database/seed.php --exclude=./public/.htaccess .) | (cd "$OUT/backend" && tar xf -)

COMMIT="$(git -C "$ROOT" rev-parse --short HEAD)"
MSG="$(git -C "$ROOT" log -1 --format=%s | sed 's/\\/\\\\/g; s/"/\\"/g')"
printf '{"commit":"%s","built_at":"%s","message":"%s"}\n' "$COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$MSG" > "$OUT/backend/VERSION.json"

cp "$ROOT/deploy/cpanel/.cpanel.yml" "$ROOT/deploy/cpanel/deploy.sh" "$OUT/"
cat > "$OUT/README.md" <<'TXT'
# NeutronGen-deploy (generated, do not edit)
Built automatically from NeutronGen main by GitHub Actions. Contains no .env, uploads or seed.php.
cPanel → Git Version Control → Manage → Pull or Deploy → Update from Remote → Deploy HEAD Commit.
Deploy log on the server: ~/gentrack-deploy.log
TXT
echo "Assembled $COMMIT into $OUT"
