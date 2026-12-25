"""His REAL pillow decorated in place on every frame of the take, and the matte widened to take the pillow, $0.
28 Nov 2026 (Fendi: "an exact replica of the white pillow I was sitting on ... the same exact dimensions and just
decorated for visual aesthetic, that's the only difference").
usage: decorate_and_matte.py <take.mp4 2160x3840> <alpha.mp4> <decorated crop registered .png> <out_fg dir> <out_alpha dir>
The decorated cloth (the image model's re-covering of frame 1's pillow, same outline to 0.4 px, crop CROP of the
frame) replaces the white cloth pixel by pixel:   out = take + pillow * (D * ratio - W)      (pillow = cloth-coloured pixels inside the traced outline, edge 1.2 px)
  W      the white pillow in THIS frame (the take's own pixels, carried a little past the pillow's edge)
  D      the decorated cloth, carried the same way under what his legs hid on frame 1
  ratio  this frame's pillow brightness over frame 1's (blurred 3 px, 0.6 to 1.5): his moving shade stays on the cloth
Where his legs hid the cloth on frame 1 and it shows later, the cloth is the decorated cloth's median colour times
the take's own shading. Nothing outside the pillow's traced outline changes: the print at the end counts it.
New matte = his matte or the pillow (edge feathered 1.2 px)."""
import sys, subprocess, numpy as np, cv2
sys.path.insert(0, "/Volumes/T7/_avt_work/meditate_2026-11-26/him"); from pillow_mask import pillow
take_p, alpha_p, dec_p, out_fg, out_al = sys.argv[1:6]; W, H = 2160, 3840; X0, Y0, X1, Y1 = 450, 2650, 1550, 3350
def rd(p, gray=False):
    pr = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", "gray" if gray else "bgr24", "-"], stdout=subprocess.PIPE); n = W * H * (1 if gray else 3)
    while len(b := pr.stdout.read(n)) == n: yield np.frombuffer(b, np.uint8).reshape((H, W) if gray else (H, W, 3))
# Written as PNG frames, not video: an x264 round trip, even "lossless", moved HIS pixels by up to 8 levels (mean 1.9)
# through the colour matrix. <out_fg> and <out_alpha> are folders: f_0001.png ... (ffmpeg reads them as "-i dir/f_%04d.png").
import os
bl = lambda x, s: cv2.GaussianBlur(x, (0, 0), s)
def spread(img, m, s=6.0):
    """img where m, carried outward from m's own pixels (normalised blur) elsewhere."""
    mf = m.astype(np.float32); num = bl(img * mf[..., None], s); den = bl(mf, s)[..., None]; far = np.where(den > 1e-3, num / np.maximum(den, 1e-3), 0); return np.where(m[..., None] > 0, img, far)
STATIC = (bl((cv2.imread(os.path.join(os.path.dirname(os.path.abspath(__file__)), "pillow_static.png"), 0) > 127).astype(np.float32), 1.2) * 255).round().astype(np.uint8)
D = cv2.imread(dec_p).astype(np.float32); os.makedirs(out_fg, exist_ok=True); os.makedirs(out_al, exist_ok=True); ref = None; changed_out = 0; n = 0
for fr, al in zip(rd(take_p), rd(alpha_p, True)):
    pm = pillow(fr); a = al[Y0:Y1, X0:X1].astype(np.float32) / 255; c = fr[Y0:Y1, X0:X1].astype(np.float32); m = pm[Y0:Y1, X0:X1]
    # cloth for certain: well inside the cloth-coloured area. His matte is NOT asked: it also covers a band of pillow under his legs, and that band is cloth
    sure = cv2.erode(m, np.ones((5, 5), np.uint8))
    Wf = spread(c, sure)
    if ref is None:
        ref = {"sure": sure.copy(), "L": bl(cv2.cvtColor(np.clip(Wf, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32), 3.0) + 1.0}
        # the decorated picture is only cloth where the image model SAW cloth: his matte was painted grey in what it was sent
        valid = ref["sure"] & (cv2.dilate((a > 0.02).astype(np.uint8), np.ones((11, 11), np.uint8)) == 0).astype(np.uint8)
        ref["D"] = spread(D, valid, 10.0); ref["med"] = np.median(D[valid > 0], 0); ref["Lmed"] = float(np.median(ref["L"][valid > 0])); ref["near"] = bl(valid.astype(np.float32), 10.0) > 0.05
    Lf = bl(cv2.cvtColor(np.clip(Wf, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32), 3.0) + 1.0
    ratio = np.clip(Lf / ref["L"], 0.6, 1.5)[..., None]
    Df = np.where(ref["near"][..., None], ref["D"] * ratio, ref["med"][None, None, :] * np.clip(Lf / ref["Lmed"], 0.3, 1.5)[..., None])
    soft = bl(m.astype(np.float32), 1.2)[..., None]; out = c + soft * (Df - Wf)
    f2 = fr.copy(); f2[Y0:Y1, X0:X1] = np.clip(out, 0, 255).round().astype(np.uint8)
    # the MATTE takes the pillow as one STATIC silhouette (pillow_static.png: it does not move in the take). A per-frame
    # cloth mask blinked at its edge and left part-transparent pixels inside the outline (matte_stability.py: dropout 1,371,
    # pop-in 1,030, see-through on every frame); a still thing gets a still matte.
    a2 = al.copy(); a2[Y0:Y1, X0:X1] = np.maximum(al[Y0:Y1, X0:X1], STATIC[Y0:Y1, X0:X1])
    outside = np.ones((H, W), bool); outside[Y0:Y1, X0:X1] = cv2.dilate(m, np.ones((9, 9), np.uint8)) == 0; changed_out += int((f2[outside] != fr[outside]).sum())
    n += 1; cv2.imwrite(os.path.join(out_fg, f"f_{n:04d}.png"), f2, [cv2.IMWRITE_PNG_COMPRESSION, 1]); cv2.imwrite(os.path.join(out_al, f"f_{n:04d}.png"), a2, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    if n in (1, 96, 192): cv2.imwrite(out_fg.rstrip("/") + f"_f{n}.jpg", np.hstack([fr[Y0 - 150:Y1, X0:X1], f2[Y0 - 150:Y1, X0:X1], cv2.cvtColor(a2[Y0 - 150:Y1, X0:X1], cv2.COLOR_GRAY2BGR)]), [cv2.IMWRITE_JPEG_QUALITY, 92])
print(f"{n} frames; pixels changed outside the pillow (before encoding): {changed_out}")
