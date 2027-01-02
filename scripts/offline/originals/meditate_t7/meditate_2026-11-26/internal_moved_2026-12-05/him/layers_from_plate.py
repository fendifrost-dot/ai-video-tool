"""The VIDEO PLATE as the picture of the Blender set, so the crane move runs over video, not over a still (30 Nov 2026), $0.
Fendi on shot1_terrace_v1 (video plate, camera locked): "Where's the crane camera movement?"
The set (terrace_set2.py) reads, per frame, <layers>/plate/p_####.jpg (the relief: terrace and everything on it) and
<layers>/far/c_####.jpg (the far card: valley, mountains, sky). Those were ONE still with a flag wave and a slid sky.
Here they are the Seedance plate's own frames, already registered to the still and balanced to it by lane/prep_room.py:
  plate  = the video frame; the thin uncovered border and the 30 rows under the 4K frame from the still (as
           room_from_plate.py); under the weapon racks' card (its cut-out grown 6 px) the still WITHOUT racks, so the
           video's own racks do not show twice behind the card when the camera moves; his shadow baked on the floor
           (the same ratios and floor mask as layers_6547_him)
  far    = the video frame where the still is far; the clean still behind the terrace and its things (the near mask grown
           3 px) and behind the racks: what the move uncovers there is the clean still, as before
Every pixel taken from a still is first brought to the VIDEO's tone at that place: the still times the local ratio
video / still measured on the video pixels round it (normalised blur, linear light, 32 / 120 / 480 px at 4K, the
smallest that has support). Without it the clean still showed as pale shapes of the racks in the sky once the camera
moved (first render, frame 192).
Masks, foot line and the racks card are the set's own (layers_6547_him, weapons_6547c): unchanged.
--free-left-monk (plate T1 try 2, where the monks bow): the left monk moves out of the still's outline. (1) His "front"
patch is dropped from front.png, so he stands in the same unbroken depth as the railing he sits against: with the patch,
a bright crack ran across his back when he bowed. (2) Where he is in this frame or was in the still (person outline,
selfie segmenter, grown 10 px) the plate keeps the VIDEO under the racks' card too: the still shown there put a second,
upright head of the still's monk behind the bars while the video's monk bowed (first render over try 2, frames 40-60).
STUDIO COPY (1 Dec 2026, the T7's is unchanged): --shadow-floor <v> (default 0.45, c9's) and --only a,b,c (single frames).
--cloud-drift <px over 192 frames, 4K> (1 Dec, integration pass): the video plate's sky does not move at all (frame 1
to 192: 0.00 px, 0.02 levels). The far card's sky slides sideways behind the ridge line, as terrace_layers.py did on the
still (14 px at 1536 wide = 20 px here); the ridge is found per column on the clean still, the same rule.
usage: layers_from_plate.py <reg dir> <out layers dir> <N> [--free-left-monk] [--shadow-dir D] [--shadow-floor 0.45] [--only 1,192] [--cloud-drift 20]"""
import cv2, sys, os, json, shutil, numpy as np
reg, out, N = sys.argv[1], sys.argv[2], int(sys.argv[3]); W_ = "/Volumes/T7/_avt_work/meditate_2026-11-26/"; L0 = W_ + "terrace/layers_6547_him/"; WP = W_ + "terrace/weapons_6547c/"
for d in ("plate", "far"): os.makedirs(os.path.join(out, d), exist_ok=True)
for f in ("near.png", "stand.png", "front.png", "foot_row.npy"): shutil.copy(L0 + f, os.path.join(out, f))
FREE = "--free-left-monk" in sys.argv
if FREE:
    fr_ = cv2.imread(L0 + "front.png", 0); drop = fr_[:, :700] > 127; fr_[:, :700] = 0; cv2.imwrite(os.path.join(out, "front.png"), fr_)
    # the dropped patch BELOW the traced foot line (his lap) becomes floor: left as "standing" it stood at the line's distance,
    # behind the clean floor plane, and a patch of bare stone covered his lap (second render over try 2)
    st_ = cv2.imread(L0 + "stand.png", 0); fw_ = np.load(L0 + "foot_row.npy"); rows_ = np.arange(st_.shape[0])[:, None]; st_[:, :700][drop & (rows_ >= fw_[None, :700])] = 0; cv2.imwrite(os.path.join(out, "stand.png"), st_)
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path="/Volumes/T7/Hyenas AVT edit/_avt_work/models/selfie_multiclass_256x256.tflite"), output_category_mask=False, output_confidence_masks=True))
    BX = (0, 1850, 820, 2670)                                      # the left monk's room, 4K pixels of the still's frame
    def person(bgr8):
        c = bgr8[BX[1]:BX[3], BX[0]:BX[2]]; r = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(cv2.resize(c, (512, 512)), cv2.COLOR_BGR2RGB)))
        m = np.zeros(bgr8.shape[:2], np.uint8); m[BX[1]:BX[3], BX[0]:BX[2]] = (cv2.resize(1 - r.confidence_masks[0].numpy_view().squeeze(), (BX[2] - BX[0], BX[3] - BX[1])) > 0.5); return m
S0 = cv2.imread(WP + "plate_weapons.jpg"); C0 = cv2.imread(WP + "clean_weapons.jpg"); PH, PW = S0.shape[:2]; W = 2160; H = int(round(PH * W / PW)); HV = 3840
up = lambda im, it=cv2.INTER_CUBIC: cv2.resize(im, (W, H), interpolation=it)
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
S = lin(up(S0).astype(np.float32) / 255); C = lin(up(C0).astype(np.float32) / 255)
J = json.load(open(os.path.join(reg, "prep_room.json"))); M = np.array(J["affine_plate_to_clip"], np.float32)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); cx = M[0, 0] * xx + M[0, 1] * yy + M[0, 2]; cy = M[1, 0] * xx + M[1, 1] * yy + M[1, 2]
inside = ((cx >= 2) & (cx <= W - 3) & (cy >= 2) & (cy <= HV - 3) & (yy <= HV - 3)).astype(np.uint8); cov = np.clip(cv2.distanceTransform(inside, cv2.DIST_L2, 5) / 20.0, 0, 1)[..., None]
near = up(cv2.imread(L0 + "near.png", 0), cv2.INTER_LINEAR) > 127; stand = up(cv2.imread(L0 + "stand.png", 0), cv2.INTER_LINEAR) > 127
ra = up(cv2.imread(WP + "racks_rgba.png", cv2.IMREAD_UNCHANGED)[..., 3], cv2.INTER_LINEAR) > 40
el = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
mr = cv2.GaussianBlur(cv2.dilate(ra.astype(np.uint8), el(8)).astype(np.float32), (0, 0), 2.0)[..., None]                 # 8 px at 4K = about 6 px on the still
mn = cv2.GaussianBlur(cv2.dilate((near | ra).astype(np.uint8), el(4)).astype(np.float32), (0, 0), 1.5)[..., None]
mn = np.maximum(mn, cv2.GaussianBlur(cv2.dilate(ra.astype(np.uint8), el(8)).astype(np.float32), (0, 0), 2.0)[..., None])
q = 4; sm = lambda a: cv2.resize(a, (W // q, H // q), interpolation=cv2.INTER_AREA); val = (cov[..., 0] > 0.999).astype(np.float32)
wr = sm(val * (mr[..., 0] < 0.004)); wn = sm(val * (mn[..., 0] < 0.004)); Sq, Cq = sm(S), sm(C)
def tone(v, ref, w):
    """local ratio video / still, from the video pixels that are trusted (w), per channel"""
    vq = cv2.resize(v, (W // q, H // q), interpolation=cv2.INTER_AREA); refq = Sq if ref is S else Cq; out_ = None; got = None
    for sg in (8, 30, 120):
        ws = cv2.GaussianBlur(w, (0, 0), sg); r_ = cv2.GaussianBlur(vq * w[..., None], (0, 0), sg) / np.maximum(cv2.GaussianBlur(refq * w[..., None], (0, 0), sg), 1e-5); ok = (ws > 0.08)[..., None].astype(np.float32)
        if out_ is None: out_, got = r_ * ok, ok
        else: out_ = out_ + r_ * ok * (1 - got); got = np.maximum(got, ok)
    g_ = (vq * w[..., None]).reshape(-1, 3).sum(0) / np.maximum((refq * w[..., None]).reshape(-1, 3).sum(0), 1e-5); out_ = out_ + g_ * (1 - got)
    return cv2.resize(np.clip(cv2.GaussianBlur(out_, (0, 0), 3), 0.6, 1.6), (W, H), interpolation=cv2.INTER_LINEAR)
still_monk = person(up(S0)) if FREE else None
SHD = sys.argv[sys.argv.index("--shadow-dir") + 1] if "--shadow-dir" in sys.argv else W_ + "him/shadow"      # 1 Dec: him/shadow2 = the pillow's true footprint
Rt = {n: cv2.imread(os.path.join(SHD, "ratio_%04d.png" % n), cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535 for n in (1, 96, 192)}
ff = cv2.GaussianBlur((near & ~stand).astype(np.float32), (0, 0), 2.1); hh = int(round(1920 * W / 1080))
print("grid %dx%d; from the still: uncovered border and bottom %.2f %%, behind the racks %.2f %%; far card from the clean still %.1f %%" % (W, H, 100 * (1 - cov.mean()), 100 * mr.mean(), 100 * mn.mean()), flush=True)
SFLOOR = float(sys.argv[sys.argv.index("--shadow-floor") + 1]) if "--shadow-floor" in sys.argv else 0.45      # Studio copy, 1 Dec: a SUN shadow is itself at 0.45 of lit and the contact under the cushion darker; c9's value stays the default
ONLY = [int(v) for v in sys.argv[sys.argv.index("--only") + 1].split(",")] if "--only" in sys.argv else None      # Studio copy: a check of single frames
DRIFT = float(sys.argv[sys.argv.index("--cloud-drift") + 1]) if "--cloud-drift" in sys.argv else 0.0
if DRIFT:
    gc_ = cv2.cvtColor(C0, cv2.COLOR_BGR2GRAY); gb_ = cv2.GaussianBlur(gc_, (0, 0), 4).astype(np.float32); gy_ = np.abs(cv2.Sobel(gb_, cv2.CV_32F, 0, 1, ksize=3)); sky_ = np.zeros((PH, PW), np.uint8)
    for x_ in range(PW):
        col_ = gy_[: int(0.55 * PH), x_]; ridge_ = np.argmax(col_ > 5.5) if (col_ > 5.5).any() else int(0.30 * PH); sky_[: max(ridge_ - 6, 0), x_] = 1
    sky_ = cv2.medianBlur(sky_ * 255, 31) // 255; skyf = up(cv2.GaussianBlur(sky_.astype(np.float32), (0, 0), 4), cv2.INTER_LINEAR)[..., None]; print("cloud drift %.0f px over 192 frames; sky area %.1f %%" % (DRIFT, 100 * float(skyf.mean())), flush=True)
for n in (ONLY or range(1, N + 1)):
    v8 = np.zeros((H, W, 3), np.uint8); v8[:HV] = cv2.imread(os.path.join(reg, "f_%04d.png" % n)); v = lin(v8.astype(np.float32) / 255); v[HV:] = 0
    mrn = mr
    if FREE: mk = cv2.GaussianBlur(cv2.dilate(np.maximum(person(v8), still_monk), el(10)).astype(np.float32), (0, 0), 2.0)[..., None]; mrn = mr * (1 - mk)
    if n <= 96: u = (n - 1) / 95; r = Rt[1] * (1 - u) + Rt[96] * u
    else: u = (n - 96) / 96; r = Rt[96] * (1 - u) + Rt[192] * u
    r = np.maximum(r, SFLOOR); rr = np.ones((H, W), np.float32); rr[:min(hh, H)] = cv2.resize(r, (W, hh), interpolation=cv2.INTER_LINEAR)[:H]; rr = 1 - (1 - rr) * ff
    Sm = S * tone(v, S, wr); Cm = C * tone(v, C, wn)
    p = v * cov + Sm * (1 - cov); p = (p * (1 - mrn) + Sm * mrn) * rr[..., None]
    c = v * cov + Cm * (1 - cov); c = c * (1 - mn) + Cm * mn
    if DRIFT: c = c * (1 - skyf) + cv2.warpAffine(c, np.float32([[1, 0, DRIFT * (n - 1) / 191.0], [0, 1, 0]]), (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) * skyf
    cv2.imwrite(os.path.join(out, "plate", "p_%04d.jpg" % n), (np.clip(srgb(p), 0, 1) * 255).round().astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 97])
    cv2.imwrite(os.path.join(out, "far", "c_%04d.jpg" % n), (np.clip(srgb(c), 0, 1) * 255).round().astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 97])
    if n in (1, 96, 192): print("frame", n, "darkest shadow ratio %.3f" % float(rr.min()), flush=True)
print("wrote", N, "plate and far frames to", out)
