#!/bin/bash
# Benchmark admin API endpoints with a locally constructed session cookie.
# Usage: diag-api-bench.sh [rounds]
set -u
cd "$(dirname "$0")/../.."
COOKIE=$(printf '{"id":"diag-admin","type":"admin","role":"ADMIN","name":"Diag","teams":["KING88"]}' | base64)
ROUNDS="${1:-2}"
declare -a ADMIN_EP=("me" "settings" "dashboard" "users?page=1&limit=10" "spin-history")
declare -a PUB_EP=("prizes" "settings" "spin/history" "spin/remaining")
for ((r=1; r<=ROUNDS; r++)); do
  echo "--- round $r ---"
  for ep in "${ADMIN_EP[@]}"; do
    t=$(curl -s -o /dev/null -w "%{http_code} %{time_total}s" --max-time 160 -H "Cookie: admin_session=$COOKIE" "http://localhost:3000/api/admin/$ep")
    printf "  /api/admin/%-28s %s\n" "$ep" "$t"
  done
  for ep in "${PUB_EP[@]}"; do
    t=$(curl -s -o /dev/null -w "%{http_code} %{time_total}s" --max-time 160 "http://localhost:3000/api/$ep")
    printf "  /api/%-36s %s\n" "$ep" "$t"
  done
  for pg in /login /spin /admin/dashboard /admin/users; do
    t=$(curl -s -o /dev/null -w "%{http_code} %{time_total}s" --max-time 60 "http://localhost:3000$pg")
    printf "  page %-32s %s\n" "$pg" "$t"
  done
done