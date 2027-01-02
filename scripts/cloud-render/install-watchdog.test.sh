#!/bin/bash
# The installer watchdog must own its sleep, stop a hung test, and leave no sleep behind.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WATCHDOG="$ROOT/scripts/cloud-render/install-watchdog.sh"
INSTALLER="$ROOT/scripts/cloud-render/install-mac.sh"

if ! command -v shellcheck >/dev/null 2>&1; then
  echo "shellcheck is required for the installer watchdog test" >&2
  exit 1
fi
shellcheck -x "$WATCHDOG" "$INSTALLER" "$0"

# shellcheck source=install-watchdog.sh disable=SC1091
source "$WATCHDOG"

sleep 30 &
hung_pid=$!
start_install_watchdog "$hung_pid" 1
watch_pid=$INSTALL_WATCH_PID
deadline=$((SECONDS + 5))
while kill -0 "$hung_pid" 2>/dev/null; do
  if [ "$SECONDS" -ge "$deadline" ]; then
    kill "$hung_pid" 2>/dev/null || true
    stop_install_watchdog "$watch_pid"
    echo "watchdog did not stop the hung test" >&2
    exit 1
  fi
  sleep 0.1
done
stop_install_watchdog "$watch_pid"

sleep 2 &
short_pid=$!
start_install_watchdog "$short_pid" 30
watch_pid=$INSTALL_WATCH_PID
wait "$short_pid"
stop_install_watchdog "$watch_pid"
if kill -0 "$watch_pid" 2>/dev/null; then
  echo "watchdog was still running after the test ended" >&2
  exit 1
fi
if pgrep -P "$watch_pid" >/dev/null 2>&1; then
  echo "watchdog left a child process behind" >&2
  exit 1
fi

echo "installer watchdog test passed"
