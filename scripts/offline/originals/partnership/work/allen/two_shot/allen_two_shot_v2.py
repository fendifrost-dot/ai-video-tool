"""TEST 2 (no verified method yet): Allen in the passenger seat of the real handheld car take, as a body with depth
rather than a picture stuck to the seat. Fendi's take is the base; outside Allen's outline and the shadow he casts on
his own seat it is never altered (printed).

What changed from test 1, each answering something Fendi saw (19 Nov: "pasted", "things glitch around him", "the
console screen is appearing and disappearing", "connected to the seat in a 2 dimensional plane"):
  1. dashboard edge: one tracked shape cut per frame (dash_occluder.py), not a fresh colour guess per frame
  2. his own depth: he follows the passenger headrest, plus the extra slide a body 20 cm nearer the camera shows
     when the camera moves (measured from how the headrest slides against the rear seats)
  3. he shadows the seat behind him (the take's seat is lit as an empty seat)
  4. he is never frozen: a slow small sway of body and head, the nod on top
  5. camera-shake blur, soft edge, edge shading, light wrap and grain taken from the take

usage: allen_two_shot_v2.py <dx> <dy> <scale> <nod_start_frame> [stills_only]
env:   PAR (0.5) SHADOW (1) SWAY (1) EXPO (1.0) SAT (0.88) OUT (out2)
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
PAR = float(os.environ.get("PAR", "0.5"))
SHADOW = float(os.environ.get("SHADOW", "1"))
SWAY = float(os.environ.get("SWAY", "1"))
EXPO = float(os.environ.get("EXPO", "1.0"))
SAT = float(os.environ.get("SAT", "0.88"))
OUT = T + "/" + os.environ.get("OUT", "out2")
FPS = 24.2
rng = np.random.default_rng(7)

still = cv2.imread(W + "/passenger_seat_v5/allen_passenger_seat_v5_nobelt_final.png")
alpha0 = cv2.imread(T + "/allen_cut_alpha.png", 0).astype(np.float32) / 255.0
takes = sorted(glob.glob(T + "/take/t_*.png"))
N = len(takes)
H, Wd = 720, 1280
sh, sw = still.shape[:2]
gx, gy = np.meshgrid(np.arange(sw, dtype=np.float32), np.arange(sh, dtype=np.float32))

# ---------- Allen's layer: the still's own pixels, moved by the nod (LivePortrait's motion only) and a slow sway
lp = sorted(glob.glob(W + "/nod_test/out_v5/f_*.png"))
lpmask = cv2.imread(W + "/nod_test/out_v5/mask.png", 0).astype(np.float32) / 255.0
rest = cv2.cvtColor(cv2.imread(lp[0]), cv2.COLOR_BGR2GRAY)
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
dis.setFinestScale(0)
ys, xs = np.where(lpmask > 0.5)
NECK = (float(xs.mean()), float(ys.max()))                      # pivot of the head sway: under the chin
WAIST = (float(np.where(alpha0 > 0.5)[1].mean()), float(sh))     # pivot of the body sway: where he sits


def rot_flow(deg, pivot, weight):
    """Backward map of a small rotation about a pivot, faded by weight (1 = moves fully, 0 = stays)."""
    a = np.deg2rad(-deg)
    rx, ry = gx - pivot[0], gy - pivot[1]
    fx = (np.cos(a) - 1) * rx - np.sin(a) * ry
    fy = np.sin(a) * rx + (np.cos(a) - 1) * ry
    return fx * weight, fy * weight


def allen_layer(k):
    t = k / FPS
    fx = np.zeros((sh, sw), np.float32)
    fy = np.zeros((sh, sw), np.float32)
    if SWAY:
        head = SWAY * (0.6 * np.sin(2 * np.pi * t / 3.1 + 0.4) + 0.3 * np.sin(2 * np.pi * t / 1.3 + 1.0))
        body = SWAY * 0.25 * np.sin(2 * np.pi * t / 4.2 + 2.0)
        a, b = rot_flow(head, NECK, lpmask)
        c, d = rot_flow(body, WAIST, 1.0)
        fx, fy = fx + a + c, fy + b + d
    n = k - nod0 + 24                                            # the nod occupies LivePortrait frames 24..47
    if 24 <= n <= 47:
        cur = cv2.cvtColor(cv2.imread(lp[n]), cv2.COLOR_BGR2GRAY)
        flow = cv2.GaussianBlur(dis.calc(cur, rest, None), (0, 0), 3.0) * lpmask[..., None]
        flow[np.linalg.norm(flow, axis=2) < 0.05] = 0
        fx, fy = fx + flow[..., 0], fy + flow[..., 1]
    if not fx.any() and not fy.any():
        return still, alpha0
    mx, my = gx + fx, gy + fy
    return (cv2.remap(still, mx, my, cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT),
            cv2.remap(alpha0, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT))


# ---------- the take's depth layers, tracked separately (diag/layers_track.py)
L = np.load(T + "/diag/layers.npy", allow_pickle=True).item()
Ah, Ar = L["headrest"], L["rear"]
M0 = np.array([[sc, 0, dx], [0, sc, dy]], np.float32)            # still -> first take frame
a_y, a_x = np.where(alpha0 > 0.5)
head_pt = np.array([NECK[0] * sc + dx, (NECK[1] - 90) * sc + dy, 1.0])   # his head in the first take frame
rel = np.array([Ah[k] @ head_pt - Ar[k] @ head_pt for k in range(N)])    # headrest against rear seats, at his head
rel = np.stack([np.convolve(np.pad(rel[:, i], 3, mode="edge"), cv2.getGaussianKernel(7, 1.5).ravel(), mode="valid") for i in (0, 1)], 1)
extra = PAR * rel                                                # a body 20 cm nearer than the headrest slides this much more
print("headrest against rear seats at his head: x %.1f..%.1f, y %.1f..%.1f px; his extra slide (x%.2f): x %.1f..%.1f, y %.1f..%.1f px"
      % (rel[:, 0].min(), rel[:, 0].max(), rel[:, 1].min(), rel[:, 1].max(), PAR, extra[:, 0].min(), extra[:, 0].max(), extra[:, 1].min(), extra[:, 1].max()))
vel = np.gradient(np.array([A @ head_pt for A in Ah]), axis=0)   # px per frame at his head: the camera-shake blur
print("camera shake at his head: median %.1f, max %.1f px per frame" % (np.median(np.linalg.norm(vel, axis=1)), np.linalg.norm(vel, axis=1).max()))

# ---------- light: the bare headrest (gain) and a dark cabin patch (haze), followed through the take
patch_ref = np.array([[332, 440], [392, 440], [392, 600], [332, 600]], np.float32)
dark_ref = np.array([[470, 470], [640, 470], [640, 530], [470, 530]], np.float32)
seat_box = np.zeros((H, Wd), np.float32)
seat_box[395:720, 120:455] = 1                                   # the passenger seat and headrest in the first frame
seat_box = cv2.GaussianBlur(seat_box, (0, 0), 6)


def pmean(img, pts, A):
    p = cv2.transform(pts[None], A)[0].astype(np.int32)
    m = np.zeros((H, Wd), np.uint8)
    cv2.fillConvexPoly(m, p, 255)
    return np.array(cv2.mean(img, m)[:3])


ref = cv2.imread(takes[0])
I2 = np.eye(2, 3, dtype=np.float32)
ref_mean, dark0 = pmean(ref, patch_ref, I2), pmean(ref, dark_ref, I2)
inv0 = cv2.invertAffineTransform(M0)
sp = cv2.transform(patch_ref[None], inv0)[0].astype(np.int32)
sm = np.zeros((sh, sw), np.uint8)
cv2.fillConvexPoly(sm, sp, 255)
sm[alpha0 > 0.02] = 0
still_mean = np.array(cv2.mean(still, sm)[:3]) if sm.any() else ref_mean
cast = ref_mean / np.maximum(still_mean, 1)
cast = np.ones(3)                                               # the red-on-red patch gave a green tint in test 2 stills; neutral
gains, lifts = [], []
for k, f in enumerate(takes):
    img = cv2.imread(f)
    lift = np.clip(pmean(img, dark_ref, Ar[k]) - dark0, 0, 140)
    lifts.append(lift)
    gains.append(max((pmean(img, patch_ref, Ah[k]) - lift).mean(), 1) / max(ref_mean.mean(), 1))
gains = np.convolve(np.pad(np.array(gains), 1, mode="edge"), np.ones(3) / 3, mode="valid")
lifts = np.array(lifts)
print("light colour B,G,R:", np.round(cast, 2), " light on the headrest %.2f..%.2f of the first frame; haze max" % (gains.min(), gains.max()), np.round(lifts.max(0)))

# grain: what the take has in a flat patch and the still lacks
def grain(img, box):
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    hp = g - cv2.GaussianBlur(g, (0, 0), 1.5)
    x0, y0, x1, y1 = box
    return float(hp[y0:y1, x0:x1].std())


g_take = np.median([grain(cv2.imread(takes[k]), (40, 60, 240, 110)) for k in (30, 45, 60)])     # ceiling
g_still = grain(still, (int(WAIST[0]) - 60, sh - 150, int(WAIST[0]) + 60, sh - 90))
amp = float(np.sqrt(max(g_take ** 2 - (g_still * 0.6) ** 2, 0)))
print("grain: take %.2f, still %.2f -> added %.2f" % (g_take, g_still, amp))

os.makedirs(OUT, exist_ok=True)
worst_out, worst_fendi, shadow_px = 0, 0, 0
pick = {0, 9, 20, nod0 + 10, N - 1}
for k, f in enumerate(takes):
    if stills_only and k not in pick:
        continue
    img = cv2.imread(f)
    lay, al = allen_layer(k)
    A = Ah[k].copy()
    A[:, 2] += extra[k]
    M = (np.vstack([A, [0, 0, 1]]) @ np.vstack([M0, [0, 0, 1]]))[:2].astype(np.float32)
    lw = cv2.warpAffine(lay, M, (Wd, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    aw = cv2.warpAffine(al, M, (Wd, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
    aw = np.clip((cv2.GaussianBlur(aw, (0, 0), 0.9) - 0.14) / 0.72, 0, 1)        # the cut-out's hard rim pulled in and softened
    # camera-shake blur along the direction the cabin moved on this frame
    v = vel[k] * 0.6
    ln = float(np.linalg.norm(v))
    if ln > 1.2:
        n = int(np.ceil(ln)) | 1
        ker = np.zeros((n, n), np.float32)
        c = n // 2
        cv2.line(ker, (int(round(c - v[0] / 2)), int(round(c - v[1] / 2))), (int(round(c + v[0] / 2)), int(round(c + v[1] / 2))), 1.0, 1)
        ker /= ker.sum()
        lw, aw = cv2.filter2D(lw, -1, ker), cv2.filter2D(aw, -1, ker)
    lw = cv2.GaussianBlur(lw, (0, 0), 0.6)
    solid = aw.copy()                                             # his whole outline, before the dashboard hides his chest
    dash = cv2.GaussianBlur(cv2.imread(T + "/dash/d_%04d.png" % (k + 1), 0).astype(np.float32) / 255.0, (0, 0), 1.5)
    aw = aw * (1 - dash)
    # light: colour of the take's light, the headrest's brightness, saturation, the take's veil of haze
    lw = lw * cast[None, None, :] * EXPO * float(np.clip(gains[k], 0.55, 1.25))
    grey = lw.mean(2, keepdims=True)
    lw = grey + (lw - grey) * SAT
    dist = cv2.distanceTransform((solid > 0.5).astype(np.uint8), cv2.DIST_L2, 3)
    lw = lw * (0.90 + 0.10 * np.clip(dist / 12.0, 0, 1))[..., None]             # a round body falls off toward its edge
    band = (1 - np.clip(dist / 6.0, 0, 1))[..., None]
    lw = lw + 0.12 * band * (cv2.GaussianBlur(img, (0, 0), 14).astype(np.float32) - lw)     # the cabin's light wraps his edge
    hz = lifts[k][None, None, :]
    lw = lw * (1 - hz / 255.0) + hz
    if amp > 0:
        lw = lw + cv2.GaussianBlur(rng.normal(0, 1, (H, Wd)).astype(np.float32), (0, 0), 0.7)[..., None] * amp * 2.2
    lw = np.clip(lw, 0, 255)
    # his shadow on the seat behind him: light comes from the front left, so it falls right and a little down
    base = img.astype(np.float32)
    shd = np.zeros((H, Wd), np.float32)
    if SHADOW:
        sft = cv2.warpAffine(solid, np.float32([[1, 0, 20], [0, 1, 7]]), (Wd, H))
        shd = 0.42 * cv2.GaussianBlur(sft, (0, 0), 11) + 0.22 * cv2.GaussianBlur(solid, (0, 0), 6)
        shd = SHADOW * np.clip(shd, 0, 0.6) * cv2.warpAffine(seat_box, Ah[k], (Wd, H)) * (1 - dash) * (1 - solid)
        shd[shd < 0.004] = 0
        base = base * (1 - shd[..., None] * (1 - hz / 255.0 * 0.5))
    out = (base * (1 - aw[..., None]) + lw * aw[..., None]).round().astype(np.uint8)
    untouched = (aw == 0) & (shd == 0)
    out[untouched] = img[untouched]
    d = np.abs(out.astype(np.int16) - img.astype(np.int16)).max(2)
    worst_out = max(worst_out, int(d[untouched].max()))
    worst_fendi = max(worst_fendi, int(d[:, 700:].max()))
    shadow_px = max(shadow_px, int(((shd > 0) & (aw == 0)).sum()))
    cv2.imwrite(OUT + "/o_%04d.png" % (k + 1), out)
print("max |out-take| outside Allen's outline and his shadow on the seat:", worst_out)
print("max |out-take| on Fendi's half of the frame (x >= 700):", worst_fendi)
print("largest shadow area on the seat: %d px (%.1f %% of the frame)" % (shadow_px, 100.0 * shadow_px / (H * Wd)))
