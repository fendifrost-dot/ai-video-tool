#!/usr/bin/env python3
"""Deterministic kinetic lyric / title film from a JSON brief. $0. Local only.

Fine edits are code: change a line in the brief and render again. The song, when
given, is a local file. Catalog recordings are not downloaded. Remotion is not used.
"""
from __future__ import annotations

import argparse
import json
import sys
import wave
from pathlib import Path

import numpy as np
import skia as sk

from guard import GuardError, local_file, resolve_font, studio_scripts

sys.path.insert(0, str(studio_scripts()))
import fx  # noqa: E402
import kinetic as kn  # noqa: E402
import lettering as lt  # noqa: E402
import stage  # noqa: E402

INK = 0xFFF4F0E6
ACCENT = 0xFFE8C36A
FIELD_A = np.array([18, 22, 32], np.uint8)
FIELD_B = np.array([42, 28, 22], np.uint8)


def _need(brief: dict, key: str):
    if key not in brief:
        raise GuardError(f"this film did not set {key}")
    return brief[key]


def parse_brief(raw: dict) -> dict:
    if not isinstance(raw, dict):
        raise GuardError("the brief must be an object")
    seconds = float(_need(raw, "seconds"))
    width = int(_need(raw, "width"))
    height = int(_need(raw, "height"))
    fps = int(_need(raw, "fps"))
    bpm = float(_need(raw, "bpm"))
    lines = _need(raw, "lines")
    if not (2 <= seconds <= 38):
        raise GuardError("seconds must be from 2 to 38")
    if width % 2 or height % 2 or min(width, height) < 160:
        raise GuardError("width and height must be even and at least 160")
    if fps not in (24, 25, 30, 60):
        raise GuardError("fps must be 24, 25, 30, or 60")
    if not (40 <= bpm <= 200):
        raise GuardError("bpm must be from 40 to 200")
    if not isinstance(lines, list) or not lines:
        raise GuardError("a titles film names its lines")
    parsed = []
    last = -1.0
    for item in lines:
        if not isinstance(item, dict) or "t" not in item or "text" not in item:
            raise GuardError("each line needs t and text")
        text = str(item["text"]).strip()
        t = float(item["t"])
        if not text or "\n" in text:
            raise GuardError("each line is one visible row of copy")
        if t < last:
            raise GuardError("line times must not go backwards")
        if t >= seconds:
            raise GuardError("a line starts inside the film")
        last = t
        parsed.append({"t": t, "text": text, "title": bool(item.get("title"))})
    font_name = raw.get("font", "Inter")
    if not isinstance(font_name, str):
        raise GuardError("font must be a name, not a path")
    return {
        "seconds": seconds,
        "width": width,
        "height": height,
        "fps": fps,
        "bpm": bpm,
        "font": font_name,
        "lines": parsed,
        "handoff_at": float(raw["handoff_at"]) if "handoff_at" in raw else seconds * 0.48,
    }


def _plate(width: int, height: int, color: np.ndarray) -> np.ndarray:
    img = np.empty((height, width, 3), np.uint8)
    img[:] = color
    yy = np.linspace(0, 1, height, dtype=np.float32)[:, None, None]
    return np.clip(img.astype(np.float32) * (0.72 + 0.28 * (1 - yy)), 0, 255).astype(np.uint8)


def _draw_type(rgb: np.ndarray, phrase: kn.Phrase, t: float, start: float, title: bool) -> np.ndarray:
    height, width = rgb.shape[:2]
    groups = phrase.run.text.split()
    starts = [start + i * 0.12 for i in range(len(groups))]
    words = phrase.at(t, starts, duration=0.28, lead=0.04)
    surface = sk.Surface(width, height)
    canvas = surface.getCanvas()
    canvas.clear(sk.ColorTRANSPARENT)
    color = ACCENT if title else INK
    for word in words:
        word.draw(canvas, color, lift=18, blur=1.4)
    snap = surface.makeImageSnapshot()
    arr = np.frombuffer(snap.tobytes(), dtype=np.uint8).reshape(height, width, 4)
    alpha = arr[:, :, 3:4].astype(np.float32) / 255.0
    rgb_type = arr[:, :, :3][:, :, ::-1].astype(np.float32)
    out = rgb.astype(np.float32) * (1.0 - alpha) + rgb_type * alpha
    return np.clip(out, 0, 255).astype(np.uint8)


def build_scene(brief: dict, font: Path):
    width, height = brief["width"], brief["height"]
    plate_a = _plate(width, height, FIELD_A)
    plate_b = _plate(width, height, FIELD_B)
    order = np.linspace(0, 1, width, dtype=np.float32)[None, :] * np.ones((height, 1), np.float32)
    front = fx.Front.from_mask(order, cell=18, jitter=0.04, seed=7)
    laid = []
    for item in brief["lines"]:
        size = 78 if item["title"] else 64
        if item["title"]:
            run = kn.title(str(font), item["text"], size=size, frame=(width, height), center=(0.5, 0.46), margin=0.08)
        else:
            run = lt.caption(str(font), item["text"], frame=(width, height), size=min(size, 78), y=0.46)
        laid.append((item["t"], item["title"], kn.Phrase(run)))

    def current(t: float):
        chosen = laid[0]
        for item in laid:
            if t + 1e-9 >= item[0]:
                chosen = item
            else:
                break
        return chosen

    handoff = brief["handoff_at"]
    bpm = brief["bpm"]

    def scene(t, frame):
        if t < handoff:
            rgb = plate_a.copy()
        elif t < handoff + 0.8:
            progress = stage.phase(t, handoff, handoff + 0.8)
            rgb = front.cut(plate_a, plate_b, progress, softness=0.03, width=0.06)
            if rgb.shape[-1] == 4:
                rgb = rgb[:, :, :3]
        else:
            rgb = plate_b.copy()
        beat = (t * bpm / 60.0) % 1.0
        if beat < 0.08:
            y = int(height * 0.58)
            rgb[y : y + 3, int(width * 0.18) : int(width * 0.82)] = (232, 195, 106)
        start, title, phrase = current(t)
        return _draw_type(rgb, phrase, t, start, title)

    return scene


def write_original_bed(path: Path, seconds: float, bpm: float) -> None:
    rate = 48000
    n = int(round(seconds * rate))
    t = np.arange(n) / rate
    bed = 0.045 * np.sin(2 * np.pi * 110 * t) + 0.03 * np.sin(2 * np.pi * 164.81 * t)
    kick = np.zeros(n, np.float32)
    beat_n = int(round(rate * 60.0 / bpm))
    env = np.exp(-np.arange(int(0.12 * rate)) / (0.035 * rate)).astype(np.float32)
    click = np.sin(2 * np.pi * 70 * np.arange(len(env)) / rate).astype(np.float32) * env
    for i in range(0, n, beat_n):
        kick[i : i + len(click)] += click[: max(0, min(len(click), n - i))]
    mono = np.clip(bed + 0.22 * kick, -0.95, 0.95).astype(np.float32)
    stereo = np.stack([mono, mono], axis=1)
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(2)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        pcm = np.clip(stereo * 32767, -32767, 32767).astype("<i2")
        wav.writeframes(pcm.tobytes())


def render_film(brief_raw: dict, out: Path, *, song: str | Path | None = None, work: Path | None = None) -> dict:
    brief = parse_brief(brief_raw)
    font = resolve_font(brief["font"])
    lt.check_face(str(font))
    out = Path(out)
    if out.exists():
        raise GuardError("the output path already exists")
    work = Path(work) if work else out.parent
    work.mkdir(parents=True, exist_ok=True)
    picture = work / "cinetic_picture.mp4"
    bed = work / "cinetic_bed.wav"
    if picture.exists():
        picture.unlink()
    if song:
        song_path = local_file(song, "song")
        bed_arg: tuple[str, float] | str = (str(song_path), 0.0)
        audio = "song"
    else:
        if bed.exists():
            bed.unlink()
        write_original_bed(bed, brief["seconds"], brief["bpm"])
        bed_arg = (str(bed), 0.0)
        audio = "original_bed"
    scene = build_scene(brief, font)
    stage.render(
        scene,
        picture,
        brief["seconds"],
        width=brief["width"],
        height=brief["height"],
        fps=brief["fps"],
        samples=1,
        crf=18,
        threads=4,
    )
    stage.finish(picture, out, brief["seconds"], brief["fps"], bed_arg, fade=0.6, lufs=-14.5)
    return {
        "kind": "cinetic",
        "mode": "titles",
        "out": str(out),
        "seconds": brief["seconds"],
        "width": brief["width"],
        "height": brief["height"],
        "fps": brief["fps"],
        "audio": audio,
        "font": font.name,
        "lines": len(brief["lines"]),
        "catalog_download": False,
        "remotion": False,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--brief", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--song")
    parser.add_argument("--work")
    args = parser.parse_args()
    try:
        brief = json.loads(local_file(args.brief, "brief").read_text(encoding="utf-8"))
        report = render_film(brief, Path(args.out), song=args.song, work=Path(args.work) if args.work else None)
    except (GuardError, ValueError, FileExistsError) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
    print(json.dumps(report))


if __name__ == "__main__":
    main()
