"""The racks' PICTURE from the fight video itself, $0 (7 Dec 2026). Fendi on E6r1: the rack "looks 3D as opposed to photo
realistic". MEASURED on frame 126: the card (Gemini's bare-racks edit, keyed off green) is etched and over-sharp, darkest
2 % at 0.004 linear and 98 % at 0.190, saturation 0.31; the video's own racks (same racks, registered within 1.9 px at
4K) read 0.014 / 0.114, saturation 0.26: the haze and soft light the fighters stand in. So the card keeps its OUTLINE
(alpha of racks_seq c_####, which already has the fighters who pass in front cut out) and takes its colour from the video
frame of the same number, with the plate's tone gain (regP.json), on the card's own grid. The green fringe of the key goes
with the card's colour.
usage: rack_from_video.py <video> <src_tag_dir> <out_seq_dir> --first 70 --last 361 --mult <rack_shadow_mult.png> [--shift dx,dy (card px)] [--strip-below 10]"""
# Ported from originals/meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/terrace/rack_from_video.py
# Usage: python rack_from_video.py --shot examples/rack_from_video.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
shot, _args = settings.load("meditate_plate", "rack_from_video")
MS, S = shot.method, shot.free
import cv2, numpy as np, sys, os, json
VID, SRC, OUT = str(shot.path('video')), str(shot.path('src_dir')), str(shot.out('out_dir')); opt = {'--first': S['first'], '--last': S['last'], '--shift': S.get('shift', '0,0'), '--empty': S['empty_frames']}
if S.get('shadow_mult'): opt['--mult'] = str(shot.path('shadow_mult'))
J = json.load(open(SRC + '/regP.json')); M = np.float32(J['M']); g = np.float32(J['gain_bgr_linear']); PW, PH = 2160, 3870
k0, k1 = int(opt.get('--first', 1)), int(opt.get('--last', 1)); os.makedirs(OUT, exist_ok=True)
c0 = cv2.imread(SRC + '/racks_seq/c_%04d.png' % k0, cv2.IMREAD_UNCHANGED); SH, SW = c0.shape[:2]
dx, dy = [float(v) for v in opt.get('--shift', '0,0').split(',')]
iM = cv2.invertAffineTransform(M); S2V = (np.vstack([iM, [0, 0, 1]]) @ np.array([[PW / SW, 0, dx * PW / SW], [0, PH / SH, dy * PH / SH], [0, 0, 1]]))[:2].astype(np.float32)   # card grid -> video grid
tone = lambda x: 255 * np.clip((x.astype(np.float32) / 255) ** 2.2 * g, 0, 1) ** (1 / 2.2)
# THE FEET: the front of each foot beam is not in the card; it is a wooden block in the floor picture (the locked plate),
# etched like the card, sitting in a flat white fill where the old racks were painted out. The video's own foot stands in
# the same place. Outline = the video's dark foot (empty terrace, median of --empty frames) united with the plate's block,
# below each rack's base, kept only where it touches the rack; its colour comes from the video like the rest.
cap = cv2.VideoCapture(VID); e0, e1 = [int(v) for v in opt.get('--empty', '1-10').split('-')]; fr = []
for i in range(e1):
    ok, f = cap.read(); fr.append(f)
E = np.median(np.stack(fr[e0 - 1:e1]), 0).astype(np.uint8); cap.release()
gV = cv2.cvtColor(cv2.warpAffine(tone(E), S2V, (SW, SH), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
LP = cv2.imread(str(shot.path('locked_plate_frame')))
gP = cv2.cvtColor(cv2.resize(LP, (SW, SH), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.float32)
a0 = c0[..., 3].astype(np.float32) / 255; ymx = int(np.where(a0.max(1) > 0.5)[0].max()); band = np.zeros((SH, SW), bool); band[ymx - 40:ymx + 75] = True
colsB = np.where(a0[ymx - 50:ymx + 1].max(0) > 0.5)[0]; runs = [r_ for r_ in np.split(colsB, np.where(np.diff(colsB) > 8)[0] + 1) if len(r_) >= 20]
for r_ in runs: print('rack base columns %d-%d' % (r_[0], r_[-1]))
width = np.zeros(SW, bool)                                                                          # the feet: around each post only (the stone railing beside the left rack is dark too)
ytop = int(np.where(a0.max(1) > 0.5)[0].min()); colfill = (a0[ytop:ymx - 60] > 0.5).mean(0)            # the posts: columns solid over the rack's height
for r_ in runs:
    posts = np.where(colfill[r_[0]:r_[-1] + 1] > 0.8)[0] + r_[0]
    for pr in np.split(posts, np.where(np.diff(posts) > 4)[0] + 1):
        if len(pr) < 25: continue
        c0_, c1_ = max(pr[0] - MS['foot_reach_px'], 0), pr[-1] + MS['foot_reach_px'] + 1
        dk = ((gV[ymx - 40:ymx + 75, c0_:c1_] < MS['dark_video']) | (gP[ymx - 40:ymx + 75, c0_:c1_] < MS['dark_plate'])).mean()
        if dk > 0.6: print('post columns %d-%d: foot window %.0f %% dark, it stands against the railing, skipped' % (pr[0], pr[-1], 100 * dk)); continue
        width[c0_:c1_] = True; print('post columns %d-%d: foot window %.0f %% dark' % (pr[0], pr[-1], 100 * dk))
band &= width[None, :]
dark = ((gV < MS['dark_video']) | (gP < MS['dark_plate'])) & band
lab_n, lab = cv2.connectedComponents(cv2.morphologyEx(dark.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)))
touch = cv2.dilate((a0 > 0.5).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0; keep = np.zeros((SH, SW), bool)
for i in range(1, lab_n):
    comp = lab == i
    if (comp & touch).sum() > 10 and comp.sum() > 150: keep |= comp
keep = cv2.morphologyEx(keep.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
FOOT = cv2.GaussianBlur(cv2.dilate(keep, np.ones((3, 3), np.uint8)).astype(np.float32), (0, 0), 1.2) * band
FOOT = np.where(np.arange(SH)[:, None] > ymx - 40, FOOT, 0); print('feet: %d px on the card grid, rows %d-%d' % ((FOOT > 0.5).sum(), *np.where(FOOT.max(1) > 0.5)[0][[0, -1]]), flush=True)
# THE STRIP UNDER EACH BOTTOM RAIL: the plate there is the flat white fill of the painted-out racks; the video's floor under
# its own rail carries the real contact shading. Over each rack's width, from 40 card rows above the base to --strip-below
# rows under it, feathered at the bottom edge so the video floor fades into the plate's floor.
sb = MS['strip_below_px']; strip = np.zeros((SH, SW), np.float32)       # 7 Dec: default OFF (floor on the card left a seam); rack_shadow.py --video does it on the plate
for r_ in (runs if sb > 0 else []):
    strip[ymx - 40:ymx + sb, r_[0]:r_[-1] + 1] = 1
yy = np.arange(SH, dtype=np.float32)[:, None]; strip *= np.clip((ymx + sb - yy) / 8.0, 0, 1); strip = cv2.GaussianBlur(strip, (0, 0), 1.5)
FOOT = np.maximum(FOOT, strip)
# the strip is FLOOR drawn on the card, in front of the plate: it takes the same cast + contact shadow as the plate's floor
# (rack_shadow.py's multiplier, plate grid), on the floor only, never on the wood (the rack's own outline)
SHW = np.ones((SH, SW), np.float32)
if opt.get('--mult'):
    mlt = cv2.resize(cv2.imread(opt['--mult'], cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535, (SW, SH), interpolation=cv2.INTER_AREA)
    wf = strip * (1 - np.clip(a0 * 1.2, 0, 1)) * (1 - np.clip(cv2.GaussianBlur((FOOT > 0.5).astype(np.float32) * (1 - strip), (0, 0), 1), 0, 1)); SHW = 1 - (1 - mlt) * wf
lin_ = lambda x: np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4); srgb_ = lambda x: np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 0), 1 / 2.4) - 0.055)
cv2.imwrite(OUT + '/_feet_alpha.png', np.clip(np.round(FOOT * 255), 0, 255).astype(np.uint8))
cap = cv2.VideoCapture(VID); k = 0
while k < k1:
    ok, f = cap.read(); k += 1
    if not ok: raise SystemExit('video ended at %d' % k)
    if k < k0: continue
    C = cv2.imread(SRC + '/racks_seq/c_%04d.png' % k, cv2.IMREAD_UNCHANGED)
    V = cv2.warpAffine(tone(f), S2V, (SW, SH), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    V = 255 * srgb_(lin_(V / 255) * SHW[..., None]); C[..., :3] = np.clip(np.round(V), 0, 255).astype(np.uint8); C[..., 3] = np.maximum(C[..., 3], np.clip(np.round(FOOT * 255), 0, 255).astype(np.uint8)); cv2.imwrite(OUT + '/c_%04d.png' % k, C)
print('racks from the video: %d-%d -> %s' % (k0, k1, OUT), flush=True)
