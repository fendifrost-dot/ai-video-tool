"""Lays a rendered fire or smoke effect ("vfx-fire") over its plate, in linear light. Second half of the method.

Run inside Blender's own Python (it has OpenImageIO for the multilayer EXRs, and numpy):
  blender -b --factory-startup --python vfx_comp.py -- --spec checked.json --passes DIR --plate plate.mp4
      --out DIR --ffmpeg /path/ffmpeg [--matte matte.mp4] [--grain auto|0..1]

Per frame, in linear light:
  under = plate * shadow * (1 + light) (the floor takes the smoke's shadow and, from its own pass, the fire's light)
  out   = shoulder(effect) + under * (1 - effect alpha)   (the effect's highlights roll off; the plate is untouched)
  with --matte (a grey clip, white where something on the plate stands in front of the effect, such as him):
  out   = plate * matte + out * (1 - matte)      his pixels are the plate's own, unchanged; the effect goes behind
Grain is added to the effect only, sized from the plate's own grain (measured, never a fixed look).
The file is silent (-an). Nothing here reads the song, and his pixels are never redrawn: where the matte is 1 the
output is the plate's pixel exactly.
"""
import json
import os
import subprocess
import sys

import numpy as np
import OpenImageIO as oiio


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = {}
    for i in range(0, len(argv), 2):
        out[argv[i].lstrip("-")] = argv[i + 1]
    return out


def srgb_to_lin(x):
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(x):
    x = np.clip(x, 0.0, None)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def _bend(v, k=0.6):
    over = np.maximum(v - k, 0.0)
    return np.where(v <= k, v, k + (1 - k) * (1 - np.exp(-over / (1 - k))))


def shoulder(x):
    """The effect's own highlight roll-off (the render is linear and a flame's core runs past 2). It bends the
    brightest channel and scales the other two with it, so a hot flame keeps its orange; a fifth of the per-channel
    bend is mixed back in so the very core warms toward yellow-white the way a real flame does, instead of clipping
    to a white disc. Only the effect goes through this: the plate is never tone-mapped."""
    m = np.max(x, axis=-1, keepdims=True)
    hue_kept = x * (_bend(m) / np.maximum(m, 1e-6))
    return 0.8 * hue_kept + 0.2 * _bend(x)


WANTED = {"ViewLayer.Combined": "fx", "ViewLayer.Shadow Catcher": "shadow", "FireLight.Combined_fire": "light"}


def read_layers(path):
    """{'fx': HxWx4, 'shadow': HxWx3, 'light': HxWx3} from one multilayer EXR (each pass is its own part).
    fx: the effect, premultiplied. shadow: the smoke's shadow on the floor, a ratio. light: the fire's light alone on
    a white floor, in units of the plate's own light (the world is a neutral 1), so the floor is lit by 1 + light."""
    inp = oiio.ImageInput.open(path)
    if inp is None:
        raise RuntimeError(f"cannot open {path}: {oiio.geterror()}")
    layers = {}
    n = 0
    while inp.seek_subimage(n, 0):
        spec = inp.spec()
        names = spec.channelnames
        key = WANTED.get(names[0].rsplit(".", 1)[0])
        if key:
            layers[key] = np.asarray(inp.read_image(oiio.FLOAT), dtype=np.float32).reshape(spec.height, spec.width, len(names))[..., :4 if key == "fx" else 3]
        n += 1
    inp.close()
    for full, key in WANTED.items():
        if key not in layers:
            raise RuntimeError(f"{path} has no {full} pass")
    return layers


def resize(a, w, h):
    if a.shape[1] == w and a.shape[0] == h:
        return a
    buf = oiio.ImageBuf(np.ascontiguousarray(a))
    out = oiio.ImageBufAlgo.resize(buf, roi=oiio.ROI(0, w, 0, h, 0, 1, 0, a.shape[2]))
    return np.asarray(out.get_pixels(oiio.FLOAT), dtype=np.float32).reshape(h, w, a.shape[2])


def probe(ffmpeg, path):
    ffprobe = os.path.join(os.path.dirname(ffmpeg), "ffprobe")
    r = subprocess.run([ffprobe, "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries",
                        "stream=width,height,nb_read_packets", "-of", "json", path], capture_output=True, text=True, check=True)
    s = json.loads(r.stdout)["streams"][0]
    return int(s["width"]), int(s["height"]), int(s["nb_read_packets"])


def reader(ffmpeg, path, w, h, pix="rgb48le", ch=3):
    p = subprocess.Popen([ffmpeg, "-v", "error", "-i", path, "-f", "rawvideo", "-pix_fmt", pix, "-"], stdout=subprocess.PIPE)
    size = w * h * ch * 2
    while True:
        buf = p.stdout.read(size)
        if len(buf) < size:
            break
        yield np.frombuffer(buf, dtype="<u2").reshape(h, w, ch).astype(np.float32) / 65535.0
    p.wait()


def box_blur(a, r):
    k = 2 * r + 1
    c = np.cumsum(np.cumsum(np.pad(a, ((r + 1, r), (r + 1, r)), mode="edge"), 0), 1)
    return (c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]) / (k * k)


def plate_grain(frame):
    """The plate's own grain: the median absolute high-pass of its luma, in sRGB units."""
    y = frame @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    hp = y - box_blur(y, 2)
    return float(np.median(np.abs(hp)) * 1.4826)


def main():
    a = args()
    with open(a["spec"]) as fh:
        spec = json.load(fh)
    ffmpeg = a["ffmpeg"]
    out_dir = a["out"]
    os.makedirs(out_dir, exist_ok=True)
    W, H, F = spec["width"], spec["height"], spec["frames"]
    pw, ph, pn = probe(ffmpeg, a["plate"])
    if (pw, ph) != (W, H):
        raise RuntimeError(f"the plate is {pw}x{ph}; the effect was rendered for {W}x{H}")
    if pn < F:
        raise RuntimeError(f"the plate has {pn} frames; the effect has {F}")
    matte_frames = None
    if a.get("matte"):
        mw, mh, mn = probe(ffmpeg, a["matte"])
        if (mw, mh) != (W, H) or mn < F:
            raise RuntimeError(f"the matte is {mw}x{mh}, {mn} frames; it must match the plate ({W}x{H}, {F} frames)")
        matte_frames = reader(ffmpeg, a["matte"], W, H, pix="gray16le", ch=1)
    grain_arg = a.get("grain", "auto")

    # the fire's emission is a weak light source as Cycles samples it; 3x at strength 1 reads as a fire on a floor
    light_gain = 3.0 * float(spec.get("light", {}).get("strength", 1.0))
    rng = np.random.default_rng(int(spec.get("seed", 1)))
    out_mp4 = os.path.join(out_dir, "review.mp4")
    enc = subprocess.Popen([ffmpeg, "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", f"{W}x{H}",
                            "-r", str(spec["fps"]), "-i", "-", "-an", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
                            "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-colorspace", "bt709",
                            "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
                            "-movflags", "+faststart", out_mp4], stdin=subprocess.PIPE)
    stats = {"alpha_mean": [], "light_max": [], "shadow_min": [], "matte_kept_exact": True}
    grain_used = None
    sheet = []
    pick = {1, max(1, F // 4), max(1, F // 2), max(1, 3 * F // 4), F}
    for f, plate in enumerate(reader(ffmpeg, a["plate"], W, H), start=1):
        if f > F:
            break
        layers = read_layers(os.path.join(a["passes"], f"{f:04d}.exr"))
        fx = resize(layers["fx"], W, H)
        sc = resize(layers["shadow"], W, H)
        light = resize(layers["light"], W, H)
        lin = srgb_to_lin(plate)
        under = lin * sc * (1.0 + light_gain * np.clip(light, 0.0, None))
        alpha = np.clip(fx[..., 3:4], 0, 1)
        comp = shoulder(fx[..., :3]) + under * (1 - alpha)
        if grain_used is None:
            grain_used = plate_grain(plate) if grain_arg == "auto" else float(grain_arg) * 0.02
        out = lin_to_srgb(comp)
        if grain_used > 0:
            g = rng.normal(0.0, grain_used, size=(H, W, 1)).astype(np.float32)
            out = out + g * alpha
        if matte_frames is not None:
            m = np.clip(next(matte_frames), 0, 1)
            out = plate * m + out * (1 - m)
            solid = m[..., 0] >= 1.0
            if solid.any() and not np.array_equal(out[solid], plate[solid]):
                stats["matte_kept_exact"] = False
        out = np.clip(out, 0, 1)
        stats["alpha_mean"].append(round(float(alpha.mean()), 4))
        stats["light_max"].append(round(float(1.0 + light_gain * light.max()), 3))
        stats["shadow_min"].append(round(float(sc.min()), 3))
        enc.stdin.write((out * 65535.0 + 0.5).astype("<u2").tobytes())
        if f in pick:
            sheet.append((out[::4, ::4] * 255).astype(np.uint8))
    enc.stdin.close()
    if enc.wait() != 0:
        raise RuntimeError("ffmpeg could not encode the review")
    if sheet:
        strip = np.concatenate(sheet, axis=1)
        buf = oiio.ImageBuf(np.ascontiguousarray(strip))
        buf.write(os.path.join(out_dir, "strip.png"))
    report = {
        "review": "review.mp4 (silent)",
        "strip": "strip.png: frames " + ", ".join(str(p) for p in sorted(pick)),
        "frames": F,
        "grain_sigma_srgb": None if grain_used is None else round(grain_used, 5),
        "grain_from": "the plate's own luma high-pass" if grain_arg == "auto" else f"given ({grain_arg})",
        "effect_in_frame": max(stats["alpha_mean"]) > 0.0005,
        "alpha_mean_by_frame": stats["alpha_mean"],
        "floor_light_max": max(stats["light_max"]),
        "floor_shadow_min": min(stats["shadow_min"]),
        "matte": None if matte_frames is None else {"given": True, "solid_pixels_are_the_plate": stats["matte_kept_exact"]},
        "not_done": "No light from the fire falls on anything that is not the floor (him included): that needs a "
                    "relight pass. The camera is the one given; with no solve of the plate, the effect is only as "
                    "locked as that camera.",
    }
    with open(os.path.join(out_dir, "comp_report.json"), "w") as fh:
        json.dump(report, fh, indent=1)
    print("VFX_COMP_DONE", json.dumps({"frames": F, "grain": report["grain_sigma_srgb"]}))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("VFX_COMP_FAILED", repr(exc))
        raise
