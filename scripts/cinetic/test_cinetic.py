#!/usr/bin/env python3
"""Synthetic checks for the Cinetic finishing module. No paid call and no real footage."""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))

import guard  # noqa: E402
import pace  # noqa: E402


def raises(fn, text: str) -> None:
    try:
        fn()
    except (guard.GuardError, ValueError, SystemExit) as exc:
        if text not in str(exc):
            raise SystemExit(f"expected {text!r} in {exc}")
        return
    raise SystemExit(f"expected a refusal containing {text!r}")


def tiny_clip(path: Path) -> None:
    subprocess.run(
        [
            "ffmpeg", "-nostdin", "-v", "error", "-y",
            "-f", "lavfi", "-i", "color=c=black:s=320x240:d=2:r=24",
            "-f", "lavfi", "-i", "sine=f=440:d=2",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
            str(path),
        ],
        check=True,
    )


def main() -> None:
    raises(lambda: guard.refuse_remote("https://example.com/a.mp4", "clip"), "remote URL")
    raises(lambda: guard.local_file("https://example.com/a.mp4", "clip"), "remote URL")
    raises(lambda: guard.resolve_font("Comic Sans"), "font must be one of")
    font = guard.resolve_font("Inter")
    assert font.is_file()
    scripts = guard.studio_scripts()
    assert (scripts / "tempo.py").is_file()
    assert (scripts / "kinetic.py").is_file()
    notice = (ROOT / "vendor" / "CINETIC_NOTICE.md").read_text(encoding="utf-8")
    assert "MIT" in notice
    assert "ba59853731b5c1a8053fcdc979120f62921ce040" in notice
    license_text = (ROOT / "vendor" / "cinetic-studio" / "LICENSE.txt").read_text(encoding="utf-8")
    assert "Leonxlnx" in license_text

    with tempfile.TemporaryDirectory() as tmp:
        clip = Path(tmp) / "clip.mp4"
        tiny_clip(clip)
        report = pace.review(clip, tail=0.2)
        assert report["recut"] is False
        assert report["frames"] >= 40
        assert "quiet_runs" in report
        out = Path(tmp) / "pace.json"
        pace_cli = subprocess.run(
            [sys.executable, str(HERE / "pace.py"), "--src", str(clip), "--out", str(out), "--tail", "0.2"],
            check=True,
            capture_output=True,
            text=True,
        )
        assert out.is_file(), pace_cli.stderr
        remote = subprocess.run(
            [sys.executable, str(HERE / "pace.py"), "--src", "https://example.com/a.mp4", "--out", str(Path(tmp) / "no.json")],
            capture_output=True,
            text=True,
        )
        assert remote.returncode != 0
        assert "remote URL" in (remote.stderr + remote.stdout)

        try:
            import skia  # noqa: F401
            import uharfbuzz  # noqa: F401
        except ImportError:
            print("skip titles render: skia/uharfbuzz not installed")
            print("ok")
            return

        import lyric_film

        brief = {
            "seconds": 2,
            "width": 320,
            "height": 480,
            "fps": 24,
            "bpm": 100,
            "font": "Inter",
            "lines": [
                {"t": 0.0, "text": "HOLD THE LINE", "title": True},
                {"t": 1.0, "text": "CUT ON THE BEAT"},
            ],
        }
        raises(lambda: lyric_film.parse_brief({**brief, "lines": []}), "names its lines")
        raises(lambda: lyric_film.parse_brief({k: v for k, v in brief.items() if k != "bpm"}), "did not set bpm")
        film = Path(tmp) / "titles.mp4"
        rendered = lyric_film.render_film(brief, film, work=Path(tmp) / "work")
        assert film.is_file()
        assert rendered["catalog_download"] is False
        assert rendered["audio"] == "original_bed"
        probe = json.loads(
            subprocess.check_output(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(film)]
            )
        )
        assert abs(float(probe["format"]["duration"]) - 2.0) < 0.15

        edited = dict(brief)
        edited["lines"] = [
            {"t": 0.0, "text": "HOLD THE FRAME", "title": True},
            {"t": 1.0, "text": "CUT ON THE BEAT"},
        ]
        film2 = Path(tmp) / "titles_edit.mp4"
        lyric_film.render_film(edited, film2, work=Path(tmp) / "work2")
        assert film2.is_file()
        assert film.read_bytes() != film2.read_bytes()

    print("ok")


if __name__ == "__main__":
    main()
