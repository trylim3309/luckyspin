#!/bin/bash
# Row-count report for every table in a Neon database. Used to verify data
# identity before and after a region migration. READ-ONLY.
# Usage: db-row-counts.sh "<full postgres URL>"
set -u
URL="${1:?usage: db-row-counts.sh <full postgres URL>}"
PSQL=/opt/homebrew/opt/postgresql@17/bin/psql

# Wake the compute (Neon autosuspend): retry until a query succeeds
for i in 1 2 3 4 5; do
  if "$PSQL" -w "$URL" -t -c "select 1" >/dev/null 2>&1; then break; fi
  sleep 2
done

"$PSQL" -w "$URL" <<'SQL' 2>&1
SELECT schemaname || '.' || relname || ' : ' || n_live_tup
FROM pg_stat_user_tables ORDER BY schemaname, relname;
SELECT 'TOTAL_SIZE: ' || pg_size_pretty(pg_database_size(current_database()));
SQL