#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# MateDrive — PostgreSQL 最小权限只读账号一键初始化脚本
#
# 说明：
#   - 在 TeslaMate 所在的 PostgreSQL 容器中创建一个给 MateDrive 专用的账号（默认 matedrive_ro）；
#   - 无论 MateDrive 与 TeslaMate 是否在同一个 docker-compose.yml（同 Compose 或完全独立部署），
#     本脚本均直接作用于 TeslaMate 的 PostgreSQL 容器，不修改任何 TeslaMate 配置文件或原始表结构；
#   - 默认模式（推荐）：
#       1) 对所有 TeslaMate 原始表（及未来升级新增表）内核级严格只读（仅 GRANT SELECT）；
#       2) 仅对 MateDrive 自身的 3 张辅助表（若已存在：dashboard_settings / coordinate_addresses /
#          trip_driving_scores）保留读写权限，使电价规则、手动改电费与地名/评分缓存继续正常工作。
#   - 极致只读模式（--strict-readonly）：
#       全库 100% 仅 SELECT 且开启 default_transaction_read_only = on，内核级拒绝一切写入。
#
# 用法示例：
#   ./scripts/setup-readonly-db.sh
#   ./scripts/setup-readonly-db.sh --container teslamate-database-1
#   ./scripts/setup-readonly-db.sh --ro-user matedrive_ro --password 'YourStrongPassword'
#   ./scripts/setup-readonly-db.sh --strict-readonly
# ==============================================================================

CONTAINER="${PG_CONTAINER:-}"
DB_NAME="${PG_DB:-}"
ADMIN_USER="${PG_ADMIN_USER:-}"
RO_USER="${MATEDRIVE_RO_USER:-matedrive_ro}"
RO_PASSWORD="${MATEDRIVE_RO_PASSWORD:-}"
STRICT_READONLY="false"

usage() {
  cat <<'EOF'
Usage: setup-readonly-db.sh [options]

Options:
  --container <name>    TeslaMate PostgreSQL Docker container name (auto-detected if omitted)
  --db <name>           PostgreSQL database name (default: container POSTGRES_DB or "teslamate")
  --admin-user <name>   PostgreSQL superuser/owner (default: container POSTGRES_USER or "teslamate")
  --ro-user <name>      Read-only username to create/update (default: "matedrive_ro")
  --password <pass>     Password for the read-only user (random 24-char generated if omitted)
  --strict-readonly     Enforce 100% SELECT-only on the entire DB (disables MateDrive DB cache/tariff writes)
  -h, --help            Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --container)
      CONTAINER="${2:-}"
      shift 2
      ;;
    --db)
      DB_NAME="${2:-}"
      shift 2
      ;;
    --admin-user)
      ADMIN_USER="${2:-}"
      shift 2
      ;;
    --ro-user)
      RO_USER="${2:-}"
      shift 2
      ;;
    --password)
      RO_PASSWORD="${2:-}"
      shift 2
      ;;
    --strict-readonly)
      STRICT_READONLY="true"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "[ERROR] Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if ! command -v docker >/dev/null 2>&1; then
  echo "[ERROR] docker command not found. Please run this script on the host running TeslaMate PostgreSQL." >&2
  exit 1
fi

validate_ident() {
  local label="$1"
  local value="$2"
  if [[ ! "$value" =~ ^[a-zA-Z_][a-zA-Z0-9_]{0,62}$ ]]; then
    echo "[ERROR] Invalid ${label}: '${value}' (only letters, digits, underscores allowed; must not start with a digit)." >&2
    exit 1
  fi
}

generate_password() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | head -c 24
  else
    LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 24
  fi
}

detect_container() {
  local candidates=()
  while IFS= read -r line; do
    [[ -n "$line" ]] && candidates+=("$line")
  done < <(docker ps --format '{{.Names}}\t{{.Image}}' | awk -F'\t' 'tolower($2) ~ /postgres/ { print $1 }')

  if [[ ${#candidates[@]} -eq 0 ]]; then
    echo "[ERROR] No running PostgreSQL Docker container found. Pass --container <name> explicitly." >&2
    exit 1
  fi

  if [[ ${#candidates[@]} -eq 1 ]]; then
    echo "${candidates[0]}"
    return
  fi

  local preferred=()
  for name in "${candidates[@]}"; do
    if [[ "$name" =~ teslamate|database ]]; then
      preferred+=("$name")
    fi
  done

  if [[ ${#preferred[@]} -eq 1 ]]; then
    echo "${preferred[0]}"
    return
  fi

  echo "[ERROR] Multiple PostgreSQL containers detected:" >&2
  printf '  - %s\n' "${candidates[@]}" >&2
  echo "Please specify the TeslaMate PostgreSQL container via: --container <name>" >&2
  exit 1
}

if [[ -z "$CONTAINER" ]]; then
  CONTAINER="$(detect_container)"
fi

if ! docker inspect "$CONTAINER" >/dev/null 2>&1; then
  echo "[ERROR] Docker container '${CONTAINER}' not found." >&2
  exit 1
fi

# Read defaults from the container's environment when omitted
if [[ -z "$DB_NAME" ]]; then
  DB_NAME="$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$CONTAINER" | awk -F= '$1=="POSTGRES_DB" {print $2; exit}')"
  DB_NAME="${DB_NAME:-teslamate}"
fi

if [[ -z "$ADMIN_USER" ]]; then
  ADMIN_USER="$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$CONTAINER" | awk -F= '$1=="POSTGRES_USER" {print $2; exit}')"
  ADMIN_USER="${ADMIN_USER:-teslamate}"
fi

validate_ident "database name" "$DB_NAME"
validate_ident "admin user" "$ADMIN_USER"
validate_ident "read-only user" "$RO_USER"

if [[ "$RO_USER" == "$ADMIN_USER" ]]; then
  echo "[ERROR] --ro-user ('${RO_USER}') must differ from admin user ('${ADMIN_USER}')." >&2
  exit 1
fi

if [[ -z "$RO_PASSWORD" ]]; then
  RO_PASSWORD="$(generate_password)"
fi

# Verify TeslaMate core table exists before touching any grants
if ! docker exec -i "$CONTAINER" psql -U "$ADMIN_USER" -d "$DB_NAME" -tAc "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='cars';" | grep -qx '1'; then
  echo "[ERROR] Container '${CONTAINER}' database '${DB_NAME}' does not appear to be a TeslaMate database (missing 'cars' table)." >&2
  exit 1
fi

ESCAPED_PASS="${RO_PASSWORD//\'/\'\'}"

echo "==> Configuring PostgreSQL least-privilege role '${RO_USER}' on container '${CONTAINER}' (db: ${DB_NAME})..."

docker exec -i "$CONTAINER" psql -v ON_ERROR_STOP=1 -U "$ADMIN_USER" -d "$DB_NAME" <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${RO_USER}') THEN
    EXECUTE format('CREATE ROLE %I LOGIN PASSWORD %L', '${RO_USER}', '${ESCAPED_PASS}');
  ELSE
    EXECUTE format('ALTER ROLE %I WITH LOGIN PASSWORD %L', '${RO_USER}', '${ESCAPED_PASS}');
  END IF;
END
\$\$;

-- 1. Clean baseline permissions
REVOKE ALL ON SCHEMA public FROM "${RO_USER}";
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM "${RO_USER}";
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM "${RO_USER}";

-- 2. Strictly SELECT-only on all current & future TeslaMate tables
GRANT CONNECT ON DATABASE "${DB_NAME}" TO "${RO_USER}";
GRANT USAGE ON SCHEMA public TO "${RO_USER}";
GRANT SELECT ON ALL TABLES IN SCHEMA public TO "${RO_USER}";
ALTER DEFAULT PRIVILEGES FOR ROLE "${ADMIN_USER}" IN SCHEMA public GRANT SELECT ON TABLES TO "${RO_USER}";
SQL

HELPER_TABLES_FOUND=()
if [[ "$STRICT_READONLY" == "true" ]]; then
  docker exec -i "$CONTAINER" psql -v ON_ERROR_STOP=1 -U "$ADMIN_USER" -d "$DB_NAME" -c \
    "ALTER ROLE \"${RO_USER}\" SET default_transaction_read_only = on;" >/dev/null
else
  docker exec -i "$CONTAINER" psql -v ON_ERROR_STOP=1 -U "$ADMIN_USER" -d "$DB_NAME" <<SQL >/dev/null
ALTER ROLE "${RO_USER}" RESET default_transaction_read_only;

DO \$\$
DECLARE
  tbl text;
  seq text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['dashboard_settings', 'coordinate_addresses', 'trip_driving_scores'] LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO %I', tbl, '${RO_USER}');
      seq := pg_get_serial_sequence(format('public.%I', tbl), 'id');
      IF seq IS NOT NULL THEN
        EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO %I', seq, '${RO_USER}');
      END IF;
    END IF;
  END LOOP;
END
\$\$;
SQL
  while IFS= read -r tbl; do
    [[ -n "$tbl" ]] && HELPER_TABLES_FOUND+=("$tbl")
  done < <(docker exec -i "$CONTAINER" psql -U "$ADMIN_USER" -d "$DB_NAME" -tAc \
    "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('dashboard_settings','coordinate_addresses','trip_driving_scores') ORDER BY table_name;")
fi

# Self-verify zero write privilege on TeslaMate original tables (zero-lock metadata check)
VERIFY_OUT="$(docker exec -i -e "PGPASSWORD=${RO_PASSWORD}" "$CONTAINER" psql -v ON_ERROR_STOP=1 -U "$RO_USER" -d "$DB_NAME" -tAc "
SELECT
  (SELECT count(*) FROM public.cars),
  has_table_privilege('${RO_USER}', 'public.cars', 'SELECT'),
  has_table_privilege('${RO_USER}', 'public.cars', 'INSERT')
    OR has_table_privilege('${RO_USER}', 'public.cars', 'UPDATE')
    OR has_table_privilege('${RO_USER}', 'public.cars', 'DELETE'),
  has_table_privilege('${RO_USER}', 'public.drives', 'INSERT')
    OR has_table_privilege('${RO_USER}', 'public.drives', 'UPDATE')
    OR has_table_privilege('${RO_USER}', 'public.drives', 'DELETE'),
  has_table_privilege('${RO_USER}', 'public.charging_processes', 'INSERT')
    OR has_table_privilege('${RO_USER}', 'public.charging_processes', 'UPDATE')
    OR has_table_privilege('${RO_USER}', 'public.charging_processes', 'DELETE');
")"

IFS='|' read -r CAR_COUNT CAN_SELECT_CARS CAN_WRITE_CARS CAN_WRITE_DRIVES CAN_WRITE_CHARGES <<<"$VERIFY_OUT"

if [[ "$CAN_SELECT_CARS" != "t" || "$CAN_WRITE_CARS" != "f" || "$CAN_WRITE_DRIVES" != "f" || "$CAN_WRITE_CHARGES" != "f" ]]; then
  echo "[ERROR] Permission verification failed: ${VERIFY_OUT}" >&2
  exit 1
fi

NETWORKS="$(docker inspect --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$CONTAINER" | xargs)"

CLIPBOARD_COPIED="false"
if command -v pbcopy >/dev/null 2>&1; then
  printf '%s' "$RO_PASSWORD" | pbcopy && CLIPBOARD_COPIED="true" || true
elif command -v wl-copy >/dev/null 2>&1; then
  printf '%s' "$RO_PASSWORD" | wl-copy && CLIPBOARD_COPIED="true" || true
elif [[ -n "${DISPLAY:-}" ]] && command -v xclip >/dev/null 2>&1; then
  printf '%s' "$RO_PASSWORD" | xclip -selection clipboard && CLIPBOARD_COPIED="true" || true
fi

echo ""
echo "=================================================================="
echo "  MateDrive PostgreSQL Read-Only Role Ready & Verified"
echo "=================================================================="
echo "  Container : ${CONTAINER}"
echo "  Networks  : ${NETWORKS:-default}"
echo "  Database  : ${DB_NAME}"
echo "  Username  : ${RO_USER}"
echo "  Cars seen : ${CAR_COUNT}"
if [[ "$STRICT_READONLY" == "true" ]]; then
  echo "  Mode      : STRICT READ-ONLY (entire DB read-only, default_transaction_read_only=on)"
else
  echo "  Mode      : TeslaMate tables 100% SELECT-only (INSERT/UPDATE/DELETE = false)"
  if [[ ${#HELPER_TABLES_FOUND[@]} -gt 0 ]]; then
    echo "  Helper RW : ${HELPER_TABLES_FOUND[*]}"
  else
    echo "  Helper RW : (none yet — if you want MateDrive tariff/address/score caches in DB,"
    echo "              connect MateDrive once or re-run this script after initial startup)"
  fi
fi
echo "------------------------------------------------------------------"
if [[ "$CLIPBOARD_COPIED" == "true" ]]; then
  echo "Password (already copied to clipboard — or double-click below):"
else
  echo "Password (double-click the line below to copy, or pass --password next time):"
fi
echo ""
echo "${RO_PASSWORD}"
echo ""
echo "------------------------------------------------------------------"
echo "Next steps in MateDrive:"
echo "  1. Open MateDrive -> Settings -> TeslaMate Database"
echo "  2. Update Username to '${RO_USER}' and paste the Password above"
echo "  3. Click 'Test Connection', then 'Save & Hot Reload'"
echo ""
echo "Optional env block (if managing MateDrive via standalone docker-compose.yml):"
echo "  DB_USER=${RO_USER}"
echo "  DB_PASSWORD=${RO_PASSWORD}"
echo ""
echo "Standalone Compose tip:"
echo "  If MateDrive runs in a separate docker-compose.yml on the same host,"
echo "  attach it to the external Docker network '${NETWORKS%% *}' so port 5432 stays private."
echo "=================================================================="
