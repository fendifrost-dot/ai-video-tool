"""His real white cushion decorated in place on every take frame (28 Nov 2026), $0.

out = take + w * (D * ratio - W) inside the cushion's fixed outline; nothing outside it changes.
Port of him/decorate_and_matte.py: the crop, the thresholds and the outline are passed in (locked method
settings) instead of being read from beside the script at import.
usage: decorate_and_matte.py --shot S  (take_video, alpha_video, pillow_static, pillow_decorated,
       out_fg, out_alpha)
"""
import subprocess

import cv2
import numpy as np

import _common


def bl(x, s):
    return cv2.GaussianBlur(x, (0, 0), s)


def ramp(v, lo, hi):
    return np.clip((v - lo) / (hi - lo), 0, 1)


def spread(img, ws, s=6.0):
    """img where ws = 1, carried outward from those pixels (normalised blur); continuous in ws."""
    num = bl(img * ws[..., None], s)
    den = bl(ws, s)[..., None]
    far = num / np.maximum(den, 1e-3) * ramp(den, 0.0, 0.01)
    return ws[..., None] * img + (1 - ws[..., None]) * far


class Decorator:
    """``gate``: the fixed outline on the crop (float 0-1). ``dec``: the decorated cloth, already cropped to the gate."""

    def __init__(self, dec, gate, v_lo, v_hi):
        self.D, self.gate, self.v_lo, self.v_hi, self.ref = dec.astype(np.float32), gate, v_lo, v_hi, None

    def cloth_weight(self, c):
        b = bl(c, 1.0)
        mx = b.max(-1)
        mn = b.min(-1)
        w = (self.gate * ramp(mx, self.v_lo, self.v_hi)
             * (1 - ramp((b[..., 0] + b[..., 1]) / 2 - b[..., 2], 6.0, 26.0))
             * (1 - ramp((mx - mn) / np.maximum(mx, 1.0), 0.22, 0.34)))
        ws = ramp(bl(w, 1.5), 0.60, 0.90)
        w = w * ramp(bl(ws, 10.0), 0.0, 0.03)
        return w, ws

    def apply(self, c, a):
        """c: crop of the take (float BGR); a: his matte on the crop (first call only). Returns (out, w)."""
        w, ws = self.cloth_weight(c)
        wf = spread(c, ws)
        lf = bl(cv2.cvtColor(np.clip(wf, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32), 3.0) + 1.0
        if self.ref is None:
            seen = cv2.dilate((a > 0.02).astype(np.uint8), np.ones((11, 11), np.uint8)) == 0
            valid = ((ws > 0.5) & seen).astype(np.uint8)
            self.ref = {"L": lf.copy(), "D": spread(self.D, valid.astype(np.float32), 10.0),
                        "med": np.median(self.D[valid > 0], 0), "Lmed": float(np.median(lf[valid > 0])),
                        "near": bl(valid.astype(np.float32), 10.0) > 0.05}
        r = self.ref
        ratio = np.clip(lf / r["L"], 0.6, 1.5)[..., None]
        df = np.where(r["near"][..., None], r["D"] * ratio,
                      r["med"][None, None, :] * np.clip(lf / r["Lmed"], 0.3, 1.5)[..., None])
        return c + w[..., None] * (df - wf), w


def outline(static_path):
    """The fixed outline, edge 1.2 px: (float 0-1 full frame, the same as 8 bit)."""
    full = (cv2.imread(str(static_path), 0) > 127).astype(np.float32)
    soft = bl(full, 1.2)
    return soft, (soft * 255).round().astype(np.uint8)


def read_video(path, w, h, gray=False):
    pr = subprocess.Popen([_common.settings.ffmpeg(), "-loglevel", "error", "-i", str(path), "-f", "rawvideo",
                           "-pix_fmt", "gray" if gray else "bgr24", "-"], stdout=subprocess.PIPE)
    n = w * h * (1 if gray else 3)
    while len(b := pr.stdout.read(n)) == n:
        yield np.frombuffer(b, np.uint8).reshape((h, w) if gray else (h, w, 3))


def main():
    shot, _ = _common.load(("rap_6547",))
    m = shot.method["decorate"]
    W, H = shot.method["frame"]
    x0, y0, x1, y1 = m["crop"]
    full, static8 = outline(shot.path("pillow_static"))
    gate = full[y0:y1, x0:x1]
    dec = Decorator(cv2.imread(str(shot.path("pillow_decorated"))), gate, m["v_lo"], m["v_hi"])
    out_fg, out_al = _common.fresh_dir(shot.out("out_fg")), _common.fresh_dir(shot.out("out_alpha"))
    outside = np.ones((H, W), bool)
    outside[y0:y1, x0:x1] = gate == 0
    changed = n = 0
    takes = read_video(shot.path("take_video"), W, H)
    alphas = read_video(shot.path("alpha_video"), W, H, True)
    for fr, al in zip(takes, alphas):
        out, _w = dec.apply(fr[y0:y1, x0:x1].astype(np.float32), al[y0:y1, x0:x1].astype(np.float32) / 255)
        f2 = fr.copy()
        f2[y0:y1, x0:x1] = np.clip(out, 0, 255).round().astype(np.uint8)
        a2 = np.maximum(al, static8)
        changed += int((f2[outside] != fr[outside]).sum())
        n += 1
        cv2.imwrite(str(out_fg / f"f_{n:04d}.png"), f2, [cv2.IMWRITE_PNG_COMPRESSION, 1])
        cv2.imwrite(str(out_al / f"f_{n:04d}.png"), a2, [cv2.IMWRITE_PNG_COMPRESSION, 1])
        if n in (1, 96, 192):
            cv2.imwrite(f"{out_fg}_f{n}.jpg", np.hstack([fr[y0 - 150:y1, x0:x1], f2[y0 - 150:y1, x0:x1],
                        cv2.cvtColor(a2[y0 - 150:y1, x0:x1], cv2.COLOR_GRAY2BGR)]), [cv2.IMWRITE_JPEG_QUALITY, 92])
    print(f"{n} frames; pixels changed outside the pillow's fixed outline (before encoding): {changed}")


if __name__ == "__main__":
    main()
