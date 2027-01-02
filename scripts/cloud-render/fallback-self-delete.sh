#!/bin/bash
# Fallback L4 safety net. After 30 minutes with no render job and no worker heartbeat
# activity, delete this instance. The boot disk is marked auto-delete first.
set -euo pipefail

meta() {
  curl -sf -H "Metadata-Flavor: Google" "http://metadata.google.internal/computeMetadata/v1/$1"
}

NAME="$(meta instance/name)"
case "$NAME" in
  gcp-l4-fb-*) ;;
  *) exit 0 ;;
esac

ZONE="$(meta instance/zone)"
ZONE="${ZONE##*/}"
PROJECT="$(meta project/project-id)"
IDLE_LIMIT="${AVT_FALLBACK_IDLE_SECONDS:-1800}"
STAMP="/var/run/avt-fallback-activity"
date +%s > "$STAMP"

busy() {
  if pgrep -f "[B]lender|[b]lender" >/dev/null 2>&1; then
    return 0
  fi
  # A worker heartbeat or job line is activity. An idle poll is not.
  if journalctl -u avt-blender-worker --since "2 min ago" --no-pager 2>/dev/null | grep -Eq '"event":"(done|fail|progress|heartbeat)"|heartbeat'; then
    return 0
  fi
  if [ -f /var/log/avt-worker.log ] && find /var/log/avt-worker.log -mmin -2 | grep -q .; then
    if grep -Eq '"event":"(done|fail)"|heartbeat' /var/log/avt-worker.log; then
      return 0
    fi
  fi
  return 1
}

delete_self() {
  local token disk
  token="$(curl -sf -H "Metadata-Flavor: Google" \
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token" \
    | sed -n 's/.*"access_token"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
  disk="$(meta instance/disks/0/device-name)"
  curl -sf -X POST -H "Authorization: Bearer ${token}" \
    "https://compute.googleapis.com/compute/v1/projects/${PROJECT}/zones/${ZONE}/instances/${NAME}/setDiskAutoDelete?deviceName=${disk}&autoDelete=true" \
    >/dev/null || true
  curl -sf -X DELETE -H "Authorization: Bearer ${token}" \
    "https://compute.googleapis.com/compute/v1/projects/${PROJECT}/zones/${ZONE}/instances/${NAME}" \
    >/dev/null
}

while true; do
  now="$(date +%s)"
  if busy; then
    echo "$now" > "$STAMP"
  else
    last="$(cat "$STAMP" 2>/dev/null || echo "$now")"
    if [ $((now - last)) -ge "$IDLE_LIMIT" ]; then
      delete_self
      exit 0
    fi
  fi
  sleep 30
done
