"""Synthetic relight passes for guide_fixture's synthetic take: nothing here is footage of anybody.

A relight reads two pictures a frame that a separate tool makes from his take: a NORMAL pass and a BASE COLOUR
pass, at a crop's own size. make_passes() writes the two as videos for guide_fixture.frame()'s plain figure, the
way such passes are filed in a project (x264 4:4:4, BT.709, limited range, one picture for each take frame):

  the normal pass     the head is a ball (its surface turns away toward its outline), the neck and body face the
                      camera. Stored as value = (n + 1) / 2 x 255, x to the right, y up the frame, z to the camera;
  the base colour     the take's own colour with a made-up room light divided out: a level and a little more light
                      from the right and from above. So his "room's light" is known, and a test can check the
                      relight read it back.

Needs numpy and OpenCV (the worker's Python has both) and ffmpeg. No Blender in it.

  python relight_fixture.py OUT_DIR COUNT WIDTH HEIGHT CROP_X CROP_Y CROP_W CROP_H     (AVT_FFMPEG names ffmpeg)
"""
import os
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guide_fixture as G  # noqa: E402

# the made-up room: shading = LEVEL + RIGHT x nx + ABOVE x ny, the same on red, green and blue
ROOM = {"level": 1.3, "right": 0.3, "above": 0.2}


def normals_of(width, height):
    """The figure's surface direction on every pixel of the take's frame: (height, width, 3) of x, y, z."""
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float64)
    u, v = (xx + 0.5) / width, (yy + 0.5) / height
    normal = np.zeros((height, width, 3), np.float64)
    normal[..., 2] = 1.0
    # the head as a ball: its outline is where the ellipse ends
    hx = (u - G.HEAD["cx"]) / G.HEAD["rx"]
    hy = (v - G.HEAD["cy"]) / G.HEAD["ry"]
    inside = hx * hx + hy * hy < 1.0
    hz = np.sqrt(np.clip(1.0 - hx * hx - hy * hy, 0.0, 1.0))
    normal[inside] = np.dstack([hx, -hy, hz])[inside]
    return normal / np.linalg.norm(normal, axis=2, keepdims=True)


def make_passes(folder, count, width=270, height=480, crop=(0, 0, 270, 480), ffmpeg="ffmpeg"):
    """Write normal.mp4 and base.mp4 into `folder` for take frames 1 to `count`. `crop` is x, y, width, height
    in pixels of the take's frame. Returns the two paths."""
    os.makedirs(folder, exist_ok=True)
    x0, y0, cw, ch = crop
    normal = normals_of(width, height)
    shading = ROOM["level"] + ROOM["right"] * normal[..., 0] + ROOM["above"] * normal[..., 1]
    packed = np.round((normal[y0:y0 + ch, x0:x0 + cw] + 1.0) * 0.5 * 255.0).astype(np.uint8)
    lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
    srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.clip(v, 0.0, None) ** (1.0 / 2.4) - 0.055)
    bases = []
    for index in range(1, count + 1):
        take = G.frame(index, width, height)[..., :3].astype(np.float64) / 255.0
        base = srgb(np.clip(lin(take) / shading[..., None], 0.0, 1.0))
        bases.append(np.round(base[y0:y0 + ch, x0:x0 + cw] * 255.0).astype(np.uint8))
    quiet = [ffmpeg, "-hide_banner", "-nostdin", "-v", "error", "-y"]
    out = []
    for name, frames in (("normal.mp4", [packed] * count), ("base.mp4", bases)):
        path = os.path.join(folder, name)
        subprocess.run(quiet + ["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{cw}x{ch}", "-r", "24", "-i", "-", "-an",
                                "-vf", "scale=in_range=pc:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int+bicubic,format=yuv444p",
                                "-colorspace", "bt709", "-color_range", "tv", "-c:v", "libx264", "-crf", "4", "-pix_fmt", "yuv444p", path],
                       input=b"".join(f.tobytes() for f in frames), check=True)
        out.append(path)
    return tuple(out)


if __name__ == "__main__":
    out, n = sys.argv[1], int(sys.argv[2])
    size = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (270, 480)
    crop = tuple(int(v) for v in sys.argv[5:9]) if len(sys.argv) > 8 else (0, 0, size[0], size[1])
    print(" ".join(make_passes(out, n, size[0], size[1], crop, ffmpeg=os.environ.get("AVT_FFMPEG") or "ffmpeg")))
