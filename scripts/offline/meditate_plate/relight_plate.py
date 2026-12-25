"""RELIGHT HIM TO THE PLATE (Fendi, 1 Dec 2026: "We SHOULD adjust MY lighting and color to match the scene"). $0.
His own pixels x (the plate's light on his surface / his room's light on it), per pixel, in linear light.
What is different from relight_sunB/relight_sun.py (c11r, the test of this morning):
  1. THE LIGHT IS READ OFF THE PLATE, not chosen:
       sun on the stone = 6.7 x the sky's   (the monks' shadows are at 0.12-0.17 of the lit stone; c11r used 1.97)
       sky colour   B,G,R 1.10, 1.00, 0.95  (the stone in the left monk's shadow / the lit stone beside it)
       sun colour   B,G,R 0.985, 1.00, 1.007 (lit minus shadow)
       stone bounce B,G,R 0.81, 1.00, 1.10  (the lit stone's own colour), strength --bounce 0.20: the value at which
                                             this model gives the plate's own figure, the bald monk's sunlit crown at
                                             6.5 x his shaded face. (0.35-0.45, an open floor, made his body dull
                                             and his face the brightest thing: first try, not kept.)
  1b. THE EDGE LIGHT. Facing the camera with the sun behind him, only the top 15-30 px of his head have normals that
     face the sun, and Beeble's normals do not turn all the way at his outline. So along his outline, where the
     outline's own outward direction faces the sun on screen (up and a little right), the sun term is at least
     --rim x (outward . sun) x exp(-depth inside / --rim-px): the surface there has turned edge-on to the camera.
  2. HE SHADES HIMSELF. The sun is behind him, so his lap, hands and forearms lie in the shadow of his own body. Beeble's
     depth is too flat to give that (notes 30 Nov), so the shape is the shot's own folded card (terrace_set2.py
     --fg-foot-dump): pillow front, sloping lap, upright body at 2.53 m, plus a belly/forearm bulge of --bulge m at the
     row where his legs meet his body, falling to 0 at --bulge-top. A pixel is out of the sun when the ray from it to
     the sun passes through his upright body (his own matte). Worked in the PLACED frame, carried to the take's crop
     with the same mapping the ratio is carried forward with.
  3. EXPOSURE is set on his FACE, not on his mean: the ratio's median on his face in shade (front-facing head pixels the
     sun does not reach) is --face (0.80). His mean then moves by whatever the sun adds.
  4. The ratio is rolled off softly (0.55 -> 0.40 below, 1.6 -> 2.6 above), not cut flat at 0.5 and 2.0.
  5. The take is rolled against the level frame; the normals are turned by that roll before the sun is applied.
No lip, eye or outline pixel is redrawn: one smooth number per pixel and channel multiplies his footage.
usage: relight_plate.py <model.npz> <passes dir> <take dir> <placed static_fg dir> <take_to_placed_H.npy> <fold_dump.npy>
                        <first> <last> <out dir> [--sun x,y,z] [--ratio 6.7] [--bounce 0.20] [--face 0.85] [--bulge 0.20] [--bulge-top 1230] [--rim 1.0] [--rim-px 5] [--rim-dir x,y] [--sun-colour b,g,r]
  --rim-dir (Director, 1 Dec evening: "a thin warm light from behind on your head, shoulders and right edge"): the screen
  direction the edge light faces, default the sun's own (0.166, 0.766: top edges only); 0.5,0.77 brings in his frame-right edge.
  --sun-colour: the colour of everything the sun lights on him; default the plate's measured 0.985,1.00,1.007 (near white).
  --sky-colour b,g,r (final fix pass, 2 Dec: "cool it slightly toward sky fill"): the colour of the sky's light on him; default the
  plate's measured 1.10,1.00,0.95.   --low-scale s: the soft floor of the ratio (0.55 -> 0.40) times s, so a lower --face darkens his
  shaded front evenly instead of flattening it against the floor (use s = face / 0.85); the roll-off above 1.6 stays where it is,
  so the sunlit edge keeps its level while his front comes down.
  -> <out>/r_%04d.png (ratio in the take's crop, 16-bit B,G,R, 16384 = 1.0), v_%04d.png (sun reaches: 255), stats.csv"""
# Ported from originals/meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/integrate/relight_plate.py
# Usage: python relight_plate.py --shot examples/relight_plate.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
shot, _args = settings.load("meditate_plate", "relight_plate")
MS, S = shot.method, shot.free
import sys, os, numpy as np, cv2
LT, GE = S["light"], S["geometry"]
(X0, Y0, W, H), F4, CX4, CY4, ZT = GE["crop"], GE["focal_4k_px"], GE["cx_4k"], GE["cy_4k"], GE["body_depth_m"]; RJ = GE["lap_row"]
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
M = np.load(str(shot.path("model_npz"))); pd, td, fgd = str(shot.path("passes_dir")), str(shot.path("take_dir")), str(shot.path("placed_dir")); Hm = np.load(str(shot.path("take_to_placed_H"))); Hm = Hm / Hm[2, 2]; dump = np.load(str(shot.path("fold_dump"))); F0, F1, out = int(S["first"]), int(S["last"]), str(shot.out("out_dir")); os.makedirs(out, exist_ok=True)
l = np.array(LT["sun"], np.float32); l /= np.linalg.norm(l)
RATIO, BOUNCE, FACE, BULGE, BTOP = float(LT["ratio"]), float(LT["bounce"]), float(LT["face"]), float(MS["bulge_m"]), float(GE["bulge_top_row"])
RIM, RIMPX = float(LT["rim"]), float(MS["rim_px"])
RD = np.array(LT.get("rim_dir") or [float("%f" % l[0]), float("%f" % l[1])], np.float32); RD = RD / np.linalg.norm(RD) * (1.0 if LT.get("rim_dir") else float(np.hypot(l[0], l[1])))
LOW = float(LT["low_scale"])
cSKY, cSUN, cBNC = (np.array(LT[k], np.float32) for k in ("sky_colour", "sun_colour", "bounce_colour"))
th = float(M["th"]); rho = float(np.arctan2(Hm[1, 0], Hm[0, 0])); cr, sr = np.cos(rho), np.sin(rho); print("the take is rolled %.2f deg against the level frame" % np.degrees(rho), flush=True)
# his distance from the camera in the placed frame (4K), from the set's folded card; forwardness in front of his upright body
cols, rows, Dd = dump; c1, r1 = cols[0], rows[:, 0]; Dfull = np.stack([np.interp(np.arange(1921.0), r1, Dd[:, j]) for j in range(Dd.shape[1])], 1)
D4 = cv2.resize(cv2.resize(Dfull.astype(np.float32), (1081, 1921), interpolation=cv2.INTER_LINEAR)[:1920, :1080], (2160, 3840), interpolation=cv2.INTER_LINEAR)
vv, uu = np.mgrid[0:3840, 0:2160].astype(np.float32); r1080 = vv / 2.0
bul = BULGE * np.clip((r1080 - BTOP) / (RJ - BTOP), 0, 1) ** 2 * (3 - 2 * np.clip((r1080 - BTOP) / (RJ - BTOP), 0, 1)); bul[r1080 > RJ] = 0
delta = np.maximum(np.maximum(ZT - D4, 0), bul)                                  # metres in front of the upright body
t = delta / (-l[2]); xs = (uu - CX4) * (ZT - delta) / F4 + l[0] * t; ys = (CY4 - vv) * (ZT - delta) / F4 + l[1] * t
mu = (CX4 + xs * F4 / ZT).astype(np.float32); mv = (CY4 - ys * F4 / ZT).astype(np.float32)   # where that ray meets his upright body, placed 4K pixels
st = open(os.path.join(out, "stats.csv"), "w"); st.write("frame,face_ratio,p01,p10,p50,p90,p99,sun_reaches_pct,rolled_high_pct,rolled_low_pct\n")
def knee(r):
    r = np.where(r > 1.6, 1.6 + 1.0 * np.tanh((r - 1.6) / 1.0), r); return np.where(r < 0.55 * LOW, 0.55 * LOW + 0.15 * LOW * np.tanh((r - 0.55 * LOW) / (0.15 * LOW)), r)
for i in range(F0, F1 + 1):
    rd = lambda name: cv2.imread(os.path.join(pd, name, "%s_%06d.png" % (name, i)))
    n = rd("Normal").astype(np.float32)[..., ::-1] / 255 * 2 - 1; n = cv2.GaussianBlur(n, (0, 0), 1.5); n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-4)
    c, s = np.cos(th), np.sin(th); n = np.stack([n[..., 0], n[..., 1] * c - n[..., 2] * s, n[..., 1] * s + n[..., 2] * c], -1)          # the take's axes: x right, y up, z to the camera
    Er = np.clip(np.concatenate([np.ones_like(n[..., :1]), n], -1) @ M["room"].T, 0.02, None)                                              # his room's light, B,G,R
    nl = np.stack([cr * n[..., 0] + sr * n[..., 1], -sr * n[..., 0] + cr * n[..., 1], n[..., 2]], -1)                                      # the level frame's axes
    # the sun reaches a pixel unless the ray to the sun passes through his upright body (placed frame), carried to the take
    ap = cv2.imread(os.path.join(fgd, "f_%04d.png" % i), cv2.IMREAD_UNCHANGED)[..., 3].astype(np.float32) / 65535
    body = ap * (r1080 < RJ + 6); hit = cv2.remap(body, mu, mv, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0) * (delta > 0.012)
    Vp = 1 - cv2.GaussianBlur(np.clip(hit * 1.5, 0, 1), (0, 0), MS["self_shadow_blur_px"])
    Vt = cv2.warpPerspective(Vp, Hm, (2160, 3840), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_CONSTANT, borderValue=1)[Y0:Y0 + H, X0:X0 + W]
    up = nl[..., 1]; SUN_H = RATIO * np.pi; SUN = SUN_H / l[1]; E_stone = np.pi + SUN_H
    a = rd("Alpha")[..., 0]; af = cv2.GaussianBlur(a.astype(np.float32) / 255, (0, 0), 3.0); gx_ = cv2.Sobel(af, cv2.CV_32F, 1, 0, ksize=3); gy_ = cv2.Sobel(af, cv2.CV_32F, 0, 1, ksize=3); gm_ = np.maximum(np.hypot(gx_, gy_), 1e-5)
    ex, eyu = -gx_ / gm_, gy_ / gm_; exl, eyl = cr * ex + sr * eyu, -sr * ex + cr * eyu                                                  # outward direction of his outline (x right, y up), level frame
    din = cv2.distanceTransform((a > 127).astype(np.uint8), cv2.DIST_L2, 5); rim = RIM * np.clip(exl * RD[0] + eyl * RD[1], 0, None) * np.exp(-np.maximum(din - 1, 0) / RIMPX) * (din < 6 * RIMPX) * (gm_ > 1e-3)
    sky = (np.pi * (1 + up) / 2)[..., None]; bnc = (BOUNCE * E_stone * (1 - up) / 2)[..., None]; sun = (SUN * np.maximum(np.clip(nl @ l, 0, None), rim) * Vt)[..., None]
    Ew = sky + bnc + sun; Ec = sky * cSKY + bnc * cBNC + sun * cSUN
    m = cv2.erode((a > 250).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    T = lin(cv2.imread(os.path.join(td, "f_%04d.png" % i))[Y0:Y0 + H, X0:X0 + W].astype(np.float32) / 255)
    r = Ew / Er; kA = T[m].mean(0) / np.maximum((T[m] * r[m]).mean(0), 1e-6); r = r * kA                # white light first: his mean colour held per channel (the room model carries his room's colour)
    r = r * (Ec / Ew)                                                                                   # then the plate's three colours
    ys_, xs_ = np.nonzero(m); top = ys_.min(); face = m & (np.arange(H)[:, None] < top + 290) & (np.arange(H)[:, None] > top + 60) & (n[..., 2] > 0.6) & (sun[..., 0] < 0.02 * SUN)
    lum = lambda x: x @ np.array([0.0722, 0.7152, 0.2126], np.float32)
    g = FACE / float(np.median(lum(r[face]))); r = knee(r * g)
    cv2.imwrite(os.path.join(out, "r_%04d.png" % i), np.clip(r * 16384, 0, 65535).round().astype(np.uint16)); cv2.imwrite(os.path.join(out, "v_%04d.png" % i), (np.clip(Vt, 0, 1) * 255).round().astype(np.uint8))
    L = lum(r[m]); q = np.percentile(L, [1, 10, 50, 90, 99]); reach = 100 * float(((sun[..., 0] > 0.02 * SUN)[m]).mean())
    st.write("%d,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.1f,%.2f,%.2f\n" % (i, float(np.median(lum(r[face]))), *q, reach, 100 * (L > 1.6).mean(), 100 * (L < 0.55 * LOW).mean()))
    if i in (F0, (F0 + F1) // 2, F1): print("frame %d: face in shade %d px, ratio there %.2f; the sun reaches %.0f %% of his solid pixels; ratio 1 %% %.2f, 10 %% %.2f, median %.2f, 90 %% %.2f, 99 %% %.2f; rolled off high on %.1f %%, low on %.1f %%; mean brightness of him x %.2f" % (i, int(face.sum()), float(np.median(lum(r[face]))), reach, *q, 100 * (L > 1.6).mean(), 100 * (L < 0.55 * LOW).mean(), float(lum((T[m] * r[m]).mean(0)) / lum(T[m].mean(0)))), flush=True)
print("RELIGHT DONE", F0, F1)
