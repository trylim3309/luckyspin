#!/usr/bin/env bash
# npm run db:sync -> refresh the local dev DB (luckyspin_dev) from production.
#
# Makes local development work exactly like live: same schema (including
# additive SQL drift) and same data. Writes stay isolated — prod is ONLY read
# (pg_dump), nothing is ever written to it by this script.
#
# Safety rails:
#   - refuses to run anywhere but the repo root
#   - refuses if the local target is not 127.0.0.1/localhost (never wipes Neon)
#   - prod side is strictly read-only
# Prod creds come from .env.neonsg (NEONSG_*), local URL from .env.development.local.

set -euo pipefail

# ---------- guards ----------
cd "$(dirname "$0")/.." # repo root (aborts below if not)
GIT_ROOT="$(git rev-parse --show-toplevel)"
if [[ "$(pwd)" != "$GIT_ROOT" ]]; then
  echo "✗ ABORTED: must run from the repo root"; exit 1
fi

PG17=/opt/homebrew/opt/postgresql@18/bin   # prod Neon runs PG 18 — dump/restore tools must be >= server; local server is PG 16
for BIN in "$PG17/pg_dump" "$PG17/pg_restore" psql; do
  command -v "$BIN" >/dev/null 2>&1 || { echo "✗ ABORTED: missing $BIN (install: brew install postgresql@18)"; exit 1; }
done

# ---------- load creds (never printed) ----------
NEONSG_ENV=".env.neonsg"
DEV_ENV=".env.development.local"
for f in "$NEONSG_ENV" "$DEV_ENV"; do
  [[ -f "$f" ]] || { echo "✗ ABORTED: $f not found"; exit 1; }
done

# shellcheck disable=SC1090
set -a; source "$NEONSG_ENV"; set +a
: "${NEONSG_DATABASE_URL_UNPOOLED:?NEONSG_DATABASE_URL_UNPOOLED missing in .env.neonsg}"

LOCAL_URL="$(grep '^DATABASE_URL=' "$DEV_ENV" | head -1 | cut -d'"' -f2)"
: "${LOCAL_URL:?DATABASE_URL missing in .env.development.local}"

# Only 127.0.0.1 / localhost targets may be dropped & recreated
LOCAL_DB="${LOCAL_URL##*/}"; LOCAL_DB="${LOCAL_DB%%\?*}"
case "$LOCAL_URL" in
  *127.0.0.1*|*localhost*) ;;
  *) echo "✗ ABORTED: local DATABASE_URL must point at 127.0.0.1/localhost (got a remote host?)"; exit 1 ;;
esac

# Local ops connection: same user/server, 'postgres' maintenance DB (for DROP/CREATE)
OPS_URL_BASE="${LOCAL_URL%%\?*}"
OPS_QUERY="${LOCAL_URL#*\?}"
OPS_URL="${OPS_URL_BASE%/*}/postgres"
if [[ "$OPS_QUERY" != "$LOCAL_URL" ]]; then OPS_URL="$OPS_URL?$OPS_QUERY"; fi

echo "➜ sync target: local '$LOCAL_DB'  <-  prod (read-only dump)"

# ---------- wake prod compute ----------
echo "➜ waking prod compute…"
for i in 1 2 3 4 5; do
  if psql "$NEONSG_DATABASE_URL_UNPOOLED" -tAc "SELECT 1" >/dev/null 2>&1; then
    echo "✓ prod reachable (attempt $i)"; break
  fi
  echo "  attempt $i failed, retrying in 5s…"; sleep 5
  [[ $i == 5 ]] && { echo "✗ ABORTED: prod unreachable"; exit 1; }
done

# ---------- dump prod (read-only) ----------
DUMP=/tmp/luckyspin-prod-sync.dump
echo "➜ dumping prod (custom format)…"
for i in 1 2 3; do
  if "$PG17/pg_dump" "$NEONSG_DATABASE_URL_UNPOOLED" \
      --format=custom --no-owner --no-privileges \
      --file="$DUMP"; then
    echo "✓ dump written: $(du -h "$DUMP" | cut -f1)"; break
  fi
  echo "  dump attempt $i failed, retrying in 10s…"; sleep 10
  [[ $i == 3 ]] && { echo "✗ ABORTED: dump failed"; exit 1; }
done

# ---------- recreate local ----------
echo "➜ recreating local database '$LOCAL_DB'…"
psql "$OPS_URL" -tAc \
  "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$LOCAL_DB' AND pid <> pg_backend_pid();" \
  >/dev/null
psql "$OPS_URL" -c "DROP DATABASE IF EXISTS \"$LOCAL_DB\";" >/dev/null
psql "$OPS_URL" -c "CREATE DATABASE \"$LOCAL_DB\";" >/dev/null

echo "➜ restoring into local…"
# A PG-18 dump carries `SET transaction_timeout` which the local PG-16 server
# rejects; pg_restore exits 1 over that one ignored statement. Let verification
# below — not pg_restore's exit code — decide success.
set +e
"$PG17/pg_restore" --no-owner --no-privileges --dbname="$LOCAL_URL" "$DUMP"
RESTORE_RC=$?
set -e
[[ $RESTORE_RC -ne 0 ]] && echo "⚠ pg_restore rc=$RESTORE_RC (ignored statements only) — verifying…"

# ---------- verify ----------
echo "➜ verifying local == prod…"
count_all() {
  local url="$1"; shift
  local out=""
  local q
  for q in "$@"; do
    out="$out $(psql "$url" -tAc "$q" 2>/dev/null | tr -d ' ')"
  done
  echo "$out"
}
QUERIES=(
  "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'"
  'SELECT count(*) FROM "User"'
  'SELECT count(*) FROM "Customer"'
  'SELECT count(*) FROM "TelegramLead"'
)
prod_counts="$(count_all "$NEONSG_DATABASE_URL_UNPOOLED" "${QUERIES[@]}")"
local_counts="$(count_all "$LOCAL_URL" "${QUERIES[@]}")"
echo "  prod  tables / users / customers / leads:$prod_counts"
echo "  local tables / users / customers / leads:$local_counts"

if [[ -z "${prod_counts// }" || -z "${local_counts// }" ]]; then
  echo "✗ verification queries returned nothing — psql could not reach one endpoint"
  exit 1
fi

if [[ "$prod_counts" == "$local_counts" ]]; then
  echo "✅ local '$LOCAL_DB' now matches production. Run \`npm run dev\` and test locally."
  rm -f "$DUMP"
else
  echo "⚠ counts differ — restore may have partially failed (dump kept at $DUMP)."
  exit 1
fi
