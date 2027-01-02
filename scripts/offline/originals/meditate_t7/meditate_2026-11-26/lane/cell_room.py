"""The cell plate carried to HIS light with his own take as the meter, and his REAL shadow. $0.
usage: cell_room.py <plate 1080x1920 png> <out room dir> <out shadow dir>
1. The take's empty first second (same camera, same room shape) gives the light on his real wall and door, point by
   point. The plate's own slow light on its plaster is divided out and his put in (plaster and door only, eased to
   nothing at the floor). 2. The cushion is moved under his seat (where his real cushion lies in the take).
3. Per frame: his real wall with him / his real wall empty, on the paint outside his outline = his true shadow."""
import sys, os, subprocess, numpy as np, cv2
W = "/Volumes/T7/_avt_work/meditate_2026-11-26"; plate_p, room_d, shad_d = sys.argv[1:4]; os.makedirs(room_d, exist_ok=True); os.makedirs(shad_d, exist_ok=True)
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
def lum(im): b = lin(im.astype(np.float32) / 255); return 0.0722 * b[..., 0] + 0.7152 * b[..., 1] + 0.2126 * b[..., 2]
def fr(p, i, w, h):
    raw = subprocess.run(["/opt/homebrew/bin/ffmpeg", "-loglevel", "error", "-i", p, "-vf", f"select='eq(n\\,{i})',scale={w}:{h}:flags=area", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3)
TAKE, ALPHA = W + "/shot1c/take4k_6547_f35-43.mp4", W + "/shot1c/alpha4k_e_holes.mp4"
placed = cv2.imread(W + "/shot1c/placed_h/static_fg/f_0001.png", cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535
a0 = cv2.cvtColor(fr(ALPHA, 0, 1080, 1920), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
M = np.eye(2, 3, dtype=np.float32); cc, M = cv2.findTransformECC(placed[..., 3], a0, M, cv2.MOTION_EUCLIDEAN, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 400, 1e-7), None, 5)
to_lvl = lambda im: cv2.warpAffine(im, M, (1080, 1920), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
print(f"take -> placed frame: ECC {cc:.4f}, turn {np.degrees(np.arctan2(M[1, 0], M[0, 0])):.2f} deg, shift {M[0, 2]:.0f}, {M[1, 2]:.0f} px")
empty = to_lvl(cv2.resize(cv2.imread(W + "/lights/take6547_empty_t1.png"), (1080, 1920), interpolation=cv2.INTER_AREA)); he = cv2.cvtColor(empty, cv2.COLOR_BGR2HSV); Le = lum(empty)
paint = ((he[..., 1] < 45) & (he[..., 2] > 150)).astype(np.float32); paint = cv2.erode(paint, np.ones((15, 15), np.uint8))
# his real cushion (white, on the floor): lowest big white thing under the skirting
ys, xs = np.nonzero(paint > 0); n, lab, st, cen = cv2.connectedComponentsWithStats((paint > 0).astype(np.uint8)); cand = [k for k in range(1, n) if st[k, 1] > 1100 and st[k, 4] > 8000 and 250 < cen[k, 0] < 800]
kc = max(cand, key=lambda k: st[k, 4]); cx0, cy0, cw, ch = st[kc, :4]; print("his real cushion in the placed frame: x", cx0, "-", cx0 + cw, " y", cy0, "-", cy0 + ch)
wall = paint.copy(); wall[lab == kc] = 0; wall[1500:] = 0
def smooth(L, m, s): return cv2.GaussianBlur(L * m, (0, 0), s) / np.maximum(cv2.GaussianBlur(m, (0, 0), s), 1e-4)
Fh = smooth(Le, wall, 45); cover = cv2.GaussianBlur(wall, (0, 0), 45); Fh = np.where(cover > 0.05, Fh, smooth(Le, wall, 160)); Fh = cv2.GaussianBlur(Fh, (0, 0), 25); wl = float((Le * wall).sum() / wall.sum())
plate = cv2.imread(plate_p); hp = cv2.cvtColor(plate, cv2.COLOR_BGR2HSV); Lp = lum(plate)
clean = plate.copy()      # the cushion stays where the photograph has it; the plate is framed so that it lies under his seat (plates/cell/cell_real_1080_framed.png: scale 1.14, top cropped)
# ---- his wall's light onto the plate's plaster and door
hp = cv2.cvtColor(clean, cv2.COLOR_BGR2HSV); Lp = lum(clean); plast = ((hp[..., 1] < 60) & (hp[..., 2] > 110)).astype(np.float32); plast[1620:] = 0; plast = cv2.erode(plast, np.ones((9, 9), np.uint8))
Fp = smooth(Lp, plast, 45); cov = cv2.GaussianBlur(plast, (0, 0), 45); Fp = np.where(cov > 0.05, Fp, smooth(Lp, plast, 160)); Fp = cv2.GaussianBlur(Fp, (0, 0), 25); pl = float((Lp * plast).sum() / plast.sum())
G = np.clip((Fh / wl) / (Fp / pl), 0.6, 1.7) * (wl / pl); floorline = np.clip((np.arange(1920)[:, None] - 1500) / 110.0, 0, 1).repeat(1080, 1); G = G * (1 - floorline) + 1.0 * floorline
room = np.clip(srgb(lin(clean.astype(np.float32) / 255) * G[..., None]), 0, 1); r8 = (room * 255).round().astype(np.uint8)
Lr = lum(r8); print(f"wall level: his real wall {wl:.3f}, plate before {pl:.3f}, after {float((Lr * plast).sum() / plast.sum()):.3f}; upper/lower wall after: {Lr[400:800][plast[400:800] > 0].mean() / Lr[1100:1400][plast[1100:1400] > 0].mean():.2f}, his real wall {Le[400:800][wall[400:800] > 0].mean() / Le[1100:1400][wall[1100:1400] > 0].mean():.2f}")
cv2.imwrite(os.path.join(os.path.dirname(room_d.rstrip("/")), "cell_room_relit.png"), r8); r16 = (room * 65535).round().astype(np.uint16)
for i in range(1, 193): cv2.imwrite(os.path.join(room_d, f"f_{i:04d}.png"), r16, [cv2.IMWRITE_PNG_COMPRESSION, 1])
# ---- his real shadow, frame by frame
base = np.full((1920, 1080, 3), 0.8, np.float32); cv2.imwrite(os.path.join(shad_d, "s_0000.png"), (base * 65535).astype(np.uint16)); Leb = cv2.GaussianBlur(Le, (0, 0), 3); far = (wall > 0) & (np.arange(1920)[:, None] < 500); lo = []
for i in range(192):
    t = to_lvl(fr(TAKE, i, 1080, 1920)); a = to_lvl(cv2.cvtColor(fr(ALPHA, i, 1080, 1920), cv2.COLOR_BGR2GRAY)).astype(np.float32) / 255; Lt = cv2.GaussianBlur(lum(t), (0, 0), 3)
    r = Lt / np.maximum(Leb, 1e-3); r = r / np.median(r[far]); ok = ((wall > 0) & (cv2.dilate((a > 0.02).astype(np.uint8), np.ones((25, 25), np.uint8)) == 0)).astype(np.float32)
    s = smooth(np.clip(r, 0.35, 1.0), ok, 7); cv_ = cv2.GaussianBlur(ok, (0, 0), 7); far_fill = smooth(np.clip(r, 0.35, 1.0), ok, 40); s = np.where(cv_ > 0.1, s, np.where(cv2.GaussianBlur(ok, (0, 0), 40) > 0.02, far_fill, 1.0)); s = np.clip(s, 0.35, 1.0); s[s > 0.975] = 1.0
    near = cv2.GaussianBlur(cv2.dilate((a > 0.02).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (361, 361))).astype(np.float32), (0, 0), 40); s = cv2.GaussianBlur(s, (0, 0), 9); s = 1 - (1 - s) * near      # only the wall around him: further out the ratio is noise at the door's mouldings
    s = s * (1 - floorline) + 1.0 * floorline; lo.append(float(s.min())); cv2.imwrite(os.path.join(shad_d, f"s_{i + 1:04d}.png"), (np.clip(base * s[..., None], 0, 1) * 65535).round().astype(np.uint16), [cv2.IMWRITE_PNG_COMPRESSION, 1])
print(f"his real shadow: darkest value per frame from {min(lo):.2f} to {max(lo):.2f} (1 = no shadow); share of the wall shaded more than 5 % on the last frame: {float(((s < 0.95) & (wall > 0)).sum() / wall.sum()) * 100:.1f} %")
