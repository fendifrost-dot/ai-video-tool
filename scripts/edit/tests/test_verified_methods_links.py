"""docs/_shared/VERIFIED_METHODS.md is the method registry. A markdown link in it must resolve to a file."""
import os
import re

ROOT = os.path.realpath(os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))
DOC = os.path.join(ROOT, "docs", "_shared", "VERIFIED_METHODS.md")


def test_verified_methods_links_resolve():
    text = open(DOC, encoding="utf-8").read()
    missing = []
    for target in re.findall(r"\[[^\]]*\]\(([^)]+)\)", text):
        target = target.strip()
        if target.startswith(("http://", "https://", "mailto:")):
            continue
        path = target.split("#", 1)[0].strip()
        if not path:
            continue
        resolved = os.path.realpath(os.path.join(os.path.dirname(DOC), path))
        if not resolved.startswith(ROOT + os.sep) and resolved != ROOT:
            missing.append(target + " (outside the repo)")
            continue
        if not os.path.isfile(resolved):
            missing.append(target)
    assert not missing, missing
