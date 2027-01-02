"""TEST 3 (no verified method yet): Allen in the passenger seat of the real handheld car take.

Test 2 gave him his own depth (headrest track + parallax), a steady dashboard edge, his shadow on the seat, a sway and
shake blur. Fendi, 19 Nov: "Let's try to fix it". Measured on test 2: his skin sat at Lab a,b (8, 10) beside Fendi's
(19, 15) under the same cabin light, i.e. grey. Test 3 adds the light:
  - his colour brought to the take's warm light (Lab shift, no desaturation)
  - the light on a face in this cabin comes from the front and low (dash and phone glow): a gentle ramp over his head
  - the dashboard in front of him shades his chest where they meet
  - when the street light floods in from his window side, a warm rim on the edges of him that face it
  - S: output scale against the 720p tracks (1.5 = 1080p from take1080/)

usage: allen_two_shot_v3.py <dx> <dy> <scale> <nod_start_frame> [stills_only]
env:   S (1) PAR (0.5) SHADOW (1) SWAY (1) EXPO (1.12) WARM (1) RIM (1) OUT (out3)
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
S = float(os.environ.get("S", "1"))
PAR = float(os.environ.get("PAR", "0.5"))
SHADOW = float(os.environ.get("SHADOW", "1"))
SWAY = float(os.environ.get("SWAY", "1"))
EXPO = float(os.environ.get("EXPO", "1.12"))
WARM = float(os.environ.get("WARM", "1"))
RIM = float(os.environ.get("RIM", "0"))      # off: at 1 it drew a glowing outline round him in the flare frames
OUT = T + "/" + os.environ.get("OUT", "out3")
FPS = 24.0
rng = np.random.default_rng(7)

still = cv2.imread(W + "/passenger_seat_v5/allen_passenger_seat_v5_nobelt_final.png")
alpha0 = cv2.imread(T + "/allen_cut_alpha.png", 0).astype(np.float32) / 255.0
takes720 = sorted(glob.glob(T + "/take/t_*.png"))
takes = takes720 if S == 1 else sorted(glob.glob(T + "/take1080/t_*.png"))
N = len(takes720)
assert len(takes) == N, (len(takes), N)
H, Wd = int(round(720 * S)), int(round(1280 * S))
sh, sw = still.shape[:2]
gx, gy = np.meshgrid(np.arange(sw, dtype=np.float32), np.arange(sh, dtype=np.float32))

# ---------- Allen's layer: the still's own pixels, moved by the nod (LivePortrait's motion only) and a slow sway
lp = sorted(glob.glob(W + "/nod_test/out_v5/f_*.png"))
lpmask = cv2.imread(W + "/nod_test/out_v5/mask.png", 0).astype(np.float32) / 255.0
rest = cv2.cvtColor(cv2.imread(lp[0]), cv2.COLOR_BGR2GRAY)
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
dis.setFinestScale(0)
ys, xs = np.where(lpmask > 0.5)
NECK = (float(xs.mean()), float(ys.max()))
WAIST = (float(np.where(alpha0 > 0.5)[1].mean()), float(sh))
# light from the front and low: darker under the cap, brighter at mouth and chin (multiplies his own pixels)
ramp = np.clip((gy - ys.min()) / max(ys.max() - ys.min(), 1), 0, 1)
front_low = 1 + lpmask * ((0.90 + 0.22 * ramp) - 1)
still_lit = np.clip(still.astype(np.float32) * front_low[..., None], 0, 255).astype(np.uint8)


def rot_flow(deg, pivot, weight):
    a = np.deg2rad(-deg)
    rx, ry = gx - pivot[0], gy - pivot[1]
    return ((np.cos(a) - 1) * rx - np.sin(a) * ry) * weight, (np.sin(a) * rx + (np.cos(a) - 1) * ry) * weight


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
    n = k - nod0 + 24
    if 24 <= n <= 47:
        cur = cv2.cvtColor(cv2.imread(lp[n]), cv2.COLOR_BGR2GRAY)
        flow = cv2.GaussianBlur(dis.calc(cur, rest, None), (0, 0), 3.0) * lpmask[..., None]
        flow[np.linalg.norm(flow, axis=2) < 0.05] = 0
        fx, fy = fx + flow[..., 0], fy + flow[..., 1]
    if not fx.any() and not fy.any():
        return still_lit, alpha0
    mx, my = gx + fx, gy + fy
    return (cv2.remap(still_lit, mx, my, cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT),
            cv2.remap(alpha0, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT))


def up(A):
    """A 720p track at the output scale."""
    B = A.copy()
    B[:, 2] *= S
    return B


# ---------- the take's depth layers, tracked separately at 720p (diag/layers_track.py)
L = np.load(T + "/diag/layers.npy", allow_pickle=True).item()
Ah, Ar = L["headrest"], L["rear"]
M0 = np.array([[sc * S, 0, dx * S], [0, sc * S, dy * S]], np.float32)      # still -> first take frame
head_pt = np.array([NECK[0] * sc + dx, (NECK[1] - 90) * sc + dy, 1.0])      # 720p
rel = np.array([Ah[k] @ head_pt - Ar[k] @ head_pt for k in range(N)])
rel = np.stack([np.convolve(np.pad(rel[:, i], 3, mode="edge"), cv2.getGaussianKernel(7, 1.5).ravel(), mode="valid") for i in (0, 1)], 1)
extra = PAR * rel * S
vel = np.gradient(np.array([A @ head_pt for A in Ah]), axis=0) * S

# ---------- light, measured on the 720p frames: bare headrest (gain), dark cabin patch (haze)
patch_ref = np.array([[332, 440], [392, 440], [392, 600], [332, 600]], np.float32)
dark_ref = np.array([[470, 470], [640, 470], [640, 530], [470, 530]], np.float32)
seat_box = np.zeros((H, Wd), np.float32)
seat_box[int(395 * S):H, int(120 * S):int(455 * S)] = 1
seat_box = cv2.GaussianBlur(seat_box, (0, 0), 6 * S)


def pmean(img, pts, A):
    p = cv2.transform(pts[None], A)[0].astype(np.int32)
    m = np.zeros((720, 1280), np.uint8)
    cv2.fillConvexPoly(m, p, 255)
    return np.array(cv2.mean(img, m)[:3])


ref = cv2.imread(takes720[0])
I2 = np.eye(2, 3, dtype=np.float32)
ref_mean, dark0 = pmean(ref, patch_ref, I2), pmean(ref, dark_ref, I2)
gains, lifts = [], []
for k, f in enumerate(takes720):
    img = cv2.imread(f)
    lift = np.clip(pmean(img, dark_ref, Ar[k]) - dark0, 0, 140)
    lifts.append(lift)
    gains.append(max((pmean(img, patch_ref, Ah[k]) - lift).mean(), 1) / max(ref_mean.mean(), 1))
gains = np.convolve(np.pad(np.array(gains), 1, mode="edge"), np.ones(3) / 3, mode="valid")
lifts = np.array(lifts)
flare = np.clip(lifts.mean(1) / 70.0, 0, 1)
print("light on the headrest %.2f..%.2f of the first frame; haze max %s; flare frames (>0.2): %d"
      % (gains.min(), gains.max(), np.round(lifts.max(0)), int((flare > 0.2).sum())))

os.makedirs(OUT, exist_ok=True)
worst_out, worst_fendi = 0, 0
pick = {0, 12, 20, 40, nod0 + 10, N - 1}
for k, f in enumerate(takes):
    if stills_only and k not in pick:
        continue
    img = cv2.imread(f)
    lay, al = allen_layer(k)
    A = up(Ah[k])
    A[:, 2] += extra[k]
    M = (np.vstack([A, [0, 0, 1]]) @ np.vstack([M0, [0, 0, 1]]))[:2].astype(np.float32)
    lw = cv2.warpAffine(lay, M, (Wd, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    aw = cv2.warpAffine(al, M, (Wd, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
    aw = np.clip((cv2.GaussianBlur(aw, (0, 0), 0.9 * S) - 0.14) / 0.72, 0, 1)
    v = vel[k] * 0.6
    ln = float(np.linalg.norm(v))
    if ln > 1.2:
        n = int(np.ceil(ln)) | 1
        ker = np.zeros((n, n), np.float32)
        c = n // 2
        cv2.line(ker, (int(round(c - v[0] / 2)), int(round(c - v[1] / 2))), (int(round(c + v[0] / 2)), int(round(c + v[1] / 2))), 1.0, 1)
        ker /= ker.sum()
        lw, aw = cv2.filter2D(lw, -1, ker), cv2.filter2D(aw, -1, ker)
    lw = cv2.GaussianBlur(lw, (0, 0), 0.45 * S)
    solid = aw.copy()
    dash = cv2.imread(T + "/dash/d_%04d.png" % (k + 1), 0)
    if S != 1:
        dash = cv2.resize(dash, (Wd, H), interpolation=cv2.INTER_LINEAR)
    dash_hard = dash.astype(np.float32) / 255.0
    dash = cv2.GaussianBlur(dash_hard, (0, 0), 1.5 * S)
    aw = aw * (1 - dash)
    # exposure with the take's light, then the take's warm colour (Lab), no desaturation
    lw = np.clip(lw * EXPO * float(np.clip(gains[k], 0.55, 1.25)), 0, 255)
    if WARM:
        lab = cv2.cvtColor(lw.astype(np.uint8), cv2.COLOR_BGR2LAB).astype(np.float32)
        wgt = np.clip(lab[..., 0] / 70.0, 0.25, 1.0)
        lab[..., 0] = np.clip(lab[..., 0] + 0.10 * (lab[..., 0] - 60), 0, 255)       # a little more snap in the lights
        red = np.clip((lab[..., 1] - 128 - 30) / 12.0, 0, 1)                       # 0 on skin, 1 on the red knit and cap
        lab[..., 1] += WARM * 6.5 * wgt * (1 - red)
        lab[..., 2] += WARM * 3.5 * wgt * (1 - red)
        lab[..., 1] = np.where(lab[..., 1] > 168, 168 + (lab[..., 1] - 168) * 0.45, lab[..., 1])   # the knit no louder than the seats
        lab[..., 0] *= 1 - 0.10 * red
        lw = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)
    dist = cv2.distanceTransform((solid > 0.5).astype(np.uint8), cv2.DIST_L2, 3)
    lw = lw * (0.90 + 0.10 * np.clip(dist / (12.0 * S), 0, 1))[..., None]
    # the dashboard stands between the low light and his chest: shade where they meet
    dsh = cv2.GaussianBlur(cv2.warpAffine(dash_hard, np.float32([[1, 0, 0], [0, 1, -16 * S]]), (Wd, H)), (0, 0), 13 * S)
    lw = lw * (1 - 0.38 * dsh)[..., None]
    band = (1 - np.clip(dist / (6.0 * S), 0, 1))[..., None]
    lw = lw + 0.12 * band * (cv2.GaussianBlur(img, (0, 0), 14 * S).astype(np.float32) - lw)
    hz = lifts[k][None, None, :]
    lw = lw * (1 - hz / 255.0) + hz
    if RIM and flare[k] > 0.02:
        sb = cv2.GaussianBlur(solid, (0, 0), 3 * S)
        nx, ny = -cv2.Sobel(sb, cv2.CV_32F, 1, 0, ksize=3), -cv2.Sobel(sb, cv2.CV_32F, 0, 1, ksize=3)     # outward
        nrm = np.sqrt(nx * nx + ny * ny) + 1e-6
        facing = np.clip((nx * -0.85 + ny * -0.53) / nrm, 0, 1)                    # the window is to his left and above
        rim = RIM * 0.55 * float(flare[k]) * facing * (1 - np.clip(dist / (9.0 * S), 0, 1)) * (solid > 0.5)
        lw = lw + rim[..., None] * (np.array([150.0, 205.0, 222.0]) - lw * 0.4)
    lw = np.clip(lw, 0, 255)
    base = img.astype(np.float32)
    shd = np.zeros((H, Wd), np.float32)
    if SHADOW:
        sft = cv2.warpAffine(solid, np.float32([[1, 0, 20 * S], [0, 1, 7 * S]]), (Wd, H))
        shd = 0.42 * cv2.GaussianBlur(sft, (0, 0), 11 * S) + 0.22 * cv2.GaussianBlur(solid, (0, 0), 6 * S)
        shd = SHADOW * np.clip(shd, 0, 0.6) * cv2.warpAffine(seat_box, up(Ah[k]), (Wd, H)) * (1 - dash) * (1 - solid)
        shd[shd < 0.004] = 0
        base = base * (1 - shd[..., None] * (1 - hz / 255.0 * 0.5))
    out = (base * (1 - aw[..., None]) + lw * aw[..., None]).round().astype(np.uint8)
    untouched = (aw == 0) & (shd == 0)
    out[untouched] = img[untouched]
    d = np.abs(out.astype(np.int16) - img.astype(np.int16)).max(2)
    worst_out = max(worst_out, int(d[untouched].max()))
    worst_fendi = max(worst_fendi, int(d[:, int(700 * S):].max()))
    cv2.imwrite(OUT + "/o_%04d.png" % (k + 1), out)
print("max |out-take| outside Allen's outline and his shadow on the seat:", worst_out)
print("max |out-take| on Fendi's half of the frame (x >= %d):" % int(700 * S), worst_fendi)
