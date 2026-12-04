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
exit 0
