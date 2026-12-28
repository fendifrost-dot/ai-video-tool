"""Local-only guards for the Cinetic finishing module.

Refuse remote URLs, credentials, catalog downloads, and Remotion. Paths in job
settings are refused by the native planner; this module still refuses a URL if
a CLI caller passes one.
"""
from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import urlsplit

ALLOWED_FONT_NAMES = ("Inter", "DejaVu Sans", "Liberation Sans")

FONT_CANDIDATES = {
    "Inter": (
        "/usr/share/fonts/truetype/macos/Inter-Regular.ttf",
        "/usr/share/fonts/truetype/inter/Inter-Regular.ttf",
        "/Library/Fonts/Inter-Regular.ttf",
        str(Path.home() / "Library/Fonts/Inter-Regular.ttf"),
    ),
    "DejaVu Sans": (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/TTF/DejaVuSans.ttf",
    ),
    "Liberation Sans": (
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        "/usr/share/fonts/liberation/LiberationSans-Regular.ttf",
    ),
}


class GuardError(ValueError):
    pass


def refuse_remote(value: str, label: str = "input") -> str:
    text = str(value).strip()
    parsed = urlsplit(text)
    if parsed.scheme in ("http", "https", "ftp", "s3", "gs") or text.startswith("//"):
        raise GuardError(f"{label} must be a local file; a remote URL is refused")
    if "@" in text and parsed.scheme:
        raise GuardError(f"{label} must not carry credentials")
    return text


def local_file(path: str | Path, label: str = "input") -> Path:
    refuse_remote(str(path), label)
    resolved = Path(path).expanduser().resolve()
    if not resolved.is_file():
        raise GuardError(f"{label} is not a local file")
    return resolved


def resolve_font(name: str | None) -> Path:
    wanted = name or "Inter"
    if wanted not in ALLOWED_FONT_NAMES:
        raise GuardError(f"font must be one of {', '.join(ALLOWED_FONT_NAMES)}")
    extra = os.environ.get("AVT_CINETIC_FONT")
    candidates = []
    if extra:
        refuse_remote(extra, "AVT_CINETIC_FONT")
        candidates.append(extra)
    candidates.extend(FONT_CANDIDATES[wanted])
    for candidate in candidates:
        path = Path(candidate)
        if path.is_file():
            return path.resolve()
    # Fall through the allowlist so a worker without Inter still renders.
    for fallback in ALLOWED_FONT_NAMES:
        if fallback == wanted:
            continue
        for candidate in FONT_CANDIDATES[fallback]:
            path = Path(candidate)
            if path.is_file():
                return path.resolve()
    raise GuardError("no allowed local sans font is installed")


def studio_scripts() -> Path:
    root = Path(__file__).resolve().parents[2] / "vendor" / "cinetic-studio" / "scripts"
    if not root.is_dir():
        raise GuardError("vendored Cinetic Studio scripts are missing")
    return root
