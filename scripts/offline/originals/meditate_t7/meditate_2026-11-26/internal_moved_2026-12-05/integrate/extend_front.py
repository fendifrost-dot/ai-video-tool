"""A front monk's upright sheet widened to everywhere he is during the clip (2 Dec 2026). $0.
WHY: front.png is each front monk's outline IN THE STILL; the scene stands him up as one sheet at his own distance and
everything outside that outline is the wall or floor behind. In the plate he MOVES (the right-edge monk leans his head
forward): the part of him outside the still's outline is drawn on the wall, so as the crane rises a patch of wall
crosses his forehead and a pale stair-stepped line runs along his outline (hidden at f/4, plain at f/11).
WHAT: the union of his outline over the clip's frames (selfie segmenter on the plate frames, in his box, kept only where
it joins the still's outline), grown 2 px, is added to front.png, stand.png and near.png. Nothing is removed.
usage: extend_front.py <layers in> <layers out (near.png etc. already there or copied)> <reg dir> <N> [--boxes 0,4] [--check out.jpg]"""
import cv2, sys, os, shutil, numpy as np, mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision
src, out, reg, N = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]); os.makedirs(out, exist_ok=True)
opt = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
boxes = [int(v) for v in opt("--boxes", "0,4").split(",")]; chk = opt("--check")
PW, PH = 1536, 2752; W, H, HV = 2160, 3870, 3840; k = PW / W
BOX4 = [(0, 1850, 820, 2670), (760, 1850, 1200, 2330), (1060, 1850, 1460, 2330), (1330, 1850, 1760, 2330), (1820, 1900, 2160, 2700)]
seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path="/Volumes/T7/Hyenas AVT edit/_avt_work/models/selfie_multiclass_256x256.tflite"), output_category_mask=False, output_confidence_masks=True))
el = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
M = {f: cv2.imread(os.path.join(out if os.path.exists(os.path.join(out, f)) else src, f), 0) > 127 for f in ("near.png", "stand.png", "front.png")}
U4 = np.zeros((H, W), np.uint8)
for n in range(1, N + 1, 3):
    im = cv2.imread(os.path.join(reg, "f_%04d.png" % n))
    for bi in boxes:
        x0, y0, x1, y1 = BOX4[bi]; r = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(cv2.resize(im[y0:y1, x0:x1], (512, 512)), cv2.COLOR_BGR2RGB)))
        U4[y0:y1, x0:x1] |= (cv2.resize(1 - r.confidence_masks[0].numpy_view().squeeze(), (x1 - x0, y1 - y0)) > 0.5).astype(np.uint8)
U = cv2.resize(U4, (PW, PH), interpolation=cv2.INTER_AREA) > 0; U = cv2.dilate(U.astype(np.uint8), el(2)) > 0
# only what joins a sheet that is already there (the segmenter also calls other things a person)
nl, lb = cv2.connectedComponents((U | M["front.png"]).astype(np.uint8), connectivity=8); keepl = np.unique(lb[M["front.png"]]); U &= np.isin(lb, keepl[keepl > 0])
for bi in boxes:
    x0, y0, x1, y1 = [int(round(v * k)) for v in BOX4[bi]]; print("box %d: sheet %d px in the still; his outline over the clip adds %d px" % (bi, int(M["front.png"][y0:y1, x0:x1].sum()), int((U & ~M["front.png"])[y0:y1, x0:x1].sum())))
new = {f: M[f] | U for f in M}
for f in new: cv2.imwrite(os.path.join(out, f), new[f].astype(np.uint8) * 255)
for f in ("foot_row.npy", "front_labels.npy", "plate_behind.jpg"):
    if os.path.exists(os.path.join(src, f)) and not os.path.exists(os.path.join(out, f)): shutil.copy(os.path.join(src, f), os.path.join(out, f))
for d in ("plate", "far"):
    dst = os.path.join(out, d)
    if not os.path.lexists(dst): os.symlink(os.path.realpath(os.path.join(src, d)), dst)
if chk:
    rows = []
    for bi in boxes:
        x0, y0, x1, y1 = BOX4[bi]; im = cv2.imread(os.path.join(reg, "f_%04d.png" % 96))[y0:y1, x0:x1].copy()
        for m, col in ((M["front.png"], (0, 0, 255)), (new["front.png"], (0, 255, 255))):
            m4 = cv2.resize(m.astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST)[y0:y1, x0:x1]; e = cv2.morphologyEx(m4, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0; im[e] = col
        rows.append(cv2.resize(im, (600, 800)))
    cv2.imwrite(chk, np.hstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 90])
