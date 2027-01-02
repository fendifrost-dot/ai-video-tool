"""TEST (no verified method yet): Allen, cut from the approved still, laid into the passenger seat of the real
handheld car take and tracked to the cabin frame by frame. Fendi's take is the base and is never altered outside
Allen's own outline (printed).

usage: allen_two_shot.py <dx> <dy> <scale> <nod_start_frame> [stills_only]
"""
import glob
import os
import sys

import cv2
import numpy as np

W = "/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/work/allen"
T = W + "/two_shot"
dx, dy, sc, nod0 = float(sys.argv[1]), float(sys.argv[2]), float(sys.argv[3]), int(sys.argv[4])
stills_only = len(sys.argv) > 5

still = cv2.imread(W + "/passenger_seat_v5/allen_passenger_seat_v5_nobelt_final.png")
alpha0 = cv2.imread(T + "/allen_cut_alpha.png", 0).astype(np.float32) / 255.0
takes = sorted(glob.glob(T + "/take/t_*.png"))
H, Wd = 720, 1280
sh, sw = still.shape[:2]

# --- Allen's layer per frame: the still, or the still's own pixels moved by the nod (same flow moves the matte)
lp = sorted(glob.glob(W + "/nod_test/out_v5/f_*.png"))
lpmask = cv2.imread(W + "/nod_test/out_v5/mask.png", 0).astype(np.float32) / 255.0
rest = cv2.cvtColor(cv2.imread(lp[0]), cv2.COLOR_BGR2GRAY)
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
dis.setFinestScale(0)
gx, gy = np.meshgrid(np.arange(sw, dtype=np.float32), np.arange(sh, dtype=np.float32))


def allen_layer(k):
    n = k - nod0 + 24                       # nod occupies LivePortrait frames 24..47
    if n < 24 or n > 47:
        return still, alpha0
    cur = cv2.cvtColor(cv2.imread(lp[n]), cv2.COLOR_BGR2GRAY)
    flow = cv2.GaussianBlur(dis.calc(cur, rest, None), (0, 0), 3.0) * lpmask[..., None]
    flow[np.linalg.norm(flow, axis=2) < 0.05] = 0
    mx, my = gx + flow[..., 0], gy + flow[..., 1]
    return (cv2.remap(still, mx, my, cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT),
            cv2.remap(alpha0, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT))


# --- track the cabin (headrest, seat backs, rear seats) from the first frame of the take
ref = cv2.imread(takes[0])
rg = cv2.cvtColor(ref, cv2.COLOR_BGR2GRAY)
region = np.zeros((H, Wd), np.uint8)
region[385:610, 150:900] = 255
p0 = cv2.goodFeaturesToTrack(rg, 400, 0.01, 6, mask=region)
lk = dict(winSize=(31, 31), maxLevel=4, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 40, 0.01))
M0 = np.array([[sc, 0, dx], [0, sc, dy]], np.float32)          # still -> first take frame
patch_ref = np.array([[332, 440], [392, 440], [392, 600], [332, 600]], np.float32)   # bare headrest, right of his head


def patch_mean(img, A):
    pts = cv2.transform(patch_ref[None], A)[0].astype(np.int32)
    m = np.zeros((H, Wd), np.uint8)
    cv2.fillConvexPoly(m, pts, 255)
    return np.array(cv2.mean(img, m)[:3])


dark_ref_patch = np.array([[470, 470], [640, 470], [640, 530], [470, 530]], np.float32)


def dark_mean(img, A):
    pts = cv2.transform(dark_ref_patch[None], A)[0].astype(np.int32)
    m = np.zeros((H, Wd), np.uint8)
    cv2.fillConvexPoly(m, pts, 255)
    return np.array(cv2.mean(img, m)[:3])


ref_mean = patch_mean(ref, np.eye(2, 3, dtype=np.float32))
dark0 = dark_mean(ref, np.eye(2, 3, dtype=np.float32))
lifts = []
# colour of the same bare headrest in the still (mapped back through M0)
inv0 = cv2.invertAffineTransform(M0)
sp = cv2.transform(patch_ref[None], inv0)[0].astype(np.int32)
sm = np.zeros((sh, sw), np.uint8)
cv2.fillConvexPoly(sm, sp, 255)
sm[alpha0 > 0.02] = 0
still_mean = np.array(cv2.mean(still, sm)[:3]) if sm.any() else ref_mean
base_gain = np.clip(ref_mean / np.maximum(still_mean, 1), 0.6, float(os.environ.get('MAXGAIN', '1.3')))
print("base gain B,G,R (take headrest / still headrest):", np.round(base_gain, 2), " track points:", len(p0))

region[:] = 0
region[300:610, 100:900] = 255                                 # sunroof edge, headrest, seat backs, rear seats
A_list, gains, cc = [], [], []
A_prev = np.eye(2, 3, dtype=np.float32)
prev_g = rg
crit = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 80, 1e-5)
for k, f in enumerate(takes):
    img = cv2.imread(f)
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    if k:
        m = cv2.warpAffine(region, A_prev, (Wd, H), flags=cv2.INTER_NEAREST)     # the cabin region, where it was last frame
        Wm = np.eye(2, 3, dtype=np.float32)
        try:
            c, Wm = cv2.findTransformECC(prev_g, g, Wm, cv2.MOTION_EUCLIDEAN, crit, m, 5)
        except cv2.error:
            c, Wm = 0.0, np.eye(2, 3, dtype=np.float32)
        cc.append(c)
        A_prev = (np.vstack([Wm, [0, 0, 1]]) @ np.vstack([A_prev, [0, 0, 1]]))[:2].astype(np.float32)
    A_list.append(A_prev)
    lift = np.clip(dark_mean(img, A_prev) - dark0, 0, 140)
    lifts.append(lift)
    gains.append(max((patch_mean(img, A_prev) - lift).mean(), 1) / max(ref_mean.mean(), 1))
    prev_g = g
print("frame-to-frame match (1 = perfect): min %.3f, median %.3f; failed: %d" % (min(cc), float(np.median(cc)), sum(1 for x in cc if x == 0)))
A_arr = np.array(A_list)
A_s = A_arr.copy()
for i in range(len(A_arr)):                                    # light smoothing: handheld jitter stays, tracker noise goes
    lo, hi = max(0, i - 1), min(len(A_arr), i + 2)
    A_s[i] = A_arr[lo:hi].mean(0)
gains = np.convolve(np.pad(np.array(gains), 1, mode="edge"), np.ones(3) / 3, mode="valid")
lifts = np.array(lifts)
print('haze (rise of the dark cabin) max B,G,R:', np.round(lifts.max(0)))
print("cabin drift x %.0f..%.0f px, y %.0f..%.0f px" % (
    A_arr[:, 0, 2].min(), A_arr[:, 0, 2].max(), A_arr[:, 1, 2].min(), A_arr[:, 1, 2].max()),
    " light on the headrest %.2f..%.2f of the first frame" % (gains.min(), gains.max()))

os.makedirs(T + "/out", exist_ok=True)
worst = 0
pick = {0, nod0 + 10, len(takes) - 1}
for k, f in enumerate(takes):
    if stills_only and k not in pick:
        continue
    img = cv2.imread(f)
    lay, al = allen_layer(k)
    M = np.vstack([A_s[k], [0, 0, 1]]) @ np.vstack([M0, [0, 0, 1]])
    M = M[:2].astype(np.float32)
    lw = cv2.warpAffine(lay, M, (Wd, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
    aw = cv2.warpAffine(al, M, (Wd, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
    # the dashboard edge is in front of him: pale, unsaturated, at the bottom of the frame
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    dash = ((hsv[..., 1] < 70) & (hsv[..., 2] > 110)).astype(np.uint8)
    dash[:540] = 0
    dash = cv2.morphologyEx(dash, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    n, lab, stt, _ = cv2.connectedComponentsWithStats(dash)
    keep = np.zeros_like(dash)
    for i in range(1, n):
        if stt[i, cv2.CC_STAT_AREA] > 4000:
            keep[lab == i] = 1
    # everything below the dashboard's top edge is dashboard too (his chest never shows under it)
    cols = keep.any(0)
    top = np.where(cols, keep.argmax(0), H)
    below = (np.arange(H)[:, None] >= top[None, :]).astype(np.float32)
    below = cv2.GaussianBlur(below, (0, 0), 1.2)
    aw = aw * (1 - below)
    lw = lw.astype(np.float32) * base_gain[None, None, :] * float(np.clip(gains[k], 0.55, 1.25))
    grey = lw.mean(2, keepdims=True)
    lw = grey + (lw - grey) * float(os.environ.get('SAT', '0.88'))
    hz = lifts[k][None, None, :]
    lw = np.clip(lw * (1 - hz / 255.0) + hz, 0, 255)                # the take's own veil of light over him too
    out = (img.astype(np.float32) * (1 - aw[..., None]) + lw * aw[..., None]).round().astype(np.uint8)
    untouched = aw == 0
    out[untouched] = img[untouched]
    worst = max(worst, int(np.abs(out.astype(np.int16) - img.astype(np.int16))[untouched].max()))
    cv2.imwrite(T + "/out/o_%04d.png" % (k + 1), out)
print("max |out-take| outside Allen's outline:", worst)
