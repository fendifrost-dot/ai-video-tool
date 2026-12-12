import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings  # noqa: E402


def test_every_method_file_matches_its_pin():
    pins = json.loads(settings.LOCKS.read_text())
    files = {p.relative_to(settings.ROOT).as_posix(): settings.sha256(p)
             for p in settings.ROOT.glob("*/method_settings/*.json")}
    assert files == pins


def test_outputs_are_never_overwritten(tmp_path):
    (tmp_path / "a.mp4").write_bytes(b"x")
    shot = settings.Shot("m", {}, {"output": "a.mp4"}, tmp_path)
    with pytest.raises(SystemExit):
        shot.out("output")
