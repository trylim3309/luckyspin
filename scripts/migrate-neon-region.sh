#!/bin/bash
# Neon region migration: dump from SOURCE (READ-ONLY — pg_dump never writes to
# the source), restore into a NEW target project, then compare row counts.
# The source database is never modified. Cutover happens separately by hand,
# only after you verify the new copy.
# Usage: migrate-neon-region.sh "<source URL>" "<target URL>"
set -eu
SRC="${1:?usage: migrate-neon-region.sh <source URL> <target URL>}"
TGT="${2:?usage: migrate-neon-region.sh <source URL> <target URL>}"
PSQL=/opt/homebrew/opt/postgresql@17/bin/psql
PG_DUMP=/opt/homebrew/opt/postgresql@17/bin/pg_dump
DUMP=/tmp/luckyspin-migration-dump.dump

echo "== 1/4 Source row counts (read-only baseline) =="
bash "$(dirname "$0")/db-row-counts.sh" "$SRC" | tee /tmp/mig-source-counts.txt

echo "== 2/4 Dumping source (read-only) =="
# Wake source compute: pg_dump itself wakes it; retry once if it fails early
"$PG_DUMP" -Fc --no-owner --no-privileges -d "$SRC" -f "$DUMP" \
  || "$PG_DUMP" -Fc --no-owner --no-privileges -d "$SRC" -f "$DUMP"
ls -lh "$DUMP"

echo "== 3/4 Restoring into target =="
for i in 1 2 3 4 5; do
  if "$PSQL" -w "$TGT" -t -c "select 1" >/dev/null 2>&1; then break; fi
  sleep 2
done
pg_restore --no-owner --no-privileges -d "$TGT" --jobs 1 "$DUMP" 2>/tmp/mig-restore-errors.txt
if [ -s /tmp/mig-restore-errors.txt ]; then
  echo "!! Restore reported errors (shown in /tmp/mig-restore-errors.txt):"
  cat /tmp/mig-restore-errors.txt
else
  echo "Restore clean."
fi

echo "== 4/4 Verify: target row counts =="
bash "$(dirname "$0")/db-row-counts.sh" "$TGT" | tee /tmp/mig-target-counts.txt
echo "== DIFF (should be identical) =="
diff /tmp/mig-source-counts.txt /tmp/mig-target-counts.txt && echo "✅ Row counts identical." || echo "⚠️ Count mismatch — investigate before cutover. Source data untouched."
rm -f "$DUMP"