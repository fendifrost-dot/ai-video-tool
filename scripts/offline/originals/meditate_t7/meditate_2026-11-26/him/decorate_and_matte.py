"""His REAL pillow decorated in place on every frame of the take, and the matte widened to take the pillow, $0.
28 Nov 2026 (Fendi: "an exact replica of the white pillow I was sitting on ... the same exact dimensions and just
decorated for visual aesthetic, that's the only difference").   v2, 28 Nov: no per-frame yes/no mask any more.
usage: decorate_and_matte.py <take.mp4 2160x3840> <alpha.mp4> <decorated crop registered .png> <out_fg dir> <out_alpha dir>
The decorated cloth (the image model's re-covering of frame 1's pillow, same outline to 0.4 px, crop CROP of the
frame) replaces the white cloth pixel by pixel:   out = take + w * (D * ratio - W)
  w      how much of the pixel is pillow cloth, 0 to 1, CONTINUOUS (see cloth_weight)
  W      the white pillow in THIS frame (the take's own pixels, carried a little past the cloth's edge)
  D      the decorated cloth, carried the same way under what his legs hid on frame 1
  ratio  this frame's pillow brightness over frame 1's (blurred 3 px, 0.6 to 1.5): his moving shade stays on the cloth
WHY v2 (Fendi, 28 Nov: "there is slight flicker in the mask of my robe at the bottom by my leg"): v1 decided cloth per
frame with a hard colour test (saturation < 48, value > 72) and clean-up steps that flip whole pixels. Shadowed cloth
beside his sock and robe hem sits right on those thresholds, so 3,074 pixels switched between white-grey and crimson
from frame to frame. v2: the pillow's OUTLINE is fixed (pillow_static.png, it does not move in the take, the same
silhouette the matte uses); inside it the weight falls off smoothly where the pixel turns into his black trousers
(brightness) or his teal robe (blue-green over red), read from the frame blurred 1 px. Camera noise of one level now
moves the result by a fraction of a level instead of flipping it.
Nothing outside the pillow's fixed outline changes: the print at the end counts it. Matte = his matte or the outline."""
import sys, os, subprocess, numpy as np, cv2
W_, H_ = 2160, 3840; X0, Y0, X1, Y1 = 450, 2650, 1550, 3350
HERE = os.path.dirname(os.path.abspath(__file__))
bl = lambda x, s: cv2.GaussianBlur(x, (0, 0), s)
ramp = lambda v, lo, hi: np.clip((v - lo) / (hi - lo), 0, 1)
STATIC_FULL = (cv2.imread(os.path.join(HERE, "pillow_static.png"), 0) > 127).astype(np.float32)
GATE = bl(STATIC_FULL, 1.2)[Y0:Y1, X0:X1]                      # the fixed outline, edge 1.2 px (as the matte's)
STATIC8 = (bl(STATIC_FULL, 1.2) * 255).round().astype(np.uint8)
V_LO, V_HI = 36.0, 56.0     # brightness where black trousers end and shadowed cloth begins (trousers 11-38, cloth in his shade 48-66)
def cloth_weight(c):
    """c: the crop, float BGR. Returns (w, ws): w = share of pillow cloth per pixel; ws = cloth for certain (continuous).
    Measured on the take (crop blurred 1 px): pillow V 96-185, (B+G)/2-R -14..-1, chroma/V 0.05-0.15; his black
    trousers and socks V 8-38; his teal robe where lit (V > 45) (B+G)/2-R >= 38; the wood floor chroma/V 0.19-0.40."""
    b = bl(c, 1.0); mx = b.max(-1); mn = b.min(-1)
    w = GATE * ramp(mx, V_LO, V_HI) * (1 - ramp((b[..., 0] + b[..., 1]) / 2 - b[..., 2], 6.0, 26.0)) * (1 - ramp((mx - mn) / np.maximum(mx, 1.0), 0.22, 0.34))
    ws = ramp(bl(w, 1.5), 0.60, 0.90)
    w = w * ramp(bl(ws, 10.0), 0.0, 0.03)                        # cloth only next to cloth: no stray speck on his trousers
    return w, ws
def spread(img, ws, s=6.0):
    """img where ws = 1, carried outward from those pixels (normalised blur) elsewhere; continuous in ws."""
    num = bl(img * ws[..., None], s); den = bl(ws, s)[..., None]; far = num / np.maximum(den, 1e-3) * ramp(den, 0.0, 0.01)
    return ws[..., None] * img + (1 - ws[..., None]) * far
class Decorator:
    def __init__(self, dec_p): self.D = cv2.imread(dec_p).astype(np.float32); self.ref = None
    def apply(self, c, a):
        """c: crop of the take (float BGR); a: his matte on the crop, 0-1 (used on frame 1 only). Returns (out, w)."""
        w, ws = cloth_weight(c); Wf = spread(c, ws); Lf = bl(cv2.cvtColor(np.clip(Wf, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32), 3.0) + 1.0
        if self.ref is None:
            # the decorated picture is only cloth where the image model SAW cloth: his matte was painted grey in what it was sent
            valid = ((ws > 0.5) & (cv2.dilate((a > 0.02).astype(np.uint8), np.ones((11, 11), np.uint8)) == 0)).astype(np.uint8)
            self.ref = {"L": Lf.copy(), "D": spread(self.D, valid.astype(np.float32), 10.0), "med": np.median(self.D[valid > 0], 0), "Lmed": float(np.median(Lf[valid > 0])), "near": bl(valid.astype(np.float32), 10.0) > 0.05}
        r = self.ref; ratio = np.clip(Lf / r["L"], 0.6, 1.5)[..., None]
        Df = np.where(r["near"][..., None], r["D"] * ratio, r["med"][None, None, :] * np.clip(Lf / r["Lmed"], 0.3, 1.5)[..., None])
        return c + w[..., None] * (Df - Wf), w
def rd(p, gray=False):
    pr = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", "gray" if gray else "bgr24", "-"], stdout=subprocess.PIPE); n = W_ * H_ * (1 if gray else 3)
    while len(b := pr.stdout.read(n)) == n: yield np.frombuffer(b, np.uint8).reshape((H_, W_) if gray else (H_, W_, 3))
if __name__ == "__main__":
    take_p, alpha_p, dec_p, out_fg, out_al = sys.argv[1:6]
    # Written as PNG frames, not video: an x264 round trip, even "lossless", moved HIS pixels by up to 8 levels (mean 1.9)
    # through the colour matrix. <out_fg> and <out_alpha> are folders: f_0001.png ... (ffmpeg reads them as "-i dir/f_%04d.png").
    os.makedirs(out_fg, exist_ok=True); os.makedirs(out_al, exist_ok=True); dec = Decorator(dec_p); changed_out = 0; n = 0
    outside_gate = np.ones((H_, W_), bool); outside_gate[Y0:Y1, X0:X1] = GATE == 0
    for fr, al in zip(rd(take_p), rd(alpha_p, True)):
        out, w = dec.apply(fr[Y0:Y1, X0:X1].astype(np.float32), al[Y0:Y1, X0:X1].astype(np.float32) / 255)
        f2 = fr.copy(); f2[Y0:Y1, X0:X1] = np.clip(out, 0, 255).round().astype(np.uint8)
        # the MATTE takes the pillow as one STATIC silhouette (pillow_static.png): a still thing gets a still matte
        a2 = np.maximum(al, STATIC8); changed_out += int((f2[outside_gate] != fr[outside_gate]).sum())
        n += 1; cv2.imwrite(os.path.join(out_fg, f"f_{n:04d}.png"), f2, [cv2.IMWRITE_PNG_COMPRESSION, 1]); cv2.imwrite(os.path.join(out_al, f"f_{n:04d}.png"), a2, [cv2.IMWRITE_PNG_COMPRESSION, 1])
        if n in (1, 96, 192): cv2.imwrite(out_fg.rstrip("/") + f"_f{n}.jpg", np.hstack([fr[Y0 - 150:Y1, X0:X1], f2[Y0 - 150:Y1, X0:X1], cv2.cvtColor(a2[Y0 - 150:Y1, X0:X1], cv2.COLOR_GRAY2BGR)]), [cv2.IMWRITE_JPEG_QUALITY, 92])
    print(f"{n} frames; pixels changed outside the pillow's fixed outline (before encoding): {changed_out}")
