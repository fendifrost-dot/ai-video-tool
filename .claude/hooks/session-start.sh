#!/bin/bash
# Puts docs/PROBLEM_INDEX.md (symptom -> the tool that already fixed it) in front of every AVT session, local and cloud,
# at start, resume, clear and compact. Fendi, 13 Nov 2026: agents kept re-solving problems the YSL notes had already
# solved. Prints only; installs nothing; never fails the session.
set -uo pipefail
idx="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}/docs/PROBLEM_INDEX.md"
if [ -f "$idx" ]; then
  echo "AVT PROBLEM INDEX (docs/PROBLEM_INDEX.md). Look up the symptom here BEFORE solving it; use the proven tool first."
  echo
  cat "$idx"
else
  echo "AVT: docs/PROBLEM_INDEX.md is missing on this checkout. Read it from main before solving any visible problem."
fi
# The order of steps for a shot with him in a generated place (Fendi, 30 Nov 2026: a step written one level down in
# the recipes was skipped on Meditate and eight paid generations were built on it).
ord="$(dirname "$idx")/PERFORMANCE_SHOT_ORDER.md"
if [ -f "$ord" ]; then
  echo
  echo "AVT ORDER OF STEPS (docs/PERFORMANCE_SHOT_ORDER.md). Tick every step in chat, with its evidence, BEFORE a paid call."
  echo
  cat "$ord"
fi
exit 0
