#!/usr/bin/env bash
# Restart Podman Desktop with CDP enabled and without loading an extension from source.
# Install the published OCI extension from the Extensions UI after this command returns.

set -euo pipefail

PORT="${PD_CDP_PORT:-9222}"

echo "Quitting Podman Desktop…"
osascript -e 'quit app "Podman Desktop"' 2>/dev/null || true
for _ in $(seq 1 30); do
  if ! pgrep -f "Podman Desktop.app/Contents/MacOS/Podman Desktop" >/dev/null; then
    break
  fi
  sleep 1
done
if pgrep -f "Podman Desktop.app/Contents/MacOS/Podman Desktop" >/dev/null; then
  echo "ERROR: Podman Desktop did not quit cleanly; refusing to force-kill it" >&2
  exit 1
fi

echo "Launching Podman Desktop with CDP only (no --extension-folder)…"
open -a "Podman Desktop" --args --remote-debugging-port="$PORT"

for i in $(seq 1 60); do
  if curl -fsS --max-time 2 "http://localhost:$PORT/json/version" >/dev/null 2>&1; then
    echo "CDP ready on port $PORT after ${i}s"
    break
  fi
  sleep 1
done

if ! curl -fsS --max-time 2 "http://localhost:$PORT/json/version" >/dev/null 2>&1; then
  echo "ERROR: CDP never came up on port $PORT" >&2
  exit 1
fi

echo "Waiting for Podman after the Desktop restart…"
machine_start_attempted=0
for i in $(seq 1 90); do
  if podman ps >/dev/null 2>&1; then
    echo "Podman ready after ${i}s"
    exit 0
  fi

  if [[ "$machine_start_attempted" == 0 ]]; then
    machine_state="$(podman machine list --format '{{.Running}}' 2>/dev/null | tail -n 1 || true)"
    if [[ "$machine_state" == "false" ]]; then
      echo "Podman machine is stopped; starting it…"
      podman machine start || true
      machine_start_attempted=1
    fi
  fi
  sleep 1
done

echo "ERROR: Podman did not become reachable after the Desktop restart" >&2
exit 1
