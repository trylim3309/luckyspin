#!/bin/bash
# Stop the Next dev server cleanly; SIGINT-then-SIGKILL fallback; verify orphans gone.
set -u
PIDS=$(pgrep -f 'next dev|next-server' 2>/dev/null)
if [ -z "$PIDS" ]; then
  echo "No next dev processes running."
  exit 0
fi
echo "Stopping: $PIDS"
for p in $PIDS; do kill "$p" 2>/dev/null && echo "  sent SIGTERM to $p"; done
sleep 3
LEFT=$(pgrep -f 'next dev|next-server' 2>/dev/null)
if [ -n "$LEFT" ]; then
  echo "Still alive after 3s ($LEFT) — escalating."
  for p in $LEFT; do kill -9 "$p" 2>/dev/null && echo "  sent SIGKILL to $p"; done
  sleep 2
fi
if pgrep -f 'next dev|next-server' >/dev/null 2>&1; then
  echo "⚠️ Some processes could not be stopped — check with: pgrep -fl next"
  exit 1
fi
echo "✅ Clean: no next processes remain."