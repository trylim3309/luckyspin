#!/bin/bash
# Lightweight project diagnostics: CPU/RSS of next processes, duplicate/instance
# count, memory pressure, swap. Bounded single snapshot; no continuous profiling.
set -u
echo "== Next dev processes =="
PG=$(pgrep -f 'next dev|next-server' 2>/dev/null | tr '\n' ' ')
if [ -z "$PG" ]; then
  echo "  none running"
else
  COUNT=0
  for p in $PG; do COUNT=$((COUNT+1)); done
  echo "  count: $COUNT"
  ps -o pid,%cpu,rss,etime,command -p "$PG" | tail -n +"2" | awk '{printf "  pid %-7s cpu %5s%%  rss %5dMB  up %s\n", $1, $2, $3/1024, $4}'
  if [ "$COUNT" -gt 2 ]; then
    echo "  ⚠️  More than 2 next processes — likely duplicate dev servers. Stop with: bash scripts/dev-stop.sh"
  fi
fi
echo "== Memory =="
sysctl vm.swapusage | sed 's/^/  /'
memory_pressure -Q 2>/dev/null | sed 's/^/  /' || true
echo "== Port 3000 =="
lsof -nP -iTCP:3000 -sTCP:LISTEN 2>/dev/null | tail -n +2 || echo "  not listening"