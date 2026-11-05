#!/bin/bash
# Diagnose whether a specific Neon pooler IP has a bad network path.
# Usage: diag-neon-ips.sh "<full pooler DATABASE_URL>"
set -u
URL="${1:?pass pooler DATABASE_URL as first arg}"
PSQL=/opt/homebrew/opt/postgresql@16/bin/psql
HOST=$(echo "$URL" | sed -E 's#.*@([^/:?]+).*#\1#')
SQL='SELECT id, name, description, "imageUrl", color, value, type, stock, probability, "displayOrder" FROM "public"."Prize" WHERE "isActive" = true ORDER BY "displayOrder" ASC'
IPS=$(dig +short "$HOST" | grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$')
echo "host: $HOST  IPs: $(echo "$IPS" | tr '\n' ' ')"
for ip in $IPS; do
  echo "=== $ip ==="
  if PGHOSTADDR="$ip" timeout 40 "$PSQL" -w "$URL" -c "$SQL" >/dev/null 2>&1; then
    echo "OK (<40s)"
  else
    echo "STALL/TIMEOUT (path to this IP is bad)"
  fi
done