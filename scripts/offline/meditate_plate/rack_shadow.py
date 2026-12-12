"""The racks' cast shadow on the terrace floor, $0 (7 Dec 2026).
Fendi on E6r1: "it almost looks like the rack is floating and it looks 3D as opposed to photo realistic".
MEASURED (frame 126 of t4r1): the fighters cast hard shadows, 0.21-0.25 of the lit stone (linear), toward the camera and
~10 deg to frame left; the white fighter's head shadow gives a sun 40 deg up, behind the scene, 10 deg to frame right
(the monks' shadows gave 15 deg right, 50 deg up, +-10). The racks are a keyed card on a plate that has no racks, so they
cast nothing: that is the floating.
METHOD: inverse trace. For each floor pixel of the plate (level camera 6547: F 1564.45, prow 926, H 1.0, plate 2160 wide
on the 1080 still grid) walk toward the sun to the racks' plane (upright, s = 6.03 m) and read the bare racks card's alpha
there, softened in proportion to the distance walked (penumbra). Floor multiplier = 1 - a * (1 - density), in linear light.
Everything on the floor takes it; a pixel already as dark as shadowed stone is not darkened again (--lit 0.72 = lit stone).
usage: rack_shadow.py <out_layers_dir> --first 100 --last 152 [--az 10 --el 40 --density 0.25 --soft 1.5 --s 6.03]
       writes <out>/plate/p_####.jpg (same numbering as the source plate) and <out>/rack_shadow_mult.png; links far/ etc."""
# Ported from originals/meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/terrace/rack_shadow.py
# Usage: python rack_shadow.py --shot examples/rack_shadow.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
shot, _args = settings.load("meditate_plate", "rack_shadow")
MS, S = shot.method, shot.free
import cv2, numpy as np, sys, os, json, math
OUT = str(shot.out('out_dir')); opt = {'--%s' % k.replace('_', '-'): v for k, v in (('az', S['sun_az_deg']), ('el', S['sun_el_deg']), ('s', S['rack_distance_m']), ('first', S['first']), ('last', S['last']))}; g = lambda k, d=None: float(opt[k])
SRC = str(shot.path('src_dir')) + '/'; F, CX, CY, H = (S['camera'][k] for k in ('f', 'cx', 'cy', 'h'))
az, el, dens, soft, s_c = math.radians(g('--az')), math.radians(g('--el')), MS['density'], math.radians(MS['soft_deg']), g('--s')
C = cv2.imread(str(shot.path('bare_racks_card')), cv2.IMREAD_UNCHANGED); ca = C[..., 3].astype(np.float32) / 255; CH, CW = ca.shape; kc = 1080.0 / CW
PW, PH = 2160, 3870; kp = 1080.0 / PW
Lx, Ly, Lz = math.cos(el) * math.sin(az), math.sin(el), math.cos(el) * math.cos(az)               # toward the sun: +x frame right, +y up, +z away from the camera
vv, uu = np.mgrid[0:PH, 0:PW].astype(np.float32); u = (uu + 0.5) * kp; v = (vv + 0.5) * kp
den = v - CY; Zf = np.where(den > 1, H * F / np.maximum(den, 1e-3), 1e9).astype(np.float32); Xf = (u - CX) / F * Zf    # the floor point under each pixel
t = (s_c - Zf) / Lz; ok = (den > 1) & (t > 0) & (t < 4.0)                                         # walk toward the sun to the racks' plane
Xr = Xf + t * Lx; hr = t * Ly; ur = CX + F * Xr / s_c; vr = CY + F * (H - hr) / s_c                 # where that ray meets the racks' plane, on the 1080 grid
cx = (ur / kc - 0.5).astype(np.float32); cy = (vr / kc - 0.5).astype(np.float32)
sig = np.clip(t * math.tan(soft) * F / s_c / kc, 0.4, 40.0)                                        # penumbra, in card pixels
levels = [0.4, 1.0, 2.0, 4.0, 8.0, 16.0, 40.0]; A = np.zeros((PH, PW), np.float32)
samp = [cv2.remap(cv2.GaussianBlur(ca, (0, 0), s_), cx, cy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0) for s_ in levels]
for i in range(len(levels) - 1):
    w = np.clip((sig - levels[i]) / (levels[i + 1] - levels[i]), 0, 1); band = (sig >= levels[i]) & (sig <= levels[i + 1])
    A = np.where(band, samp[i] * (1 - w) + samp[i + 1] * w, A)
A = np.where(ok, A, 0)
# contact shadow (sky occluded by the rack's base), both sides of the base line, over the racks' own width: the plate under
# the bottom rail is a flat white fill where the old racks were painted out, and it glowed through the gap
ao_d, ao_b, ao_f = MS['ao'], MS['ao_back_m'], MS['ao_front_m']
ymx = int(np.where(ca.max(1) > 0.5)[0].max()); base = ca[ymx - 50:ymx + 1].max(0) > 0.5                                                       # columns the racks' base occupies (card grid)
cols = np.where(base)[0]; runs = np.split(cols, np.where(np.diff(cols) > 8)[0] + 1); AO = np.zeros((PH, PW), np.float32)
for r_ in runs:
    if len(r_) < 20: continue
    x0, x1 = ((r_[0] + 0.5) * kc - CX) / F * s_c, ((r_[-1] + 0.5) * kc - CX) / F * s_c
    dz = Zf - s_c; w = np.where(dz >= 0, np.exp(-np.maximum(dz, 0) / ao_b), np.exp(-np.maximum(-dz, 0) / ao_f))
    dx = np.maximum(np.maximum(x0 - Xf, Xf - x1), 0); w *= np.exp(-dx / 0.10); AO = np.maximum(AO, np.where(den > 1, w, 0))
    print('base run x %.2f..%.2f m' % (x0, x1), flush=True)
AO = cv2.GaussianBlur(AO, (0, 0), 3)
mult = (1 - A * (1 - dens)) * (1 - ao_d * AO)
os.makedirs(OUT + '/plate', exist_ok=True); cv2.imwrite(OUT + '/rack_shadow_mult.png', np.clip(np.round(mult * 65535), 0, 65535).astype(np.uint16))
ys, xs = np.where(A > 0.05); print('shadow: %d px (4K), x %d-%d y %d-%d, darkest %.3f' % (len(ys), xs.min(), xs.max(), ys.min(), ys.max(), mult.min()), flush=True)
M = np.array(json.load(open(SRC + 'regP.json'))['M'], np.float32); gain = np.float32(json.load(open(SRC + 'regP.json'))['gain_bgr_linear'])
# --video: the floor under each bottom rail is the flat white fill of the painted-out racks; replace it with the fight
# video's own floor there (same frame, the plate's tone gain), feathered into the plate, BEFORE the shadow goes on
VID = str(shot.path('video')) if S.get('video') else None; STRIP = None
if VID:
    sk = PW / CW; yb = (ymx + 1) * sk; STRIP = np.zeros((PH, PW), np.float32)
    for r_ in runs:
        if len(r_) >= 20: STRIP[int((ymx - 45) * sk):int(yb + MS['strip_below_px']), int(r_[0] * sk):int(r_[-1] * sk) + 1] = 1
    STRIP = cv2.GaussianBlur(cv2.erode(STRIP, np.ones((9, 9), np.uint8)), (0, 0), MS['strip_feather_px'])
    cap = cv2.VideoCapture(VID); kv = 0
tone = lambda x: 255 * np.clip((x.astype(np.float32) / 255) ** 2.2 * gain, 0, 1) ** (1 / 2.2)
lin = lambda x: np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4); srgb = lambda x: np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 0), 1 / 2.4) - 0.055)
for k in range(int(g('--first', 1)), int(g('--last', 1)) + 1):
    p = cv2.imread(SRC + 'layersP/plate/p_%04d.jpg' % k).astype(np.float32) / 255
    if STRIP is not None:
        while kv < k: ok, fv = cap.read(); kv += 1
        Vf = cv2.warpAffine(tone(fv), M, (PW, PH), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE) / 255; p = p * (1 - STRIP[..., None]) + Vf * STRIP[..., None]
    pa = cv2.imread(SRC + 'people_alpha/a_%04d.png' % k, cv2.IMREAD_GRAYSCALE)
    Ap = cv2.warpAffine(pa.astype(np.float32) / 255, M, (PW, PH), flags=cv2.INTER_LINEAR) if pa is not None else np.zeros((PH, PW), np.float32)
    # everything on the floor takes the shadow (fighters and their dust too: they stand in it); a pixel already as dark as
    # shadowed stone (a fighter's own shadow, measured 0.16-0.17 linear) is not darkened again: shadows do not stack
    pl = lin(p); L = pl @ np.array([0.0722, 0.7152, 0.2126], np.float32) + 1e-5; Lo = np.maximum(L * mult, np.minimum(L, dens * MS['lit_stone']))
    o = srgb(pl * (Lo / L)[..., None])
    cv2.imwrite(OUT + '/plate/p_%04d.jpg' % k, np.clip(np.round(o * 255), 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, MS['jpeg_quality']])
for f in ('near.png', 'stand.png', 'front.png', 'foot_row.npy', 'far'):
    if not os.path.exists(OUT + '/' + f): os.symlink(os.path.abspath(SRC + 'layersP/' + f), OUT + '/' + f)
print('plates %s-%s written' % (opt.get('--first'), opt.get('--last')), flush=True)
