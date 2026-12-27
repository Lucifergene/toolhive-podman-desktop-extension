#!/usr/bin/env bash
#
# Restart Podman Desktop with this extension loaded straight from source and
# the DevTools protocol open, then leave it on the MCP Servers panel.
#
#   --extension-folder     loads packages/backend directly; no OCI image, no
#                          registry, and none of the auth errors that come from
#                          pointing the "Install custom..." dialog at a
#                          localhost image reference.
#   --remote-debugging-port lets e2e/smoke.mjs drive the UI.
#
# Requires extensions.developmentMode=true in Podman Desktop's settings.json
# (Settings > Preferences > Extensions > Development mode).
#
# Usage: npm run build && bash e2e/start-dev.sh

set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXT="$REPO/packages/backend"
PORT="${PD_CDP_PORT:-9222}"

if [[ ! -f "$EXT/dist/extension.js" ]]; then
  echo "ERROR: $EXT/dist/extension.js missing — run 'npm run build' first" >&2
  exit 1
fi

# Quitting Podman Desktop can take the podman machine down with it. Without a
# runtime, thv's /health answers 503 and every failure downstream looks like an
# extension bug, so fail loudly here instead.
if ! podman ps >/dev/null 2>&1; then
  echo "podman is not reachable - starting the machine…"
  podman machine start 2>&1 | tail -1
  podman ps >/dev/null 2>&1 || { echo "ERROR: podman still unreachable; start it before testing" >&2; exit 1; }
fi

echo "Quitting Podman Desktop…"
osascript -e 'quit app "Podman Desktop"' 2>/dev/null || true
for _ in $(seq 1 20); do
  pgrep -f "Podman Desktop.app/Contents" >/dev/null || break
  sleep 1
done
pgrep -f "Podman Desktop.app/Contents" >/dev/null && pkill -f "Podman Desktop.app/Contents" || true
sleep 2

echo "Launching with --extension-folder $EXT"
open -a "Podman Desktop" --args --remote-debugging-port="$PORT" --extension-folder "$EXT"

for i in $(seq 1 60); do
  if curl -s --max-time 2 "http://localhost:$PORT/json/version" >/dev/null 2>&1; then
    echo "CDP ready on port $PORT after ${i}s"
    exit 0
  fi
  sleep 1
done

echo "ERROR: CDP never came up on port $PORT" >&2
exit 1
