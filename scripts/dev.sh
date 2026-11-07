#!/bin/bash
# Safe development start: refuses to create a duplicate Next dev server,
# starts it detached with a log, and prints how to stop/diagnose.
set -u
cd "$(dirname "$0")/.."

if lsof -nP -iTCP:3000 -sTCP:LISTEN 2>/dev/null | grep -q LISTEN; then
  PID=$(lsof -nP -iTCP:3000 -sTCP:LISTEN 2>/dev/null | awk 'NR>1{print $2}' | head -1)
  echo "❌ A dev server is already running on :3000 (pid $PID)."
  echo "   Stop it first:  bash scripts/dev-stop.sh"
  exit 1
fi

nohup npm run dev > /tmp/luckyspin-dev.log 2>&1 &
echo "Started. Log: /tmp/luckyspin-dev.log   (next runs detached; browser tabs will use it)"
echo "Stop with:  bash scripts/dev-stop.sh"
echo "Status:     scripts/diag/diag-resources.sh"