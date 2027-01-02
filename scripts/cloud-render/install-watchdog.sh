# shellcheck shell=bash
# Watchdog for the Mac installer test. Source this file; do not run it.
# The sleep starts inside the watchdog subshell so that subshell can wait on it
# and kill the sleep when the test ends.

start_install_watchdog() {
  local test_pid="$1"
  local limit_seconds="${2:-720}"
  (
    sleep "$limit_seconds" &
    sleep_pid=$!
    trap 'kill "$sleep_pid" 2>/dev/null || true; wait "$sleep_pid" 2>/dev/null || true' EXIT TERM INT
    wait "$sleep_pid"
    kill -TERM "$test_pid" 2>/dev/null || true
  ) &
  # shellcheck disable=SC2034
  INSTALL_WATCH_PID=$!
}

stop_install_watchdog() {
  local watch_pid="${1:-}"
  if [ -n "$watch_pid" ]; then
    kill "$watch_pid" 2>/dev/null || true
    wait "$watch_pid" 2>/dev/null || true
  fi
}
