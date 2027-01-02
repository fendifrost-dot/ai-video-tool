#!/bin/bash
# Install avt-cloud-render and the blender PATH shim on the Mac Studio (user workhard).
# Does not need an Anthropic API key and does not change Claude Max.
# Does not run a local Blender render. The verify step is a tiny cloud render.
set -euo pipefail

if [ "$(uname -s)" != "Darwin" ]; then
  echo "install-mac.sh is for the Mac Studio. This machine is $(uname -s)." >&2
  exit 2
fi

PAIR_CODE=""
if [ "${1:-}" = "--pair" ]; then
  PAIR_CODE="${2:-}"
  if [ -z "$PAIR_CODE" ]; then
    echo "install-mac.sh --pair needs the pairing code from create_machine_pairing_code." >&2
    exit 2
  fi
fi

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
HOME_DIR="${HOME:-/Users/workhard}"
BIN="$HOME_DIR/.local/bin"
SHIM_DIR="$HOME_DIR/.avt/bin"
CONF_DIR="$HOME_DIR/.config/avt"
CONF="$CONF_DIR/cloud-render.env"
REPO_LINK="$HOME_DIR/Projects/ai-video-tool"

mkdir -p "$BIN" "$SHIM_DIR" "$CONF_DIR"

NODE="$(command -v node || true)"
if [ -z "$NODE" ]; then
  echo "node is required on PATH" >&2
  exit 2
fi

cat > "$BIN/avt-cloud-render" <<EOF
#!/bin/bash
set -euo pipefail
if [ -f "$CONF" ]; then
  set -a
  # shellcheck disable=SC1090
  source "$CONF"
  set +a
fi
exec "$NODE" "$ROOT/scripts/cloud-render/avt-cloud-render.mjs" "\$@"
EOF
chmod 755 "$BIN/avt-cloud-render"
ln -sfn "$BIN/avt-cloud-render" "$BIN/cloud-blender"

REAL_BLENDER="${AVT_BLENDER_REAL:-}"
if [ -z "$REAL_BLENDER" ]; then
  for app in "/Applications/Blender 5.3.app/Contents/MacOS/Blender" "/Applications/Blender.app/Contents/MacOS/Blender"; do
    if [ -x "$app" ]; then REAL_BLENDER="$app"; break; fi
  done
fi

install -m 755 "$ROOT/scripts/cloud-render/blender" "$SHIM_DIR/blender"

if [ ! -f "$CONF" ]; then
  cat > "$CONF" <<EOF
# AVT cloud Blender. Do not paste this file into chat.
# AVT_BATCH_SECRET=   # 64 hex characters from AVT Settings → Machine credentials
AVT_CLOUD_RENDER_WORKER=gcp-l4-blender
AVT_BLENDER_REAL=${REAL_BLENDER}
AVT_CLOUD_RENDER=$BIN/avt-cloud-render
EOF
  chmod 600 "$CONF"
else
  grep -q '^AVT_BLENDER_REAL=' "$CONF" || echo "AVT_BLENDER_REAL=${REAL_BLENDER}" >> "$CONF"
  grep -q '^AVT_CLOUD_RENDER=' "$CONF" || echo "AVT_CLOUD_RENDER=$BIN/avt-cloud-render" >> "$CONF"
  grep -q '^AVT_CLOUD_RENDER_WORKER=' "$CONF" || echo "AVT_CLOUD_RENDER_WORKER=gcp-l4-blender" >> "$CONF"
fi

PROFILE=""
for candidate in "$HOME_DIR/.zprofile" "$HOME_DIR/.zshrc" "$HOME_DIR/.bash_profile"; do
  if [ -f "$candidate" ]; then PROFILE="$candidate"; break; fi
done
if [ -z "$PROFILE" ]; then
  PROFILE="$HOME_DIR/.zprofile"
  touch "$PROFILE"
fi
LINE='export PATH="$HOME/.avt/bin:$HOME/.local/bin:$PATH"'
if ! grep -Fqs "$LINE" "$PROFILE"; then
  printf '\n# AVT cloud Blender: headless blender goes to gcp-l4-blender\n%s\n' "$LINE" >> "$PROFILE"
fi

echo "Installed:"
echo "  $BIN/avt-cloud-render"
echo "  $BIN/cloud-blender"
echo "  $SHIM_DIR/blender"
echo "  $CONF"
echo "Open a new shell so PATH puts $SHIM_DIR first."
echo

# shellcheck disable=SC1090
set -a
source "$CONF"
set +a

if [ -n "$PAIR_CODE" ]; then
  echo "Pairing this Mac. The pairing code and the credential are not printed."
  if ! "$NODE" "$ROOT/scripts/cloud-render/pair-mac.mjs" "$PAIR_CODE"; then
    echo "Pairing failed. The secret was not printed." >&2
    exit 1
  fi
else
  echo "Checking the AVT machine credential. The secret is not printed."
  if ! "$NODE" "$ROOT/scripts/cloud-render/write-credential.mjs"; then
    echo "No working credential on this Mac. Create a pairing code with create_machine_pairing_code, then run:"
    echo "  bash scripts/cloud-render/install-mac.sh --pair CODE"
    echo "The secret is not printed."
    exit 0
  fi
fi
set -a
# shellcheck disable=SC1090
source "$CONF"
set +a
chmod 600 "$CONF"

if [ -n "$REAL_BLENDER" ]; then
  version_out="$("$SHIM_DIR/blender" --version 2>&1 || true)"
  if ! printf '%s\n' "$version_out" | grep -q 'Blender'; then
    echo "blender --version did not print a Blender version. The shim is not ready." >&2
    exit 1
  fi
  echo "Shim version check: $(printf '%s\n' "$version_out" | head -n 1)"
fi

echo "Running the tiny cloud test render (gcp-l4-blender). This does not use the Mac's Blender."
WORKDIR="$(mktemp -d "${TMPDIR:-/tmp}/avt-cloud-render-test.XXXXXX")"
cd "$WORKDIR"
# About 12 minutes. An older installer polled a canceled job with no limit.
"$BIN/avt-cloud-render" --test &
test_pid=$!
sleep 720 &
sleep_pid=$!
(
  wait "$sleep_pid"
  kill -TERM "$test_pid" 2>/dev/null || true
) &
watch_pid=$!
set +e
wait "$test_pid"
test_status=$?
set -e
kill "$sleep_pid" 2>/dev/null || true
kill "$watch_pid" 2>/dev/null || true
wait "$sleep_pid" 2>/dev/null || true
wait "$watch_pid" 2>/dev/null || true
if [ "$test_status" -ne 0 ]; then
  echo "The cloud test render failed or passed 12 minutes. Read the error above." >&2
  exit 1
fi
if [ ! -f "$WORKDIR/out/cube.png" ] && [ ! -f "$WORKDIR/out/cube0001.png" ] && ! ls "$WORKDIR/out"/cube*.png >/dev/null 2>&1; then
  echo "The job finished but no cube PNG landed in $WORKDIR/out. Check the zip contents." >&2
  ls -la "$WORKDIR/out" || true
  exit 1
fi
echo "Cloud test render wrote:"
ls -la "$WORKDIR/out"
echo "Done. Claude Code on this Mac should call avt-cloud-render, or blender -b with the shim first on PATH."
