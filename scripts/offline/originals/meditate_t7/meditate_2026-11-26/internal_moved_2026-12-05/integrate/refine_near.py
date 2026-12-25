"""The cut between the terrace's near things and the far card, redrawn along the monks' real outlines (2 Dec 2026). $0.
WHY: near.png (what stands on the terrace; everything else is the far card 300 m away) was cut in 2 px steps of the
1536 px still, by hand-made rules. Round the back-left monk's head it is a staircase: bits of valley travel with his
head and bits of his hair stay on the far card (a blocky fringe, hidden at f/4, visible at f/11 on a large screen).
WHAT: inside the monks' boxes the still's own person outline (selfie segmenter, at the still's pixels) decides:
  (a) a person pixel that was "far" becomes near (no hair left behind on the far card);
  (b) ABOVE the railing's top row only, a not-person pixel within <band> px of a monk that was "near" and touches the far
      region becomes far (no valley travelling with his head). Below the railing nothing is removed (balusters are near).
Everything else in near.png is unchanged. Prints how many pixels moved each way; writes a 4x check picture.
usage: refine_near.py <layers dir in> <layers dir out> [--band 6] [--check out.jpg]
The out dir gets the new near.png; stand.png, front.png, foot_row.npy are copied; plate/ and far/ are linked."""
import cv2, sys, os, shutil, numpy as np, mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision
src, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
opt = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
BAND = int(opt("--band", "6")); chk = opt("--check")
W_ = "/Volumes/T7/_avt_work/meditate_2026-11-26/"; S0 = cv2.imread(W_ + "terrace/weapons_6547c/plate_weapons.jpg"); PH, PW = S0.shape[:2]; k = PW / 2160.0
BOX4 = [(0, 1850, 820, 2670), (760, 1850, 1200, 2330), (1060, 1850, 1460, 2330), (1330, 1850, 1760, 2330), (1820, 1900, 2160, 2700)]   # hybrid_plate.py's, 4K
BOX = [tuple(int(round(v * k)) for v in b) for b in BOX4]
seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path="/Volumes/T7/Hyenas AVT edit/_avt_work/models/selfie_multiclass_256x256.tflite"), output_category_mask=False, output_confidence_masks=True))
el = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
near = cv2.imread(os.path.join(src, "near.png"), 0) > 127; new = near.copy(); P = np.zeros((PH, PW), bool)
for (x0, y0, x1, y1) in BOX:
    c = S0[y0:y1, x0:x1]; r = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(cv2.resize(c, (512, 512), interpolation=cv2.INTER_CUBIC), cv2.COLOR_BGR2RGB)))
    p = cv2.resize(1 - r.confidence_masks[0].numpy_view().squeeze(), (x1 - x0, y1 - y0), interpolation=cv2.INTER_CUBIC) > 0.5
    p = cv2.morphologyEx(p.astype(np.uint8), cv2.MORPH_OPEN, el(1)); nl, lb, st, _ = cv2.connectedComponentsWithStats(p, connectivity=8)
    if nl > 1: p = (lb == 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))).astype(np.uint8)       # the monk only: the segmenter also called a rail post's ball a person (first run: the cut bit into the ball)
    P[y0:y1, x0:x1] |= p > 0
added = P & ~near; new |= P
# the railing's top row behind each back monk: the first row, going down from the box top, where near covers 90 % of the box's width
removed = np.zeros_like(near)
for bi in (1, 2, 3):
    x0, y0, x1, y1 = BOX[bi]; cover = near[y0:y1, x0:x1].mean(1); rows = np.where(cover > 0.90)[0]; top = y0 + (int(rows[0]) if len(rows) else 0)
    far_touch = cv2.dilate((~near).astype(np.uint8), el(BAND)) > 0                                    # within the band of the old far region
    ring = (cv2.dilate(P.astype(np.uint8), el(BAND)) > 0) & ~P & near & far_touch
    m = np.zeros_like(near); m[y0:top - 2, x0:x1] = ring[y0:top - 2, x0:x1]; removed |= m
    print("box %d: railing top row %d (still px); above it %d px were near and are not person" % (bi, top, int(m.sum())))
new &= ~removed
# (c) islands: a small near patch joined to nothing (single prayer flags cut out as "near" while the rest of their string
# is on the far card). With the crane's rise the near patch and the far string part by about 130 px at 4K: a red flag
# floats alone over the valley (hidden at f/4, plain at f/11). Islands under <isl> px go back to the far card, so the
# whole string moves as one.
ISL = int(opt("--island", "6000")); nl, lb, st, _ = cv2.connectedComponentsWithStats(new.astype(np.uint8), connectivity=8); isl = np.zeros_like(new)
for i in range(1, nl):
    if st[i, cv2.CC_STAT_AREA] < ISL: isl |= lb == i; print("island to the far card: %d px at x %d-%d, y %d-%d (still px)" % (st[i, cv2.CC_STAT_AREA], st[i, 0], st[i, 0] + st[i, 2], st[i, 1], st[i, 1] + st[i, 3]))
new &= ~isl
print("near.png: %d px added (person that was far), %d px removed (valley round a head); %d px near before, %d after" % (int(added.sum()), int(removed.sum()), int(near.sum()), int(new.sum())))
cv2.imwrite(os.path.join(out, "near.png"), new.astype(np.uint8) * 255)
for f in ("stand.png", "front.png", "foot_row.npy", "front_labels.npy", "plate_behind.jpg"):
    if os.path.exists(os.path.join(src, f)): shutil.copy(os.path.join(src, f), os.path.join(out, f))
for d in ("plate", "far"):
    dst = os.path.join(out, d)
    if not os.path.lexists(dst): os.symlink(os.path.abspath(os.path.join(src, d)), dst)
if chk:
    x0, y0, x1, y1 = BOX[1][0], BOX[1][1], BOX[3][2], BOX[1][1] + 200
    def ov(m):
        im = S0[y0:y1, x0:x1].copy(); e = cv2.morphologyEx(m[y0:y1, x0:x1].astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((2, 2), np.uint8)) > 0; im = cv2.resize(im, None, fx=4, fy=4, interpolation=cv2.INTER_CUBIC); e4 = cv2.resize(e.astype(np.uint8), None, fx=4, fy=4, interpolation=cv2.INTER_NEAREST) > 0; im[e4] = (0, 0, 255); return im
    cv2.imwrite(chk, np.vstack([ov(near), ov(new)]), [cv2.IMWRITE_JPEG_QUALITY, 90])
