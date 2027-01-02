"""Rap shots (5 Dec 2026): Grokbot's performance-match grade (review ADDENDUM v2 recipe D + v3b), as approved on Y2 ("It's perfect"),
run on another shot's UNGRAINED comp. $0, local, no redraw: gains, Lab chroma, one grain pass last. The grade code is Grokbot's own
(renders_perfmatch_2026-12-04/_v2_cont: pgrade2.py; the v3b step and the face matte are copied from render_ending_v3b.py unchanged).
Differences from the Y2 run, all stated: frames are decoded by ffmpeg (docs/recipes/RECUT.md), not OpenCV; the face gain is Y2's 0.95 (the face
luma before the grade is printed for the record); the sky matte has no row cut (see sky_open); with a lens zoom it follows the frames.
usage: perfmatch_rap.py <shot dir> <tag> <n> <static sky 1|0> [face gain]      writes <shot dir>/graded_<tag>/f_####.png (720x1280)"""
import sys, os, subprocess, json, cv2, numpy as np
G = '/Users/workhard/avt_work/meditate_2026-11-26/renders_perfmatch_2026-12-04/_v2_cont'; sys.path.insert(0, G)
from pgrade2 import V2, sky_raw, stable_sky, stable_alpha, grade_pre, temporal_plate, H, W, toLin, sm
D, T, n, static = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4] == '1'
AMP = 0.18; FG_GAIN_RGB = (1.18, 1.19, 1.03); BELOW_GAIN_RGB = (0.95, 0.96, 0.94); BP = 8.0
def face_matte(img, A, hp_full=None):
    # 7 Dec 2026 (Meditate A1, a super close-up): the head band was 22 % of his VISIBLE outline, so when his body runs off the
    # bottom of a close-up the band held only his scalp and the face gain turned it a flat pale yellow. hp_full = his whole
    # figure's height in this frame (from his card track); None = the visible outline, as before (unchanged on full-figure shots).
    a = A[..., 0] > 0.5; ys = np.where(a.any(1))[0]; y0, y1 = ys.min(), ys.max(); hp = int(hp_full) if hp_full else y1 - y0
    head = np.zeros((H, W), bool); head[y0:y0 + int(0.22 * hp)] = True
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV); h = hsv[..., 0].astype(np.float32); s = hsv[..., 1].astype(np.float32); v = hsv[..., 2].astype(np.float32)
    skin = (((h <= 24) | (h >= 168)) & (s > 36) & (s < 215) & (v > 28)).astype(np.uint8)
    m = skin & head & (cv2.erode(a.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0); m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    return cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.0)[..., None]
def v3(pre, fm, sky):
    out = pre.copy(); out = out * (1 + (np.array(FG_GAIN_RGB[::-1], np.float32) - 1) * fm)
    x = np.clip((out - BP) * 255.0 / (255.0 - BP), 0, None) * np.array(BELOW_GAIN_RGB[::-1], np.float32); m = (1 - sky) * (1 - fm)
    return out * (1 - m) + x * m
def grain(img_f, seed):
    out = img_f.astype(np.float32); rng = np.random.default_rng(seed); gg = cv2.GaussianBlur(rng.normal(0, 1, (H, W)).astype(np.float32), (0, 0), 0.6); gg /= (gg.std() + 1e-8)
    Y = cv2.cvtColor(np.clip(out, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    return np.clip(np.round(out + (gg * AMP * (0.6 + 0.8 * Y * (1 - Y) * 2))[..., None]), 0, 255).astype(np.uint8)
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{D}/comp_{T}.mp4', '-vf', f'scale={W}:{H}:flags=area+accurate_rnd+full_chroma_int', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], stdout=subprocess.PIPE, check=True).stdout
U = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3); assert len(U) == n, 'the comp has %d frames, not %d' % (len(U), n); U = [u.copy() for u in U]
alpha = []
for i in range(1, n + 1):
    a = cv2.resize(cv2.imread(f'{D}/fg4k_{T}/f_{i:04d}.png', cv2.IMREAD_UNCHANGED)[:, :, 3], (W, H), interpolation=cv2.INTER_AREA); alpha.append((a / 257.0).round().astype(np.uint8) if a.dtype == np.uint16 else a)
# 5 Dec, B1: pgrade2.sky_raw ends the sky matte on a fixed row band (0.26-0.34 of the height) and stable_sky cuts it at 0.5, so in a wide
# framing with open sky down to the mountains the sky gain stopped on a hard line across the sky (row 382 of 1280). Here the matte is the
# same hue and saturation key with no row term, and it fades out over rows 0.20-0.36 of the height: no line anywhere.
def sky_open(img):
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV); h = hsv[..., 0].astype(np.float32) * 2; s_ = hsv[..., 1].astype(np.float32)
    return (sm(h, 180, 195) * (1 - sm(h, 235, 250)) * sm(s_, 8, 16)).astype(np.float16)
RAMP = (1 - sm(np.arange(H, dtype=np.float32), 0.20 * H, 0.36 * H))[:, None, None]
SKY = [k * RAMP for k in stable_sky([sky_open(f) for f in U], static=static)]; A = stable_alpha([None] * n, real=alpha); PLATE = temporal_plate(U); HPF = [None] * n
try:
    _tr = json.load(open(f'{D}/fg4k_{T}/track.json'))['per_frame']; _ch = [max(p[1] for p in r) - min(p[1] for p in r) for r in _tr[:n]]
    _full = [i for i in range(n) if (A[i][..., 0] > 0.5).any(1).nonzero()[0].max() < H - 3]
    if _full and len(_ch) == n:
        _k = _full[-1]; _ys = (A[_k][..., 0] > 0.5).any(1).nonzero()[0]; _ratio = (_ys.max() - _ys.min()) / _ch[_k]
        HPF = [_ratio * c for c in _ch]; print('head band from his whole height: frame %d full figure, %.1f px -> frame 1 %.1f px' % (_k + 1, HPF[_k], HPF[0]), flush=True)
except Exception as e: print('head band: visible outline (', e, ')', flush=True)
FM = [face_matte(U[i], A[i], HPF[i]) for i in range(n)]
if os.environ.get('PERFMATCH_NO_FACE_LIFT') == '1':   # 7 Dec 2026, A1 close-up: Y2's warm face lift (FG_GAIN_RGB) painted his head beige at close range; 1 = his face stays as relit
    FM = [np.zeros_like(f) for f in FM]; print('face lift off (PERFMATCH_NO_FACE_LIFT=1)', flush=True)
if len(sys.argv) > 5: FACE = float(sys.argv[5]); lum = None
else:
    lum = float(np.median([(toLin(U[i]) @ np.array([0.0722, 0.7152, 0.2126], np.float32))[FM[i][..., 0] > 0.5].mean() for i in range(0, n, max(1, n // 12))])); FACE = 0.95   # the value approved on Y2, whose face measures the same before the grade (0.062 linear; B1 0.063). 0.09 / luma gave 1.30 here and made his scalp a tan patch (5 Dec)
print('face luma (linear, ungrained comp) %s -> face gain %.3f' % ('%.4f' % lum if lum else 'given', FACE), flush=True)
out = f'{D}/graded_{T}'; os.makedirs(out, exist_ok=True); rep = []
for i in range(n):
    pre = grade_pre(U[i], A[i], SKY[i], face_gain=FACE, plate=PLATE[i]); g = grain(v3(pre, FM[i], SKY[i]), 1000 + i); cv2.imwrite(f'{out}/f_{i+1:04d}.png', g, [cv2.IMWRITE_PNG_COMPRESSION, 3])
    if i % max(1, n // 6) == 0:
        f = FM[i][..., 0] > 0.5; s = SKY[i][..., 0] > 0.95; gg = cv2.cvtColor(g, cv2.COLOR_BGR2GRAY)
        rep.append(dict(frame=i + 1, face_rgb=g[f][:, ::-1].mean(0).round(1).tolist(), sky_rgb=(g[s][:, ::-1].mean(0).round(1).tolist() if s.sum() else None), darkest5=round(float(np.sort(gg.ravel())[:int(0.05 * gg.size)].mean()), 1)))
json.dump(dict(face_gain=FACE, face_luma=lum, static_sky=static, frames=n, targets_from_Y2=dict(face_rgb=[77, 56, 36], darkest5=4), samples=rep), open(f'{D}/graded_{T}_report.json', 'w'), indent=1)
for r in rep: print(r)
print('graded frames:', n, '->', out)
