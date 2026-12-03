# Shared helpers for the deploy scripts (sourced, not run directly)
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$APP_DIR/backend/.env"

# Read one KEY from backend/.env without executing the file
env_get() {
  local key="$1" default="${2:-}" line
  line="$(grep -E "^[[:space:]]*${key}[[:space:]]*=" "$ENV_FILE" 2>/dev/null | tail -n1 || true)"
  if [ -z "$line" ]; then printf '%s' "$default"; return; fi
  line="${line#*=}"; line="${line#"${line%%[![:space:]]*}"}"; line="${line%"${line##*[![:space:]]}"}"
  line="${line%\"}"; line="${line#\"}"; line="${line%\'}"; line="${line#\'}"
  printf '%s' "$line"
}

load_db_env() {
  [ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE (copy backend/.env.example and fill it in)" >&2; exit 1; }
  DB_HOST="$(env_get DB_HOST 127.0.0.1)"; DB_PORT="$(env_get DB_PORT 3306)"
  DB_NAME="$(env_get DB_NAME neutrongen)"; DB_USER="$(env_get DB_USER root)"
  export MYSQL_PWD="$(env_get DB_PASS)"   # keeps the password out of the process list
}
