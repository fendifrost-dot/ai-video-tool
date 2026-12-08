#!/bin/bash
# Puts docs/PROBLEM_INDEX.md (symptom -> the tool that already fixed it) in front of every AVT session, local and cloud,
# at start, resume, clear and compact. Fendi, 13 Nov 2026: agents kept re-solving problems the YSL notes had already
# solved. Prints only; installs nothing; never fails the session.
# The heading is one short line on purpose: hook output past about 10,000 characters is cut, the test
# scripts/edit/tests/test_problem_index.py holds it under 9,500, and the index's own first lines say what it is for.
set -uo pipefail
idx="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}/docs/PROBLEM_INDEX.md"
if [ -f "$idx" ]; then
  echo "AVT docs/PROBLEM_INDEX.md:"
  cat "$idx"
else
  echo "AVT: docs/PROBLEM_INDEX.md is missing on this checkout. Read it from main before solving any visible problem."
fi
# The order of steps for a shot with him in a generated place (Fendi, 30 Nov 2026: a step written one level down in
# the recipes was skipped on Meditate and eight paid generations were built on it). A pointer only: the page is about
# 5,000 characters and would push the index past the limit, so it is never printed here.
ord="$(dirname "$idx")/PERFORMANCE_SHOT_ORDER.md"
if [ -f "$ord" ]; then
  echo
  echo "Shot with him in a generated place: open docs/PERFORMANCE_SHOT_ORDER.md"
  echo "and tick its steps before a paid call."
fi
# The Meditate build book and the AVT tool catalog (Fendi, 8 Dec 2026: "A folder with Md files that you have to
# reference before executing ... so we quit wasting time and money"; the AVT toolset "should be referenced constantly
# during the video creation process"). Pointers only.
bk="$(dirname "$idx")/videos/meditate/build/README.md"
if [ -f "$bk" ]; then
  echo "Meditate shot: open docs/videos/meditate/build/README.md and tick 01_THE_CHAIN.md before any step."
fi
tl="$(dirname "$idx")/avt-toolset/README.md"
if [ -f "$tl" ]; then
  echo "Every video: docs/avt-toolset/README.md lists every AVT tool; check it before building anything by hand."
fi
exit 0
