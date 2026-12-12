"""The 6550 2D composite (A2, B4/B5, 7-8 Dec), $0: his take over the 6550 plate with one lens push, at 4K.

SUPERSEDED AND NOT TO BE USED FOR NEW WORK: the 8 Dec rule names this 2D blend over a stretched 1080p plate
as a miss. Kept so the made shots can be reproduced. comp_b45.py differed from comp_a2.py only in its
printed label. usage: comp_6550.py --shot S  (shot_dir with take_pillow, alpha_pillow, gate_6550.png; k0, k1,
plate_registered, look_lut, zoom0, zoom1, centre_x, centre_y)
"""
import glob
import subprocess

import cv2
import numpy as np
from scipy.ndimage import map_coordinates

import _common
from finish_rap import lin, srgb


def lut3(L, img):
    c = np.clip(img, 0, 1) * (L.shape[0] - 1)
    out = np.empty_like(img)
    co = [c[..., 0].ravel(), c[..., 1].ravel(), c[..., 2].ravel()]
    for k in range(3):
        out[..., k] = map_coordinates(L[..., k], co, order=1, mode="nearest").reshape(img.shape[:2])
    return out


def contact_shadow(gate, falloff, blur):
    H, W = gate.shape
    foot = np.full(W, -1.0)
    for x in np.where(gate.max(0) > 0.5)[0]:
        foot[x] = np.where(gate[:, x] > 0.5)[0].max()
    dy = np.arange(H, dtype=np.float32)[:, None] - foot[None, :]
    inside = foot[None, :] >= 0
    s = np.where(inside & (dy >= -6), np.exp(-np.clip(dy + 6, 0, None) / falloff), 0).astype(np.float32)
    return cv2.GaussianBlur(s, (0, 0), blur) * (1 - gate)


def main():
    shot, _ = _common.load(("rap_6550",))
    m = shot.method["comp"]
    W, H = shot.method["frame"]
    n = _common.frames(shot)
    z0, z1 = float(shot.free["zoom0"]), float(shot.free["zoom1"])
    cx, cy = float(shot.free["centre_x"]), float(shot.free["centre_y"])
    d, pd = shot.path("shot_dir"), shot.path("plate_registered")
    L = np.load(shot.path("look_lut"))
    G = np.array(m["scene_gain_bgr"], np.float32)
    plates = sorted(glob.glob(str(pd / "p_*.*")))
    gx0, gy0, gx1, gy1 = shot.method["matte"]["gate_box"]
    gate = np.zeros((H, W), np.float32)
    gate[gy0:gy1, gx0:gx1] = cv2.imread(str(d / "gate_6550.png"), 0) / 255.0
    shadow = contact_shadow(gate, m["shadow_falloff_px"], m["shadow_blur_px"])
    comp4k, fg4k = _common.fresh_dir(d / "comp4k"), _common.fresh_dir(d / "fg4k_d1")
    video = _common.fresh(d / "comp_d1.mp4")
    enc = subprocess.Popen([_common.settings.ffmpeg(), "-loglevel", "error", "-n", "-f", "rawvideo", "-pix_fmt",
                            "rgb24", "-s", f"{W}x{H}", "-r", str(shot.method["fps"]), "-i", "-", "-c:v", "libx264",
                            "-crf", str(m["crf"]), "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc",
                            "bt709", "-colorspace", "bt709", str(video)], stdin=subprocess.PIPE)
    for j in range(1, n + 1):
        t = (j - 1) / max(1, n - 1)
        z = z0 * (z1 / z0) ** (0.5 - 0.5 * np.cos(np.pi * t))
        p = cv2.imread(plates[min(j, len(plates)) - 1]).astype(np.float32) / 255
        p = cv2.resize(p, (W, H), interpolation=cv2.INTER_CUBIC)
        pl = lin(np.clip(p, 0, 1)) * G * (1 - m["shadow"] * shadow)[..., None]
        tk = cv2.imread(str(d / "take_pillow" / ("f_%04d.png" % j))).astype(np.float32) / 255
        him = lut3(L, srgb(lin(tk) * m["exposure"]))
        a = cv2.imread(str(d / "alpha_pillow" / ("f_%04d.png" % j)), 0).astype(np.float32) / 255
        comp = srgb(lin(him) * a[..., None] + pl * (1 - a[..., None]))
        M = np.float32([[z, 0, cx - z * cx], [0, z, cy - z * cy]])
        cz = cv2.warpAffine(comp.astype(np.float32), M, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
        az = cv2.warpAffine(a, M, (W, H), flags=cv2.INTER_LINEAR)
        c8 = np.clip(cz * 255 + 0.5, 0, 255).astype(np.uint8)
        cv2.imwrite(str(comp4k / ("f_%04d.png" % j)), c8, [cv2.IMWRITE_PNG_COMPRESSION, 1])
        fg = np.dstack([np.clip(cz, 0, 1), az])
        cv2.imwrite(str(fg4k / ("f_%04d.png" % j)), (fg * 65535).round().astype(np.uint16),
                    [cv2.IMWRITE_PNG_COMPRESSION, 1])
        enc.stdin.write(c8[..., ::-1].tobytes())
    enc.stdin.close()
    if enc.wait():
        raise SystemExit("ffmpeg failed")
    print("6550 comp: %d frames, zoom %.2f -> %.2f about (%.0f, %.0f), exposure %.2f, shadow %.2f"
          % (n, z0, z1, cx, cy, m["exposure"], m["shadow"]))


if __name__ == "__main__":
    main()
