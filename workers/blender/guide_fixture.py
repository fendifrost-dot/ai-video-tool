"""A synthetic take for the shot-guide tests: nothing here is footage of anybody.

make_take() writes f_0001.png ... as straight RGBA, the shape of the crane job's card frames: a plain
figure (a head, a neck, a body) on a clear frame, with a soft edge to its matte. Each frame says which
frame it is in its own pixels, so a test can read the take frame back out of a rendered guide:

  the head is one flat colour, head_colour(i), different on every frame;
  a dark bar (the "mouth") sits in the head and moves across it with the frame number.

Needs numpy and OpenCV (the worker's Python has both). No Blender in it.
"""
import os

import numpy as np

# where things are, as shares of the frame
HEAD = {"cx": 0.5, "cy": 0.22, "rx": 0.13, "ry": 0.105}
NECK = {"x0": 0.455, "x1": 0.545, "y0": 0.30, "y1": 0.37}
BODY = {"x0": 0.22, "x1": 0.78, "y0": 0.36, "y1": 1.0}
BODY_COLOUR = (70, 90, 160)          # R, G, B
MOUTH_COLOUR = (20, 20, 20)


def head_colour(index):
    """The head's colour on take frame `index` (1 is the first): R, G, B, each 8 bits. No two of the first
    200 frames share one, and neighbours differ by at least 6 in two channels."""
    i = int(index)
    return (60 + (i * 7) % 180, 230 - (i * 6) % 170, 50 + (i * 13) % 190)


def mouth_centre(index):
    """Where the mouth bar's middle is on take frame `index`, as a share of the frame's width."""
    return HEAD["cx"] + 0.06 * np.sin(int(index) * 0.7)


def frame(index, width, height):
    """One take frame: (height, width, 4) of 8-bit R, G, B, A with a straight alpha."""
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float64)
    u, v = (xx + 0.5) / width, (yy + 0.5) / height
    rgb = np.zeros((height, width, 3), np.float64)
    alpha = np.zeros((height, width), np.float64)
    edge = 1.5 / width

    def lay(inside, colour):
        cover = np.clip(inside / edge + 0.5, 0.0, 1.0)
        for k in range(3):
            rgb[..., k] = rgb[..., k] * (1.0 - cover) + colour[k] * cover
        np.maximum(alpha, cover, out=alpha)

    def box(spec):
        return np.minimum(np.minimum(u - spec["x0"], spec["x1"] - u), np.minimum(v - spec["y0"], spec["y1"] - v) * height / width)

    lay(box(BODY), BODY_COLOUR)
    lay(box(NECK), BODY_COLOUR)
    lay((1.0 - np.hypot((u - HEAD["cx"]) / HEAD["rx"], (v - HEAD["cy"]) / HEAD["ry"])) * HEAD["rx"], head_colour(index))
    mouth = {"x0": mouth_centre(index) - 0.03, "x1": mouth_centre(index) + 0.03, "y0": 0.255, "y1": 0.275}
    cover = np.clip(box(mouth) / edge + 0.5, 0.0, 1.0)
    for k in range(3):
        rgb[..., k] = rgb[..., k] * (1.0 - cover) + MOUTH_COLOUR[k] * cover
    # a clear pixel carries a loud colour: if a render showed it, a test would see it
    rgb[alpha <= 0.0] = (255, 0, 255)
    return np.dstack([np.round(rgb), np.round(alpha * 255.0)]).astype(np.uint8)


def make_take(folder, count, width=270, height=480, start=1):
    """Write `count` frames into `folder`, numbered from `start`. Returns the file names."""
    import cv2

    os.makedirs(folder, exist_ok=True)
    names = []
    for index in range(start, start + count):
        name = "f_%04d.png" % index
        if not cv2.imwrite(os.path.join(folder, name), cv2.cvtColor(frame(index, width, height), cv2.COLOR_RGBA2BGRA)):
            raise OSError(f"the take frame {name} could not be written")
        names.append(name)
    return names


def make_take_videos(folder, count, width=270, height=480, ffmpeg="ffmpeg", take_fps=24, matte_fps=24, matte_count=None, matte_size=None):
    """The same synthetic take as two videos, the way a take and its matte are filed in a project: take.mp4
    holds the frames' colours (frame 1 first) and matte.mp4 their mattes as a grey picture, white where the
    figure is. The take is stored without loss; the matte is stored the way a matte comes back from a
    provider, as ordinary 4:2:0 video in the narrow range. `matte_fps`, `matte_count` and `matte_size` let a
    test file a matte at another rate, of another length or at another size. Returns the two paths."""
    import subprocess

    import cv2

    os.makedirs(folder, exist_ok=True)
    take, matte = os.path.join(folder, "take.mp4"), os.path.join(folder, "matte.mp4")
    frames = [frame(index, width, height) for index in range(1, count + 1)]
    quiet = [ffmpeg, "-hide_banner", "-nostdin", "-v", "error", "-y"]
    subprocess.run(quiet + ["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{width}x{height}", "-r", str(take_fps), "-i", "-", "-an",
                            "-c:v", "libx264", "-qp", "0", "-pix_fmt", "yuv444p", take],
                   input=b"".join(f[..., :3].tobytes() for f in frames), check=True)
    mw, mh = matte_size or (width, height)
    greys = [f[..., 3] for f in frames][: matte_count or count]
    if (mw, mh) != (width, height):
        greys = [cv2.resize(g, (mw, mh), interpolation=cv2.INTER_AREA) for g in greys]
    subprocess.run(quiet + ["-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{mw}x{mh}", "-r", str(matte_fps), "-i", "-", "-an",
                            "-vf", "scale=out_range=tv,format=yuv420p", "-color_range", "tv", "-c:v", "libx264", "-crf", "8", matte],
                   input=b"".join(g.tobytes() for g in greys), check=True)
    return take, matte


if __name__ == "__main__":
    import sys

    if sys.argv[1] == "videos":
        out, n = sys.argv[2], int(sys.argv[3])
        size = (int(sys.argv[4]), int(sys.argv[5])) if len(sys.argv) > 5 else (270, 480)
        print(" ".join(make_take_videos(out, n, size[0], size[1], ffmpeg=os.environ.get("AVT_FFMPEG") or "ffmpeg")))
    else:
        out, n = sys.argv[1], int(sys.argv[2])
        size = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (270, 480)
        print(len(make_take(out, n, size[0], size[1])), "frames written")
