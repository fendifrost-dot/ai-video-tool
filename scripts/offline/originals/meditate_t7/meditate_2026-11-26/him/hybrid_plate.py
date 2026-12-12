"""The plate for the crane set = the APPROVED STILL, with the Seedance plate only where something MOVES. $0. 30 Nov 2026.
WHY: the approved still is in his light (§34: veiled sun high behind camera 6547, the racks' shadows soft). The Seedance
plate (T1 try 2) kept the framing but redrew the light: crisp bar shadows of the right rack falling TOWARD the camera
and firm shadows by the monks, i.e. a hard sun behind the scene (Grokbot, 30 Nov: "the sun is back-right, his key is
front-left"). The still is also sharper (1536 px wide against 1080).
WHAT: per frame, in the still's 4K frame (as lane/prep_room.py registered it):
  out = still, except inside M where it is the video frame brought to the still's tone at that place
  M   = every monk where he is in this frame or was in the still (selfie segmenter, grown 6 px)
        + everything that changes over the clip and is NOT floor and not under the racks (flags, a bird, robes)
  The floor, the railing, the stupas, the monastery, the valley and the sky are the still's: no video shadow on the stone.
Output: <out reg dir>/f_####.png + prep_room.json (identity: the frame is covered everywhere) for him/layers_from_plate.py.
usage: hybrid_plate.py <reg dir> <out reg dir> <N> [check.jpg]"""
import cv2, sys, os, json, numpy as np, mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision
reg, out, N = sys.argv[1], sys.argv[2], int(sys.argv[3]); chk = sys.argv[4] if len(sys.argv) > 4 and not sys.argv[4].startswith("--") else None; os.makedirs(out, exist_ok=True)
W_ = "/Volumes/T7/_avt_work/meditate_2026-11-26/"; L0 = W_ + "terrace/layers_6547_him/"; WP = W_ + "terrace/weapons_6547c/"; W, HV = 2160, 3840
S0 = cv2.imread(WP + "plate_weapons.jpg"); PH, PW = S0.shape[:2]; H = int(round(PH * W / PW)); up = lambda im, it=cv2.INTER_CUBIC: cv2.resize(im, (W, H), interpolation=it)[:HV]
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
S8 = up(S0); S = lin(S8.astype(np.float32) / 255); el = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
near = up(cv2.imread(L0 + "near.png", 0), cv2.INTER_LINEAR) > 127; stand = up(cv2.imread(L0 + "stand.png", 0), cv2.INTER_LINEAR) > 127; floor = near & ~stand
ra = cv2.dilate((up(cv2.imread(WP + "racks_rgba.png", cv2.IMREAD_UNCHANGED)[..., 3], cv2.INTER_LINEAR) > 40).astype(np.uint8), el(10)) > 0
J = json.load(open(os.path.join(reg, "prep_room.json"))); A = np.array(J["affine_plate_to_clip"], np.float32); yy, xx = np.mgrid[0:HV, 0:W].astype(np.float32); cx = A[0, 0] * xx + A[0, 1] * yy + A[0, 2]; cy = A[1, 0] * xx + A[1, 1] * yy + A[1, 2]
cov = np.clip(cv2.distanceTransform(((cx >= 2) & (cx <= W - 3) & (cy >= 2) & (cy <= HV - 3)).astype(np.uint8), cv2.DIST_L2, 5) / 20.0, 0, 1)
seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path="/Volumes/T7/Hyenas AVT edit/_avt_work/models/selfie_multiclass_256x256.tflite"), output_category_mask=False, output_confidence_masks=True))
BOX = [(0, 1850, 820, 2670), (760, 1850, 1200, 2330), (1060, 1850, 1460, 2330), (1330, 1850, 1760, 2330), (1820, 1900, 2160, 2700)]   # x0, y0, x1, y1: left monk, the three at the back, the two at the right edge
def person(bgr8):
    m = np.zeros((HV, W), np.uint8)
    for (x0, y0, x1, y1) in BOX:
        r = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(cv2.resize(bgr8[y0:y1, x0:x1], (512, 512)), cv2.COLOR_BGR2RGB)))
        m[y0:y1, x0:x1] |= (cv2.resize(1 - r.confidence_masks[0].numpy_view().squeeze(), (x1 - x0, y1 - y0)) > 0.5).astype(np.uint8)
    return m
# --box0-reg <reg dir> (1 Dec): the LEFT MONK's room (BOX[0]) comes from ANOTHER registered plate. Fendi on c6: "the monks
# head when he bows on the left has some artifacts and AI drift". In plate T1 try 1 he sits and breathes, the same head on
# every frame; in try 2 he bows and the model redraws his head. The others keep try 2. Border of the room cross-faded 30 px.
alt = sys.argv[sys.argv.index("--box0-reg") + 1] if "--box0-reg" in sys.argv else None
wb = np.zeros((HV, W), np.float32); wb[BOX[0][1] + 30:BOX[0][3] - 30, 0:BOX[0][2] - 30] = 1; wb = cv2.GaussianBlur(wb, (0, 0), 12)[..., None]
def V(n):
    a = cv2.imread(os.path.join(reg, "f_%04d.png" % n))
    if alt is None: return a
    b = cv2.imread(os.path.join(alt, "f_%04d.png" % n)); return (a.astype(np.float32) * (1 - wb) + b.astype(np.float32) * wb).round().astype(np.uint8)
# what changes over the clip (every 4th frame), outside the floor and the racks' card
g = lambda im: cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (0, 0), 2.0).astype(np.float32); lo = hi = None
for n in range(1, N + 1, 4):
    q = g(V(n)); lo = q if lo is None else np.minimum(lo, q); hi = q if hi is None else np.maximum(hi, q)
raw_ = cv2.dilate(ra.astype(np.uint8), el(30)) > 0                # wider than the card: the VIDEO drew its own racks, a little off the card's; a flag fluttering behind a bar brought pieces of those bars in (test, frame 48)
T = ((hi - lo) > 22) & ~floor & ~raw_; T = cv2.morphologyEx(T.astype(np.uint8), cv2.MORPH_OPEN, el(2)); T = cv2.dilate(T, el(8)) > 0
ps = person(S8); ps4 = cv2.dilate(ps, el(4)); ps40 = cv2.dilate(ps, el(40)); print("still: monks %.2f %% of the frame; moving and not floor %.2f %%" % (100 * ps.mean(), 100 * T.mean()), flush=True)
q4 = 4; sm = lambda a: cv2.resize(a, (W // q4, HV // q4), interpolation=cv2.INTER_AREA); Sq = sm(S)
def tone(v, w):
    """local ratio still / video from the pixels both pictures share unchanged (w), per channel"""
    vq = sm(v); o = None; got = None
    for sg in (8, 30, 120):
        ws = cv2.GaussianBlur(w, (0, 0), sg); r_ = cv2.GaussianBlur(Sq * w[..., None], (0, 0), sg) / np.maximum(cv2.GaussianBlur(vq * w[..., None], (0, 0), sg), 1e-5); ok = (ws > 0.08)[..., None].astype(np.float32)
        if o is None: o, got = r_ * ok, ok
        else: o = o + r_ * ok * (1 - got); got = np.maximum(got, ok)
    gl = (Sq * w[..., None]).reshape(-1, 3).sum(0) / np.maximum((vq * w[..., None]).reshape(-1, 3).sum(0), 1e-5); o = o + gl * (1 - got)
    return cv2.resize(np.clip(cv2.GaussianBlur(o, (0, 0), 3), 0.6, 1.6), (W, HV), interpolation=cv2.INTER_LINEAR)
shown = []
for n in range(1, N + 1):
    v8 = V(n); pv = person(v8); M = (cv2.dilate(np.maximum(pv, ps), el(6)) > 0) | T
    if alt is not None:   # the left monk of try 1 sits where the still's monk sits: his outline is the video's INSIDE the still's (grown 4 px), not grown, and nothing "moving" within 40 px of him counts. Grown 6 px and joined with the still's, it carried a piece of the VIDEO's own rack post in above his head (first build, frame 96: a blob over his head; the "tuft" on his head in c5 and c6)
        x0, y0, x1, y1 = BOX[0]; m0 = (pv[y0:y1, x0:x1] > 0) & (ps4[y0:y1, x0:x1] > 0); keepT = T[y0:y1, x0:x1] & ~(ps40[y0:y1, x0:x1] > 0); M[y0:y1, x0:x1 - 60] = (m0 | keepT)[:, :x1 - x0 - 60]
    Mf_ = None; Mf = cv2.GaussianBlur(M.astype(np.float32), (0, 0), 2.0) * cov   # 6 px (was 12): at 12 the softer video stone showed as a halo round the left monk (env4k_h first render, frame 192)
    w = sm(((~cv2.dilate(M.astype(np.uint8), el(16)).astype(bool)) & ~ra & (cov > 0.999)).astype(np.float32)); v = lin(v8.astype(np.float32) / 255)
    o = S * (1 - Mf[..., None]) + v * tone(v, w) * Mf[..., None]; o8 = (np.clip(srgb(o), 0, 1) * 255).round().astype(np.uint8); cv2.imwrite(os.path.join(out, "f_%04d.png" % n), o8, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    if n in (1, 48, 96, 192):
        print("frame %d: video on %.2f %% of the frame" % (n, 100 * Mf.mean()), flush=True)
        if chk: ov = o8.copy(); ov[..., 2] = np.maximum(ov[..., 2], (Mf * 160).astype(np.uint8)); shown.append(np.hstack([v8[1750:2750], o8[1750:2750], ov[1750:2750]]))
json.dump({"affine_plate_to_clip": [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]], "note": "hybrid_plate.py: the still with the video's moving parts; covered everywhere", "from": reg}, open(os.path.join(out, "prep_room.json"), "w"))
if chk: cv2.imwrite(chk, cv2.resize(np.vstack(shown), None, fx=0.35, fy=0.35, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 88])
print("wrote", N, "frames to", out)
