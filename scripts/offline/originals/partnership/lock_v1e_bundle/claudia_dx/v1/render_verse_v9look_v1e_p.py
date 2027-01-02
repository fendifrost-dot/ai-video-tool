#!/usr/bin/env python3
"""VERSE in the v9 look (built from render_dx_v9.py; v9 untouched): song 127.917-207.5 (sf3070-4980), mattes = verse RVM (sf3070-4223, matte_real/verse) + existing (4224+), storm slots S01-S09 retimed, trench figure framed into the gap per slot, position switches carried by a break-up pulse + memory flash. Claudia DX v9 (built from v8: left forehead/eye face layer thinned, left memories visible, bright torso, faint body profile edge, bottom-centre blocks kept dark). v8 (built from v7 -> v6 -> v5/v4 prefix). Allen memories from allen_imagine/clips/<name>.mp4 when present, else the still with a push-in (swell v5): P&L-style faint cool lines (front profile + features + body outline), fully transparent silhouette interiors, ONE storm plate (S07u) + procedural rain + curl mist crossing. Core scene only: no splashes, no parallax, no lamp/hotspot pulls, no face blend/calm, no collage/memory/window/debris tiles. $0, local, nothing generated.
Usage: render_dx_v5_pl.py --sf0 4320 --nf 62 --out renders/swell_test_v5/swell_v5.mp4 --stills 4330,4344,4346,4355,4365,4380 --stilldir renders/swell_test_v5"""
import sys, json, subprocess, os, time, argparse, hashlib
# v1e_p: render_verse_v9look_v1e.py (locked, unchanged) + exact chunking: recurrent-state snapshots (HAE/BAE/prev_ba/SPD/NOSEH/NOSEB/mx/my),
# a state-only pre-pass, bounded low-RAM readers (byte-identical decode), shared memmap Allen cache, proxies freed after placement, per-frame md5 log.
import numpy as np, cv2
from scipy.ndimage import gaussian_filter1d, maximum_filter1d, minimum_filter1d
ROOT = '/workspace/partnership/second_half'; AN = f'{ROOT}/animator'; HERE = f'{ROOT}/claudia_dx/v1'
ap = argparse.ArgumentParser()
ap.add_argument('--sf0', type=int, default=3070); ap.add_argument('--nf', type=int, default=1911)
ap.add_argument('--out', required=True); ap.add_argument('--stills', default=''); ap.add_argument('--stilldir', default='')
ap.add_argument('--state_at', default=''); ap.add_argument('--state_dir', default=''); ap.add_argument('--state_load', default=''); ap.add_argument('--state_only', action='store_true'); ap.add_argument('--md5log', default=''); ap.add_argument('--headmap', default='A'); ap.add_argument('--face_opacity', type=float, default=None); ap.add_argument('--stop', type=int, default=None)
A = ap.parse_args()
cv2.setNumThreads(6)
OW, OH, FPS = 1920, 1080, 24
PF0 = 4224; CUT = 4392
WAV = f'{ROOT}/inputs/audio/PARTNERSHIP - CEASE & DESIST MASTER  - 11.15.26.wav'
DLV = f'{ROOT}/matte_real/deliver'
VM = f'{ROOT}/matte_real/verse'; VSF0 = 3070; VERSE_END = 4980
REG = json.load(open(f'{VM}/register.json'))
VSRC = {'head': ('head_c1_file242.0', 'head_c2_file268.0', -2789, f'{VM}/head_verse_song127.917-176.000_4K_alpha16_ffv1.mkv'),
        'body_v2': ('body_c1_file054.0', 'body_c2_file080.0', 1711, f'{VM}/body_v2_verse_song127.917-176.000_4K_alpha16_ffv1.mkv')}
VD = f'{ROOT}/claudia_dx/v1/renders/verse_v9look_v1'
SLOTS = json.load(open(f'{VD}/slots.json'))['slots']
def slot_of(sf):
    for s_ in SLOTS:
        if s_['sf0'] <= sf <= s_['sf1']: return s_
    return SLOTS[-1] if sf > SLOTS[-1]['sf1'] else SLOTS[0]
RD_T = os.environ.get('RD_THREADS', '2')   # ffmpeg decode threads per reader: changes RAM/speed only, decoded frames identical (md5-tested 1/2/3)
def seam_sf(k):
    c1, c2, off, al = VSRC[k]; return REG['_seams']['head' if k == 'head' else 'body']['seam_file_frame'] + off
def verse_cmd(k, sf, vf_tail, pix):
    c1, c2, off, al = VSRC[k]; shot = 'head' if k == 'head' else 'body'
    a0 = REG[c1]['chunk_frame0_file_frame_adopted']; b0 = REG[c2]['chunk_frame0_file_frame_adopted']; seam = REG['_seams'][shot]['seam_file_frame']
    f0 = sf - off; f1 = PF0 - 1 - off
    if f0 < seam:   # parallel/bounded version: c1 only up to the seam (Reader reopens on c2 at the seam), same frames, same conversions
        fc = f"[0:v]select='between(n\\,{f0 - a0}\\,{seam - 1 - a0})',setpts=N/24/TB,settb=AVTB,setpts=N/24/TB,format=gbrp16le[rgb];"   # settb=AVTB: same timestamps as the single pass's concat output (concat runs in 1/1000000), so alphamerge pairs the same frames"
        fc += f"[1:v]select='gte(n\\,{sf - VSF0})',setpts=N/24/TB,format=gray16le[al];[rgb][al]alphamerge,format=yuva444p12le,{vf_tail}[o]"
        return ['ffmpeg', '-v', 'error', '-filter_complex_threads', '1', '-threads', RD_T, '-i', f'{VM}/../src_verse/{c1}.mov', '-threads', '1', '-i', al,
                '-filter_complex', fc, '-map', '[o]', '-vsync', '0', '-f', 'rawvideo', '-pix_fmt', pix, '-']
    if False:
        fc = (f"[0:v]select='between(n\\,{f0 - a0}\\,{seam - 1 - a0})',setpts=N/24/TB[p1];[1:v]select='between(n\\,{seam - b0}\\,{f1 - b0})',setpts=N/24/TB[p2];"
              f"[p1][p2]concat=n=2:v=1:a=0,setpts=N/24/TB,format=gbrp16le[rgb];")
    else:
        fc = f"[1:v]select='between(n\\,{f0 - b0}\\,{f1 - b0})',setpts=N/24/TB,settb=AVTB,setpts=N/24/TB,format=gbrp16le[rgb];"
    fc += f"[2:v]select='gte(n\\,{sf - VSF0})',setpts=N/24/TB,format=gray16le[al];[rgb][al]alphamerge,format=yuva444p12le,{vf_tail}[o]"
    return ['ffmpeg', '-v', 'error', '-filter_complex_threads', '1', '-threads', RD_T, '-i', f'{VM}/../src_verse/{c1}.mov', '-i', f'{VM}/../src_verse/{c2}.mov', '-threads', '1', '-i', al,
            '-filter_complex', fc, '-map', '[o]', '-vsync', '0', '-f', 'rawvideo', '-pix_fmt', pix, '-']
# ---------------- parameters (recorded in REPORT/VERIFY) ----------------
HEADMAPS = {   # head alpha map: opacities of the figure layers (screen / edge-light over the storm)
    'A': dict(rim=0.30, face_opacity=0.32, face_gain=1.6, band_sigma=(2.0, 25.0), calm=0.95),
    'B': dict(rim=0.55, dog=0.60, skin=0.25, lips_min=0.35, front_full_x=560, front_zero_x=760),
}
HM = dict(HEADMAPS[A.headmap])
if A.face_opacity is not None: HM['face_opacity'] = A.face_opacity
LAY = dict(head_scale_of_4K=0.725, head_scale_1080u=1.45, head_dx=-1244, head_dy=-486,
           body_scale_of_4K=0.675, body_scale_1080u=1.35, body_y0=40, body_back_target_x=1195, body_gap_min_px=30,
           head_back_clip_x=810, head_back_clip_bottom_x=680, head_back_fade_px=70)
PLATE = dict(scale=1.65, ox=-116, oy=-60, src_px=(1280, 720), figure_src_bbox=[505, 105, 763, 720], figure_src_centre=[634, 160])
BODY_RIM = 0.32
LW = np.array([0.2126, 0.7152, 0.0722], np.float32)
YY, XX = np.mgrid[0:OH, 0:OW].astype(np.float32)
def smoothstep(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)
def gblur(a, s): return cv2.GaussianBlur(a, (0, 0), s, borderType=cv2.BORDER_REFLECT)
def to8(x): return (np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)

# ---------------- body placement: per-frame back follow + no-overlap with the head (computed on 960x540 proxies) ----------------
def proxy_alpha(k, sf_a, n):
    parts = []
    if sf_a < PF0:
        nv = min(n, PF0 - sf_a)
        b = subprocess.run(['ffmpeg', '-v', 'error', '-i', VSRC[k][3], '-vf', f'select=gte(n\\,{sf_a - VSF0}),scale=960:540:flags=area,format=gray', '-vsync', '0', '-frames:v', str(nv),
                            '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], capture_output=True, check=True).stdout
        parts.append(np.frombuffer(b, np.uint8).reshape(-1, 540, 960) > 128); n -= nv; sf_a = PF0
    if n <= 0: return np.concatenate(parts)
    p = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{(sf_a - PF0) / 24:.6f}', '-i', f'{DLV}/{k}_song176.000-208.458_1080p_prores4444_rgba.mov', '-frames:v', str(n),
                        '-vf', 'alphaextract,scale=960:540:flags=area', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], capture_output=True, check=True).stdout
    parts.append(np.frombuffer(p, np.uint8).reshape(-1, 540, 960) > 128)
    return np.concatenate(parts)
def clip_x(yo): return LAY['head_back_clip_x'] - (LAY['head_back_clip_x'] - LAY['head_back_clip_bottom_x']) * np.clip((yo - 740) / 340, 0, 1) ** 1.5
PAD = 30; sfa = max(VSF0, A.sf0 - PAD); nlay = A.nf + (A.sf0 - sfa) + PAD
hP = proxy_alpha('head', sfa, nlay); bP = proxy_alpha('body_v2', sfa, nlay); nlay = min(len(hP), len(bP))
print('empty proxy frames head/body:', int(sum(1 for m_ in hP if not m_.any())), int(sum(1 for m_ in bP if not m_.any())), flush=True)
sh, sb = LAY['head_scale_1080u'], LAY['body_scale_1080u']
hr = np.full(OH, -1.0); hu = hP.any(0)
for y in range(540):
    r = np.where(hu[y])[0]
    if len(r):
        yo = int(y * 2 * sh + LAY['head_dy'])
        for yy in range(max(yo, 0), min(yo + 3, OH)): hr[yy] = min(r.max() * 2 * sh + LAY['head_dx'], clip_x(yy))
need, fol = [], []
for f in range(nlay):
    m = bP[f]; nd = -1e9; back = []
    for y in range(540):
        r = np.where(m[y])[0]
        if not len(r): continue
        yo = int(y * 2 * sb + LAY['body_y0'])
        if hr[min(yo, OH - 1)] > 0: nd = max(nd, hr[min(yo, OH - 1)] + LAY['body_gap_min_px'] - r.min() * 2 * sb)
        if 162 <= y <= 405: back.append(r.min() * 2)
    need.append(nd); fol.append(LAY['body_back_target_x'] - np.median(back) * sb if back else np.nan)
need = np.array(need); fol = np.array(fol); ok = ~np.isnan(fol); fol = np.interp(np.arange(nlay), np.where(ok)[0], fol[ok])
fol = gaussian_filter1d(fol, 12, mode='nearest')
DXB = np.maximum(fol, need); DXB = gaussian_filter1d(maximum_filter1d(DXB, 21), 7, mode='nearest'); DXB = np.ceil(np.maximum(DXB, need)).astype(int)
def dxb_of(sf): return int(DXB[int(np.clip(sf - sfa, 0, nlay - 1))])

# ---------------- readers (ONE Lanczos resample from 4K each) ----------------
class Reader:
    """verse frames (< sf4224): camera-original HEVC chunks + verse 16-bit alpha, merged on the fly (same yuva444p12le path as the deliver ProRes); then the existing deliver 4K ProRes from sf4224."""
    def __init__(self, k, sf):
        self.k = k; self.sf = sf; self.p = None; self._open(sf)
    def _open(self, sf):
        k = self.k; src = f'{DLV}/{k}_song176.000-208.458_4K_prores4444_rgba.mov'
        if k == 'head':
            w, h = int(3840 * LAY['head_scale_of_4K']), int(2160 * LAY['head_scale_of_4K'])   # 2784x1566
            cx, cy = -LAY['head_dx'], -LAY['head_dy']; cw = min(OW, w - cx)
            vf = f'scale={w}:{h}:flags=lanczos,crop={cw}:{OH}:{cx}:{cy},pad={OW}:{OH}:0:0:color=black@0'
            self.shape = (OH, OW)
        else:
            w, h = int(3840 * LAY['body_scale_of_4K']), int(2160 * LAY['body_scale_of_4K'])   # 1728x972
            vf = f'scale={w}:{h}:flags=lanczos'; self.shape = (h, w)
        if sf < PF0: cmd = verse_cmd(k, sf, vf, 'rgba64le')
        else: cmd = ['ffmpeg', '-v', 'error', '-threads', RD_T, '-ss', f'{(sf - PF0) / 24:.6f}', '-i', src, '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgba64le', '-']
        if self.p is not None: self.p.kill()
        self.p = subprocess.Popen(cmd, stdout=subprocess.PIPE)
        self.n = self.shape[0] * self.shape[1] * 8
    def read(self):
        if self.sf == PF0 and getattr(self, 'opened_at', None) != PF0: self.opened_at = PF0; self._open(PF0)
        if self.sf == seam_sf(self.k) and self.sf < PF0 and getattr(self, 'opened_at', None) != self.sf: self.opened_at = self.sf; self._open(self.sf)
        b = self.p.stdout.read(self.n); assert len(b) == self.n, f'short read {self.k} sf{self.sf}'; self.sf += 1
        a = np.frombuffer(b, np.uint16).reshape(*self.shape, 4)
        return a[..., :3].astype(np.float32) / 65535.0, np.clip(a[..., 3].astype(np.float32) / 65520.0, 0, 1)
def place_body(rgb, al, dx):
    R = np.zeros((OH, OW, 3), np.float32); Al = np.zeros((OH, OW), np.float32)
    h, w = al.shape; y0 = LAY['body_y0']; hh = min(h, OH - y0)
    x0, x1 = max(dx, 0), min(dx + w, OW)
    if x1 > x0:
        R[y0:y0 + hh, x0:x1] = rgb[:hh, x0 - dx:x1 - dx]; Al[y0:y0 + hh, x0:x1] = al[:hh, x0 - dx:x1 - dx]
    return R, Al

# ---------------- body matte cleanup (ported from Animator v3.2 body_matte, matte-only, RGB untouched) ----------------
FS = json.load(open(f'{AN}/final_v3/v3_2/final_spec_v3_2.json')); MT = FS['matte']; V3 = FS['v3']
def body_matte(rgb, al):
    k0, k1 = MT['body_low_alpha_knee']
    a = np.where(al < k1, al * smoothstep((al - k0) / (k1 - k0)), al).astype(np.float32); a_knee = a.copy()
    QK = MT['body_quilt_key']; ge = rgb[..., 1] - np.maximum(rgb[..., 0], rgb[..., 2])
    q = smoothstep((ge - QK['ge_zero']) / (QK['ge_full'] - QK['ge_zero'])); q = np.maximum(q, cv2.dilate(q, np.ones((3, 3), np.uint8)) * 0.6)
    a = a * (1 - q)
    SP3 = V3['body_skin_protect']; skin = ((rgb[..., 0] - rgb[..., 2]) > SP3['rb_min']) & ((rgb[..., 0] - rgb[..., 1]) > SP3['rg_min'])
    a = np.where(skin, np.maximum(a, a_knee), a)
    WK3 = V3['body_wall_hue_key']; Lr = rgb @ LW
    wl = smoothstep((rgb[..., 1] - rgb[..., 0] - WK3['gr_zero']) / (WK3['gr_full'] - WK3['gr_zero'])) * ((rgb[..., 1] - rgb[..., 2]) > WK3['gb_min']) * (Lr > WK3['L_min'])
    dinw = cv2.distanceTransform((a > 0.02).astype(np.uint8), cv2.DIST_L2, 5)
    a = a * (1 - np.clip(gblur((wl * (dinw < WK3['band_px_1080'] * 0.9)).astype(np.float32), 0.8), 0, 1))
    return a.astype(np.float32)

# ---------------- storm plate (one plate, one geometry) ----------------
P07 = np.memmap(f'{AN}/final_v3/_work/plate_S07u_rt154_1280.rgb', np.uint8, 'r', shape=(154, 720, 1280, 3))
P08 = np.memmap(f'{AN}/final_v1/_work/plate_S08_1280.rgb', np.uint8, 'r', shape=(145, 720, 1280, 3))
def plate_src(sf):
    if sf < CUT: return 'S07rt', int(np.clip(sf - 4238, 0, 153))
    return 'S08', int(np.clip(FS['plates']['S08']['src0'] + sf - CUT, 0, 144))
PW, PH = int(round(1280 * PLATE['scale'])), int(round(720 * PLATE['scale']))
# ---- verse: slot plates (retimed by plate_prep.py) + per-slot framing that puts the trench figure into the gap (S07 = v9 framing, locked)
PL = {}; TALS = {}
def slot_plate(sl):
    if sl['id'] not in PL:
        PL[sl['id']] = np.load(f"{VD}/_plates/{sl['id']}_rt.npy", mmap_mode='r')
        TALS[sl['id']] = np.load(f"{VD}/_plates/{sl['id']}_trench_alpha.npy", mmap_mode='r') if sl.get('figure', True) else None
    return PL[sl['id']], TALS[sl['id']]
FIG_TGT = {'centre': 905, 'right of centre': 985}   # figure centre x in the frame (S07/v9 hat centre is x940); 'right' keeps the side read but stays in the gap
FIG_H = 700.0                                        # full-figure height target (px) in the frame
FRAMING_F = f'{VD}/framing.json'
FRAMING = json.load(open(FRAMING_F)) if os.path.exists(FRAMING_F) else {}
def framing_of(sl):
    if sl['id'] == 'S07': return dict(scale=PLATE['scale'], ox=PLATE['ox'], oy=PLATE['oy'], note='v9 framing (locked)')
    if sl['id'] in FRAMING: return FRAMING[sl['id']]
    P_, T_ = slot_plate(sl)
    if T_ is None:   # no figure: same street scale as the neighbouring full-figure slots, centred
        sc = 1.9; fr_ = dict(scale=sc, ox=int(round((OW - 1280 * sc) / 2)), oy=int(round(OH - 720 * sc + 40)), note='no figure in the plate')
    else:
        idx = np.linspace(0, len(T_) - 1, 9).astype(int); bb = []
        for i in idx:
            a = np.asarray(T_[i]) > 128; ys, xs = np.where(a)
            if len(ys) > 200: bb.append((np.percentile(xs, 50), ys.min(), ys.max()))
        cx, y0, y1 = np.median(np.array(bb), 0); hgt = max(y1 - y0, 50)
        sc = float(np.clip(FIG_H / hgt, 1.55, 2.3)); fh = hgt * sc
        ox = FIG_TGT.get(sl['pos'], 905) - cx * sc; oy = (OH - 70 - fh) - y0 * sc       # feet ~70 px above the frame bottom
        ox = float(np.clip(ox, OW - 1280 * sc - 80, 80)); oy = float(np.clip(oy, OH - 720 * sc, 0))   # <=80 px of reflected plate allowed at the side edges (inside the black border)
        fr_ = dict(scale=round(sc, 4), ox=int(round(ox)), oy=int(round(oy)), fig_src=[round(cx, 1), int(y0), int(y1)], fig_out_cx=round(cx * sc + ox, 1), fig_out_top=round(y0 * sc + oy, 1), fig_out_h=round(fh, 1))
    FRAMING[sl['id']] = fr_; json.dump(FRAMING, open(FRAMING_F, 'w'), indent=1); return fr_
def place_plate(img, fr_, interp):
    sc = fr_['scale']; M = np.float32([[sc, 0, fr_['ox']], [0, sc, fr_['oy']]])
    return cv2.warpAffine(img, M, (OW, OH), flags=interp, borderMode=cv2.BORDER_REFLECT)
def storm_frame(sf):
    sl = slot_of(sf)
    if sl['id'] == 'S07':
        k, i = plate_src(sf); fr = P07[i]
        big = cv2.resize(np.asarray(fr), (PW, PH), interpolation=cv2.INTER_LANCZOS4)
        x0, y0 = -PLATE['ox'], -PLATE['oy']
        return np.clip(big[y0:y0 + OH, x0:x0 + OW].astype(np.float32) / 255, 0, 1), (k, i)
    P_, _ = slot_plate(sl); i = int(np.clip(sf - sl['sf0'], 0, len(P_) - 1))
    return np.clip(place_plate(np.asarray(P_[i]), framing_of(sl), cv2.INTER_LANCZOS4).astype(np.float32) / 255, 0, 1), (sl['id'], i)
def redguard(c):
    """no red/magenta anywhere in the storm: hue-selective desaturation (other hues keep full colour)"""
    hsv = cv2.cvtColor(c, cv2.COLOR_RGB2HSV); hdeg, s = hsv[..., 0], hsv[..., 1]
    d = np.minimum(np.abs(hdeg - 0), np.abs(hdeg - 360)); d = np.where(hdeg > 300, np.minimum(d, np.abs(hdeg - 345)), d)
    w = np.maximum((1 - smoothstep((d - 10) / 14)) * smoothstep((s - 0.40) / 0.2),                       # saturated reds (flags, signals); the brown coat (S~0.3) keeps its colour
                   ((hdeg > 285) & (hdeg < 335)).astype(np.float32) * smoothstep((s - 0.12) / 0.12))   # magenta / pink
    L = (c @ LW)[..., None]
    return (c * (1 - w[..., None]) + L * w[..., None]).astype(np.float32)
# trench-coat figure mask in output coords (for DoG suppression + reporting)
fx0, fy0, fx1, fy1 = [v * PLATE['scale'] + (PLATE['ox'] if i % 2 == 0 else PLATE['oy']) for i, v in enumerate(PLATE['figure_src_bbox'])]
hcx, hcy = 640 * PLATE['scale'] + PLATE['ox'], 160 * PLATE['scale'] + PLATE['oy']
FIGM = np.zeros((OH, OW), np.float32)
cv2.ellipse(FIGM, (int(hcx), int(hcy)), (int(70 * PLATE['scale']), int(65 * PLATE['scale'])), 0, 0, 360, 1, -1)
cv2.rectangle(FIGM, (int(fx0), int(250 * PLATE['scale'] + PLATE['oy'])), (int(fx1), int(fy1)), 1, -1)
FIGM_RAW = FIGM.copy(); FIGM = gblur(FIGM, 18); FIGMW = gblur(FIGM_RAW, 60); FIGMW_S07 = FIGMW.copy()   # FIGMW: heavily feathered suppression mask (no wedge/boundary artefacts)
FIG_OUT = dict(bbox_out=[round(fx0), round(fy0), round(fx1), min(round(fy1), OH)], hat_face_centre_out=[round(hcx), round(hcy)])

FEAT = [(540, 395, 120, 45), (500, 459, 75, 40), (721, 459, 75, 40), (578, 628, 70, 78), (590, 765, 100, 48)]   # brow (streetlamp), near eye, far eye, nose, lips (out px, this layout)
FZ = np.zeros((OH, OW), np.float32)
for (ex, ey, rx, ry) in FEAT: cv2.ellipse(FZ, (ex, ey), (rx, ry), 0, 0, 360, 1, -1)
FZ = np.clip(gblur(cv2.dilate(FZ, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (61, 61))), 10), 0, 1)
def knee(c, k, slope):
    L = (c @ LW)[..., None]; Ln = np.where(L > k, k + (L - k) * slope, L)
    return c * (Ln / np.maximum(L, 1e-4))
# ---------------- mist noise (soft fbm tiles, advected; no stretch, no smear) ----------------
rng = np.random.default_rng(20261121)
def tile(sig, n=512):
    f = np.fft.fftfreq(n); fx, fy = np.meshgrid(f, f); g = np.exp(-(fx ** 2 + fy ** 2) * (2 * np.pi * sig) ** 2 / 2)
    t = np.real(np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * g)); t = (t - t.mean()) / t.std()
    return t.astype(np.float32)
NT = [tile(22), tile(9), tile(4), tile(46), tile(18)]
def samp_wrap(t, X, Y, sc):
    n = t.shape[0]; return cv2.remap(t, (X / sc) % n, (Y / sc) % n, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
DOWN = [181.172 + n * 240 / 132 for n in range(-4, 16)]
def swell(t):   # 181.1-181.5 visible push
    return float(smoothstep((t - 180.95) / 0.2) * (1 - smoothstep((t - 181.5) / 0.3)))
def vx_of(t): return 40.0 + 290.0 * swell(t)       # px/s; swell peak 330 px/s ~= one ~300 px median gap per 0.9 s
VY = 16.0                                          # px/s upward

def row_ext(m, side):
    has = m.any(1); idx = np.arange(OH)
    if not has.any(): return np.full(OH, np.nan, np.float32), has
    xs = (m.argmax(1) if side == 'min' else OW - 1 - m[:, ::-1].argmax(1)).astype(np.float32)
    xs = np.interp(idx, idx[has], xs[has]); return gaussian_filter1d(xs, 12, mode='nearest').astype(np.float32), has

# ======================= v4 =======================
def swell(t):   # visible push: accelerates on the 181.172 s downbeat (sf4348), eases out by ~182.0
    return float(smoothstep((t - 181.10) / 0.24) * (1 - smoothstep((t - 181.62) / 0.45)))
def vx_of(t): return 40.0 + 330.0 * swell(t)        # px/s left->right
def vy_of(t): return 22.0 + 30.0 * swell(t)         # px/s upward
def atile(sl, ss, ang, n=2048):
    f = np.fft.fftfreq(n); fx, fy = np.meshgrid(f, f); ca, sa = np.cos(ang), np.sin(ang)
    u = fx * ca + fy * sa; v = -fx * sa + fy * ca
    g = np.exp(-((u * sl) ** 2 + (v * ss) ** 2) * (2 * np.pi) ** 2 / 2)
    t_ = np.real(np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * g)); return ((t_ - t_.mean()) / t_.std()).astype(np.float32)
ANG = np.deg2rad(-14)   # anisotropic mist: elongated along the flow (up-and-right), 2.3:1 -> directional wisps, not a smear
MT1 = atile(70, 30, ANG); MT2 = atile(30, 13, ANG); PSI = tile(110, 2048); GUST = tile(90, 1024)
H2, W2 = OH // 2, OW // 2
YY2, XX2 = np.mgrid[0:H2, 0:W2].astype(np.float32)
def mist_noise(t, mx, my):
    """flow-map advection (two phases, crossfaded) of anisotropic noise through a curl field, plus the base translation."""
    psi = samp_wrap(PSI, XX2 * 2 - 0.5 * mx, YY2 * 2 + 0.5 * my, 1.0)
    gy, gx = np.gradient(psi); amp = (2400.0 + 2400.0 * swell(t)) / 2.0
    vcx, vcy = gy * amp, -gx * amp
    T = 1.4; acc = 0; wsum = 0
    for k in range(2):
        ph = ((t / T) + 0.5 * k) % 1.0; tau = ph * T; w = 1 - abs(2 * ph - 1)
        X = XX2 * 2 - mx - vcx * tau + 97 * k; Y = YY2 * 2 + my - vcy * tau + 53 * k
        nk = 0.68 * samp_wrap(MT1, X, Y, 1.0) + 0.32 * samp_wrap(MT2, X + 13, Y + 7, 1.0)
        acc = acc + w * nk; wsum = wsum + w * w
    n = acc / np.sqrt(max(wsum, 1e-3))
    return cv2.resize(n.astype(np.float32), (OW, OH), interpolation=cv2.INTER_LINEAR)

# ---------- procedural rain (seeded, deterministic): 3 depth layers of motion-blurred streaks fanning from a vanishing point above frame ----------
RS = 2; RW, RHh = OW * RS, OH * RS
VPX = 0.50 * OW; WIND = 0.14; SHUT = 1 / 48.0; SPAN = OH + 500
RLAY = [dict(n=3400, v=(1250, 1700), th=1, bl=0.8, I=(0.10, 0.28), fan=0.06, seed=11, len=1.0),     # far: fine, dense
        dict(n=800, v=(2100, 2800), th=2, bl=1.6, I=(0.15, 0.38), fan=0.16, seed=12, len=1.0),      # mid
        dict(n=60, v=(3300, 4300), th=6, bl=5.5, I=(0.16, 0.38), fan=0.40, seed=13, len=1.2)]       # near: large, soft, sparse
for L_ in RLAY:
    r_ = np.random.default_rng(20261121 + L_['seed']); n_ = L_['n']
    L_['x0'] = r_.uniform(-300, OW + 300, n_); L_['y0'] = r_.uniform(0, SPAN, n_); L_['vv'] = r_.uniform(*L_['v'], n_); L_['II'] = r_.uniform(*L_['I'], n_)
def rain_frame(t):
    tot = np.zeros((OH, OW), np.float32)
    for L_ in RLAY:
        cv_ = np.zeros((RHh, RW), np.float32)
        s_ = (L_['y0'] + L_['vv'] * t) % SPAN; y = s_ - 250
        slope = WIND + L_['fan'] * (L_['x0'] - VPX) / OW
        x = L_['x0'] + slope * s_
        ln = L_['vv'] * SHUT * L_['len']; dn = np.sqrt(1 + slope ** 2)
        x1 = x - slope * ln / dn; y1 = y - ln / dn
        g = 0.55 + 0.45 * np.clip(GUST[(y.astype(int) // 2) % 1024, (x.astype(int) // 2) % 1024], -1, 1)
        I_ = L_['II'] * g
        for i in range(len(x)):
            if y[i] < -300 or y[i] > OH + 300: continue
            xm, ym = 0.5 * (x[i] + x1[i]), 0.5 * (y[i] + y1[i])
            cv2.line(cv_, (int(x1[i] * RS), int(y1[i] * RS)), (int(xm * RS), int(ym * RS)), float(I_[i] * 0.55), L_['th'], cv2.LINE_AA)
            cv2.line(cv_, (int(xm * RS), int(ym * RS)), (int(x[i] * RS), int(y[i] * RS)), float(I_[i]), L_['th'], cv2.LINE_AA)
        cv_ = gblur(cv_, L_['bl'])
        tot = 1 - (1 - tot) * (1 - cv2.resize(cv_, (OW, OH), interpolation=cv2.INTER_AREA))
    return tot
def splash_frame(sf, Lplate):
    c = np.zeros((OH * 2, OW * 2), np.float32)
    for age in range(3):
        r_ = np.random.default_rng(777000 + sf - age)
        n_ = 90; xs = r_.uniform(0, OW - 1, n_); ys = r_.uniform(905, 1078, n_); u = r_.uniform(0, 1, n_)
        rx = r_.uniform(1.5, 4.5, n_); I0 = r_.uniform(0.25, 0.6, n_)
        for i in range(n_):
            lp = Lplate[int(ys[i]), int(xs[i])]
            if u[i] > 0.15 + 1.6 * lp: continue
            gr = 1 + 0.6 * age; I = float(I0[i] * (1.0, 0.45, 0.15)[age])
            cv2.ellipse(c, (int(xs[i] * 2), int(ys[i] * 2)), (max(1, int(rx[i] * 2 * gr)), max(1, int(rx[i] * 0.7 * gr))), 0, 180, 360, I, 1, cv2.LINE_AA)
            if age == 0: cv2.circle(c, (int(xs[i] * 2), int(ys[i] * 2 - 4)), 1, I, -1, cv2.LINE_AA)
    return cv2.resize(gblur(c, 0.9), (OW, OH), interpolation=cv2.INTER_AREA)

# ---------- grade ----------
def set_figmw(fa):
    global FIGMW
    FIGMW = np.clip(gblur((fa > 0.5).astype(np.float32), 60) * 2.2, 0, 1).astype(np.float32) if fa is not None and fa.max() > 0.5 else np.zeros((OH, OW), np.float32)
def warmkill(c):
    hsv = cv2.cvtColor(c, cv2.COLOR_RGB2HSV); h, s = hsv[..., 0], hsv[..., 1]; L = c @ LW; Lb = gblur(L, 25)
    exc = smoothstep((L - Lb - 0.03) / 0.10) * smoothstep((L - 0.30) / 0.25)
    warm = ((h > 8) & (h < 70)).astype(np.float32) * smoothstep((s - 0.20) / 0.20)
    w = np.clip(gblur(exc * warm, 3.0) * 2.2, 0, 1) * (1 - 0.95 * FIGMW)
    Lt = Lb + 0.35 * (L - Lb); tgt = Lt[..., None] * np.array([0.90, 0.98, 1.08], np.float32)
    return c * (1 - w[..., None]) + tgt * w[..., None]
def grade(c):
    L = (c @ LW)[..., None]; base = c
    c = L + 1.50 * (c - L)
    ws = 1 - smoothstep(L / 0.42); wh = smoothstep((L - 0.45) / 0.40)
    gain = 1 + ws * np.array([-0.30, 0.02, 0.20], np.float32) + wh * np.array([-0.07, 0.00, 0.07], np.float32)
    c = np.clip(c * gain, 0, 1)
    fw = (0.6 * FIGMW)[..., None]; c = c * (1 - fw) + np.clip(L + 1.10 * (base - L), 0, 1) * fw
    Lc = c @ LW
    spec = smoothstep((Lc - gblur(Lc, 10) - 0.015) / 0.10) * smoothstep((Lc - 0.18) / 0.30) * smoothstep((YY - 640) / 220)
    c = 1 - (1 - c) * (1 - (0.40 * spec)[..., None] * np.array([0.82, 0.94, 1.0], np.float32))
    return np.clip(c, 0, 1).astype(np.float32)
def calm(c):
    k1 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (21, 21))
    m = cv2.morphologyEx(cv2.morphologyEx(c, cv2.MORPH_OPEN, k1), cv2.MORPH_CLOSE, k1)
    b = gblur(m, 10); m = b + 0.35 * (m - b)
    m = knee(m, 0.50, 0.30); mL = (m @ LW)[..., None]; m = mL + 0.55 * (m - mL)
    return 1 - (1 - m) * (1 - 0.28)


# ======================= v6: Fendi sketch layout, P&L real-face fronts, scene in the backs, black space, dissolve/pixel chain =======================
V6 = dict(body_front_target_x=1830, face_depth_frac_head=0.45, face_depth_px_body=230, block_px=14, band_cx=930, band_sx=430, top_black_px=40,
          rim_head=0.30, rim_body=0.22, rim_tint=[0.70, 0.82, 0.97], spray_px=240, flow_deg=-14, rain_strength=0.75)
B = V6['block_px']; RTINT = np.array(V6['rim_tint'], np.float32)
# body placement: keep the face front at body_front_target_x (proxy rows = his head), smoothed
# ---- v8 Director a: >=60 px clear around the trench figure's hat+face in every frame -> pick ONE constant body scale (single 4K resample) that never enters it
TAL = np.load(os.environ.get('S07_TAL', f'{ROOT}/claudia_dx/v6work/trench_alpha_S07rt_1280.npy'), mmap_mode='r')   # v1b: S07_TAL = full-length S07 matte (s07fix)
def hatface_zone(sf, clear=60, shoulders=False):
    fa = trench_alpha_sf(sf) > 0.5
    rows = np.where(fa.any(1))[0]
    if not len(rows): return np.zeros((OH, OW), np.float32)
    zr = 200 if slot_of(sf)['id'] == 'S07' else int(max(110, 0.19 * (rows.max() - rows.min())))
    if shoulders: zr = 330 if slot_of(sf)['id'] == 'S07' else int(max(180, 0.34 * (rows.max() - rows.min())))   # v1b Director 1: hat + face + shoulders (cape)
    z = fa.copy(); z[rows.min() + zr:] = False                         # hat + face (S07/v9: top 200 px; full figure: top 19% of its height)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * clear + 1, 2 * clear + 1))
    return cv2.dilate(z.astype(np.uint8), k).astype(np.float32)
KZ = {}
def kz_of(sf):
    if sf not in KZ:
        if len(KZ) > 48: KZ.pop(next(iter(KZ)))
        KZ[sf] = hatface_zone(sf).astype(np.uint8)
    return KZ[sf].astype(np.float32)
def trench_alpha_sf(sf):
    sl = slot_of(sf)
    if sl['id'] == 'S07':
        big = cv2.resize(np.asarray(TAL[int(np.clip(sf - 4238, 0, 153))]).astype(np.float32) / 255, (PW, PH), interpolation=cv2.INTER_LINEAR)
        return np.clip(big[-PLATE['oy']:-PLATE['oy'] + OH, -PLATE['ox']:-PLATE['ox'] + OW], 0, 1)
    _, T_ = slot_plate(sl)
    if T_ is None: return np.zeros((OH, OW), np.float32)
    i = int(np.clip(sf - sl['sf0'], 0, len(T_) - 1))
    return np.clip(place_plate(np.asarray(T_[i]).astype(np.float32) / 255, framing_of(sl), cv2.INTER_LINEAR), 0, 1)
def body_hits(scale_1080, f, dx):
    m = cv2.resize(bP[f].astype(np.uint8), (int(1920 * scale_1080), int(1080 * scale_1080)), interpolation=cv2.INTER_NEAREST)
    o = np.zeros((OH, OW), np.uint8); y0 = LAY['body_y0']; h = min(m.shape[0], OH - y0); x0, x1 = max(dx, 0), min(dx + m.shape[1], OW)
    if x1 > x0: o[y0:y0 + h, x0:x1] = m[:h, x0 - dx:x1 - dx]
    return int((o.astype(bool) & (kz_of(sfa + f) > 0)).sum())
BODY_S4 = 0.60          # v8: body slightly smaller (0.675 -> 0.60 of 4K, still ONE resample from 4K) ...
DRIFT_CAP = 40          # ... plus a slow rightward drift <=40 px only on the lean frames; any back-of-skull remainder is masked out of the zone
sb_ = 2 * BODY_S4
# verse: ONE body lock per slot (re-lock only at the slot cuts), from the slot's full-length proxy (same for any render window)
LOCK_F = f'{VD}/body_lock.json'; BLOCK = json.load(open(LOCK_F)) if os.path.exists(LOCK_F) else {}
def slot_lock(sl):
    if sl['id'] in BLOCK: return BLOCK[sl['id']]
    pp = proxy_alpha('body_v2', sl['sf0'], sl['sf1'] - sl['sf0'] + 1)
    xm_ = [np.where(m_[:190].any(0))[0].max() * 2 * sb_ for m_ in pp if m_[:190].any()]
    BLOCK[sl['id']] = int(round(1880 - max(xm_))); json.dump(BLOCK, open(LOCK_F, 'w'), indent=1); return BLOCK[sl['id']]
# verse v1 final: per-slot locks (as tested); each lock change is EASED (smoothstep) instead of a hard hop.
# The ease sits inside whichever slot has the LARGER lock (any dx <= a slot's own lock keeps his head inside the frame there):
# switch cuts: 8 frames adjacent to the cut (inside the switch pulse); plain cuts (no pulse): 24 frames, a slow reframe.
SWC_ = [b_['sf0'] for a_, b_ in zip(SLOTS[:-1], SLOTS[1:]) if a_['pos'] != b_['pos'] or a_['shot'].split(' ')[0] != b_['shot'].split(' ')[0]]
EASE_SW, EASE_PLAIN = 8, 24
EASES = []
for a_, b_ in zip(SLOTS[:-1], SLOTS[1:]):
    la, lb = slot_lock(a_), slot_lock(b_); c_ = b_['sf0']; n_ = EASE_SW if c_ in SWC_ else EASE_PLAIN
    e0 = c_ - n_ if la > lb else c_                      # [e0, e0+n_): ease frames
    EASES.append((e0, n_, la, lb))
def lock_eased(sf_):
    v_ = float(slot_lock(slot_of(sf_)))
    for e0, n_, la, lb in EASES:
        if e0 <= sf_ < e0 + n_: v_ = la + (lb - la) * float(smoothstep((sf_ - e0 + 1.0) / (n_ + 1.0)))
    return v_
LOCKS = np.array([lock_eased(sfa + f) for f in range(nlay)])
if os.environ.get('PROBE'):
    KS = {}
    def ks_of(sf_):
        if sf_ not in KS: KS[sf_] = hatface_zone(sf_, 60, True) > 0
        return KS[sf_]
    def hits_s(f, dx):
        m = cv2.resize(bP[f].astype(np.uint8), (int(1920 * sb_), int(1080 * sb_)), interpolation=cv2.INTER_NEAREST)
        o = np.zeros((OH, OW), np.uint8); y0 = LAY['body_y0']; h = min(m.shape[0], OH - y0); x0, x1 = max(dx, 0), min(dx + m.shape[1], OW)
        if x1 > x0: o[y0:y0 + h, x0:x1] = m[:h, x0 - dx:x1 - dx]
        return int((o.astype(bool) & ks_of(sfa + f)).sum())
    res = {int(k): v for k, v in json.load(open(os.environ['PROBE']))['need_abs'].items()} if os.path.exists(os.environ['PROBE']) else {}
    for f in range(nlay):
        if sfa + f in res: continue
        sf_ = sfa + f
        if not ks_of(sf_).any(): res[sf_] = None; KS.clear(); continue
        lo, hi = -300, 1100
        if hits_s(f, lo) == 0: res[sf_] = lo
        else:
            while hi - lo > 4:
                mid = (lo + hi) // 2
                if hits_s(f, mid) == 0: hi = mid
                else: lo = mid
            res[sf_] = hi
        KS.clear()
        if f % 100 == 0: print('probe', sf_, res[sf_], flush=True)
    HM = {sfa + f: (float(np.where(bP[f][:190].any(0))[0].max() * 2 * sb_) if bP[f][:190].any() else None) for f in range(nlay)}
    json.dump(dict(need_abs=res, headmax=HM, locks=BLOCK, lock_v1={sfa + f: float(LOCKS[f]) for f in range(nlay)}), open(os.environ['PROBE'], 'w'))
    sys.exit(0)
# v1b Director 1: right-body PLACEMENT from the trench figure's spot: per frame, the smallest dx whose body clears the figure's hat+face+SHOULDERS
# by >=60 px (precomputed zone search, s07fix/probe_need.json), never left of the v1 slot lock, never pushing his head past the frame edge (x<=1920);
# smoothed inside each slot (max-filter 31 + gaussian 8); at every cut whose incoming slot has the figure the ease to the new spot runs over the
# 8 frames BEFORE the cut (done by the cut); departures (figure leaves) ease over the first 8 frames after the cut.
BP_F = os.environ.get('BODYPLACE')
if BP_F:
    PB = json.load(open(BP_F)); NEED_ = {int(k): v for k, v in PB['need_abs'].items()}; HM_ = {int(k): v for k, v in PB['headmax'].items()}
    allsf = range(VSF0, 4981); DXP = {}
    for sl_ in SLOTS:
        fr_ = list(range(sl_['sf0'], sl_['sf1'] + 1)); lk = float(slot_lock(sl_))
        lim = np.array([1920.0 - (HM_.get(f) if HM_.get(f) is not None else 1880.0 - lk) for f in fr_])
        T = np.array([lk if NEED_.get(f) is None else max(lk, NEED_[f] + 12) for f in fr_])   # +12 px: 540p proxy vs final soft edge
        G = gaussian_filter1d(maximum_filter1d(T, 31, mode='nearest'), 8, mode='nearest')
        Ls = gaussian_filter1d(minimum_filter1d(lim, 31, mode='nearest'), 8, mode='nearest')
        D = np.maximum(np.minimum(G, Ls), lk)
        for f, v in zip(fr_, D): DXP[f] = float(v)
    BP_EASES = []
    for a_, b_ in zip(SLOTS[:-1], SLOTS[1:]):
        c_ = b_['sf0']; arrive = b_.get('figure', True)
        e0 = c_ - 8 if arrive else c_
        va, vb = DXP[e0 - 1], DXP[e0 + 8]
        for k in range(8): DXP[e0 + k] = va + (vb - va) * float(smoothstep((k + 1.0) / 9.0))
        BP_EASES.append(dict(cut=c_, frames=[e0, e0 + 7], frm=round(va), to=round(vb), before_cut=arrive))
    LOCKS = np.array([DXP.get(sfa + f, LOCKS[f]) for f in range(nlay)])
dx_ = int(LOCKS[min(max(A.sf0 - sfa, 0), nlay - 1)])
need = np.zeros(nlay, np.float32)
for f in (range(0) if BP_F else range(nlay)):
    need[f] = next((d for d in range(0, DRIFT_CAP + 1, 10) if body_hits(sb_, f, int(LOCKS[f]) + d) == 0), DRIFT_CAP)
DRIFT = np.clip(gaussian_filter1d(maximum_filter1d(need, 17), 4), 0, DRIFT_CAP)
if BP_F: DRIFT = np.zeros(nlay, np.float32)   # v1b: placement replaces the capped drift
SCALE_LOG = dict(body_s4=BODY_S4, locks_by_slot=BLOCK, drift_max=round(float(DRIFT.max()), 1), drift_frames=int((DRIFT > 0.5).sum()),
                 residual_px=[(sfa + f, body_hits(sb_, f, int(LOCKS[f]) + int(round(DRIFT[f])))) for f in range(nlay) if A.sf0 <= sfa + f < A.sf0 + A.nf and body_hits(sb_, f, int(LOCKS[f]) + int(round(DRIFT[f])))])
s4 = BODY_S4
LAY['body_scale_of_4K'] = s4; LAY['body_scale_1080u'] = 2 * s4; sb = 2 * s4
print('v8 body scale search', SCALE_LOG, flush=True)
if BP_F: CHK_BP = dict(placement='v1b Director 1', eases=BP_EASES)
else: CHK_BP = {}
fr = []
for f in range(nlay):
    m = bP[f][:190]; cols = np.where(m.any(0))[0]
    fr.append(V6['body_front_target_x'] - cols.max() * 2 * sb if len(cols) else np.nan)
fr = np.array(fr); ok = ~np.isnan(fr); fr = np.interp(np.arange(nlay), np.where(ok)[0], fr[ok]); fr = gaussian_filter1d(fr, 10, mode='nearest')
XMAXB = np.array([(np.where(bP[f][:190].any(0))[0].max() * 2 * sb if bP[f][:190].any() else np.nan) for f in range(nlay)])
DXB_LOCK = int(round(1880 - np.nanmax(XMAXB)))     # v7: ONE fixed body position for the whole window (drift 0 px); his own motion stays inside the frame
del hP, bP   # v1e_p: ~2 GB on a full window; not used after this point
def dxb_of(sf): f_ = int(np.clip(sf - sfa, 0, nlay - 1)); return int(LOCKS[f_]) + int(round(DRIFT[f_]))   # v8: lock + capped drift (<=40 px) only where his lean nears the hat
BRIGHT_SHIFT = (430, -40)
THIN_AMT = 0.68     # v9: left forehead/eye-surround face opacity x0.32 (eyes/nose cores held)
# v1d (Fendi): right full-body silhouette FULLY transparent (storm through), only a thin outline; v9 torso brightening dropped;
# left head more transparent overall in every frame. Geometry (mattes, gates, memories regions, clearance) unchanged from v1c.
BODY_FILL = 0.0        # right body/face fill alpha multiplier (v1c 1.0)
BODY_LINE_OP = 0.55    # right-body outline opacity, whole front/top profile + shoulders/chest (v1c: profile 0.35*rim_body, chest 0.36)
BODY_LINE_SIG = 1.2    # outline = edge of the body matte blurred sigma 1.2 px (~3 px line); chest no longer widened (v1c gblur 1.6)
HEAD_OP = 0.62         # left head: every pixel's alpha x0.62 (v1c 1.0)
HEAD_CORE_OP = 0.75    # left head eye/nose cores: alpha x0.75 (so the eyes still read)
# v1e (Fendi): right figure = neck down + the ring AROUND the eyes + back of the head transparent; the eyes themselves, the nose below the eyes and the
# beard/mouth/chin stay visible (v1c face pixels and alpha, no redraw). Feature positions: YuNet landmarks of the right head measured on the v1c render
# (v1e_proof/right_face_landmarks.json; same right-body placement), +-1 frame; profile frames without a detection use v1c's own PRB eye/nose spots.
R_EYE_OP, R_NOSE_OP, R_BEARD_OP = 0.95, 0.95, 0.85      # alpha multipliers of the v1c right-head alpha inside each feature mask
R_FEATHER = 6.0
R_FRONTAL_MIN = 0.30                                    # YuNet landmarks only when frontal score >= this (else contour landmarks)                                        # px gaussian feather of the feature masks
RFL = {int(k): v for k, v in json.load(open(os.environ.get('V1E_LMK', f'{HERE}/renders/verse_v9look_v1/v1e_proof/right_face_landmarks.json'))).items()}
TORSO_L = 0.25      # v9: torso scene target luma (street mean ~0.27-0.29)
MEM_L_BASE, MEM_L_PEAK = 0.18, 0.78   # v9 left-head memory opacity: faint between beats, strong on the flash   # torso blocks sample the lit wet street / street lights right of the figure (x~1050-1500, y~560-1040)
# trench figure: RVM matte of the S07u plate (matting only), same geometry as the plate

def hash01(qx, qy, s):
    v = np.sin(qx * 12.9898 + qy * 78.233 + s * 37.719) * 43758.5453; return (v - np.floor(v)).astype(np.float32)
def mosaic(img, b):
    sm = cv2.resize(img, (OW // b, OH // b), interpolation=cv2.INTER_AREA); return cv2.resize(sm, (OW // b * b, OH // b * b), interpolation=cv2.INTER_NEAREST)
def mosaic_full(img, b):
    m = mosaic(img, b); o = img.copy(); o[:m.shape[0], :m.shape[1]] = m; return o
FD = np.array([np.cos(np.deg2rad(V6['flow_deg'])), np.sin(np.deg2rad(V6['flow_deg']))], np.float32)
# fixed-point scene visibility (black at left / top / right; dissolve+pixel band between head and centre; pixelation under the figure; some on the right)
Vb = np.clip(1.6 * np.exp(-0.5 * ((XX - V6['band_cx']) / V6['band_sx']) ** 2), 0, 1) * smoothstep((YY - V6['top_black_px']) / 260)
_r6 = np.random.default_rng(6060)
def _sm(sig, seed):
    r_ = np.random.default_rng(seed); n = gblur(r_.standard_normal((OH, OW)).astype(np.float32), sig); return (n / (n.std() + 1e-6)).astype(np.float32)
PH_H = _sm(38, 61); PH_P = (0.5 + 0.5 * np.tanh(_sm(55, 62))).astype(np.float32); PH_T = (0.9 + 0.8 * (0.5 + 0.5 * np.tanh(_sm(70, 63)))).astype(np.float32)
BEAT = 60.0 / 132.0; RFIG = np.hypot(XX - 930, YY - 540).astype(np.float32)
DROP_P = 16 * (60.0 / 132.0)   # verse: the screensaver dropout cycles every 4 bars (7.27 s), subtle -> extreme -> back; the 181.30 peak (swell) is one of them
def dropout_env(t):
    dt_ = ((t - 181.30 + DROP_P / 2) % DROP_P) - DROP_P / 2
    return float(0.14 + 0.62 * np.exp(-(dt_ / 0.42) ** 2) + 0.10 * (0.5 - 0.5 * np.cos(2 * np.pi * dt_ / DROP_P)))   # 0 extra at the peaks (S07 swell = v9)
Vb = Vb * (1 - 0.55 * smoothstep((YY - 900) / 150))
WPX = np.clip(np.maximum(1 - smoothstep((Vb - 0.45) / 0.35), smoothstep((YY - 860) / 120) * (Vb > 0.05)), 0, 1).astype(np.float32)
def face_grade(c):
    """lift-free cool of his face shadows toward the storm blue (multiplicative only)."""
    L = (c @ LW)[..., None]; ws = 1 - smoothstep(L / 0.40)
    return np.clip(c * (1 + ws * np.array([-0.12, -0.03, 0.10], np.float32)), 0, 1)
LAST = {}
def silhouette_layer(rgb, al_e, S, Spx, front_left, t, mx, my, face_rows=None, protect=None, thin=None, scene=None):
    """P&L style: real face pixels in front (eyes/nose always held) -> storm scene behind, broken by pixel blocks (no straight seam)."""
    m = al_e > 0.5; xl, _ = row_ext(m, 'min'); xr, _ = row_ext(m, 'max'); xl = xl[:, None]; xr = xr[:, None]; depth = np.maximum(xr - xl, 1)
    qx = np.floor((XX - mx) / B); qy = np.floor((YY + 0.5 * my) / B)
    bn = 0.6 * hash01(qx, qy, 1 if front_left else 2) + 0.4 * np.clip(0.5 + 0.25 * samp_wrap(NT[1], qx * B, qy * B, 1.0), 0, 1)
    bs = hash01(np.floor(XX / B), np.floor(YY / B), 11 if front_left else 12)          # static seam jitter per block
    if front_left:
        u = (XX - xl) / depth                                                         # 0 front -> 1 back
        tu = (u - 0.38) / 0.14
        al_use = al_e
    else:
        dpx = xr - XX; neck = face_rows; u = np.clip(dpx / depth, 0, 1)
        tu = (dpx - 150) / 120 + smoothstep((YY - (neck - 40)) / 50) * 9
        ub = smoothstep((u - 0.50) / 0.30) * (1 - smoothstep((YY - neck) / 80))      # back of the body's skull: feathered edge (no hard glow)
        al_use = al_e * (1 - ub) + gblur(al_e, 7.0) * ub
    wS = 1 - smoothstep(tu)                                                           # smooth front->back weight
    wF = 1 - smoothstep(tu + 1.6 * (bs - 0.5))                                        # blocky break from the cheekbone back
    if protect is not None: wF = np.maximum(wF, protect); wS = np.maximum(wS, protect)
    wF = (gblur(wF.astype(np.float32), 0.8) * al_use).astype(np.float32)
    if thin is not None:    # v9 (Fendi): forehead + around the eyes more transparent -> opacity change of his real face layer only (no redraw/sharpen)
        LAST['wF0'] = wF.copy(); wF = (wF * (1 - thin)).astype(np.float32)
    Lf = rgb @ LW; flo = gblur(Lf * m, 45) / np.maximum(gblur(m.astype(np.float32), 45), 1e-3)
    med = float(np.median(flo[m])) if m.any() else 0.3
    shade = np.clip(flo / max(med, 1e-3), 0.55, 1.35) ** 0.45
    fmid = gblur(Lf, 1.5) - gblur(Lf, 22)
    Ssrc = S if scene is None else scene
    scene_in = np.clip(Ssrc * shade[..., None] + 0.35 * fmid[..., None] * m[..., None] * (1 if thin is None else (1 - 0.6 * thin[..., None])), 0, 1)
    colmix = face_grade(rgb) * wF[..., None] + scene_in * (1 - wF[..., None])
    tr = np.clip(4 * wS * (1 - wS) * 1.4, 0, 1) * (1 - (protect if protect is not None else 0))
    if thin is not None: tr = np.maximum(tr, 0.45 * thin * (1 - (protect if protect is not None else 0)))   # break-up shows through the thinned zone
    col = colmix * (1 - tr[..., None]) + mosaic_full(colmix, B) * tr[..., None]       # pixel blocks in the face->scene band
    if front_left:
        dz = smoothstep((u - 0.62) / 0.38)
        keep = smoothstep((bn + 0.12 - dz) / 0.10) * (1 - wF) + wF
        A = al_use * keep
    else:   # body: shoulders/torso/bottom break into PIXELATED RAIN, not black
        dz = np.maximum(smoothstep((u - 0.55) / 0.45) * smoothstep((YY - 300) / 200), smoothstep((YY - 760) / 260) * 0.9)
        keep = smoothstep((bn + 0.12 - dz) / 0.10) * (1 - wF) + wF
        col = col * keep[..., None] + mosaic_full(Ssrc, B) * (1 - keep[..., None])   # v8: pixelated rain blocks sampled from the bright street/light area of the plate
        A = al_use * (keep + (1 - keep) * 0.9)
    A = np.where(A < 0.05, 0, A).astype(np.float32)
    dis = al_use * (1 - keep) * (1 - wF)
    L = V6['spray_px'] * hash01(qx, qy, 5 if front_left else 6) * (0.5 + 0.5 * swell(t) + 0.3)
    sgn = 1.0 if front_left else -1.0
    sx = (XX - sgn * L * FD[0]).astype(np.float32); sy = (YY - sgn * L * FD[1]).astype(np.float32)
    srcl = np.dstack([mosaic_full(scene_in * dis[..., None], B), mosaic_full(dis, B)[..., None]]).astype(np.float32)
    sp = cv2.remap(srcl, sx, sy, cv2.INTER_NEAREST, borderMode=cv2.BORDER_CONSTANT)
    spA = sp[..., 3] * (1 - hash01(qx, qy, 9) * 0.6) * (1 - A)
    spC = sp[..., :3] / np.maximum(sp[..., 3:4], 1e-3)
    return col, A, wF, keep, spC, np.clip(spA, 0, 1).astype(np.float32), xl, xr, depth
# ---------- Allen photos (real photos, read-only crops from animator/crops), flashed INSIDE the heads on the beat
AI_DIR = f'{HERE}/allen_imagine'
MAN = json.load(open(f'{AI_DIR}/manifest.json'))
ALLEN_NAMES = [it['name'] for it in MAN['items'] if it['comp_status'] == 'approved_v7']          # only cleared crops in the comp
def memory_grade(im):
    """double-exposure look: rolloff of whites (no white walls/halo), desat, tint toward the scene blue."""
    L = (im @ LW)[..., None]; Ln = np.where(L > 0.45, 0.45 + (L - 0.45) * 0.25, L)
    im = im * (Ln / np.maximum(L, 1e-4)); L = (im @ LW)[..., None]
    im = L + 0.70 * (im - L)
    return np.clip(im * np.array([0.82, 0.93, 1.10], np.float32), 0, 1).astype(np.float32)
class Memory:
    def __init__(self, name):
        self.name = name; clip = f'{AI_DIR}/clips/{name}.mp4'; self.is_clip = os.path.exists(clip); self.frames = []; self.src = clip if self.is_clip else f'{AI_DIR}/src/{name}.png'
        cf = f'{VD}/_memcache/{name}.npy'
        if self.is_clip and os.path.exists(cf): self.frames = np.load(cf, mmap_mode='r'); return
        if self.is_clip:
            raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', clip, '-vf', 'fps=24,crop=min(iw\\,ih):min(iw\\,ih),scale=640:640:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
            fr_ = np.frombuffer(raw, np.uint8).reshape(-1, 640, 640, 3)
            self.frames = [(memory_grade(redguard(f_.astype(np.float32) / 255)) * 255 + 0.5).astype(np.uint8) for f_ in fr_]   # uint8 cache (RAM)
            os.makedirs(f'{VD}/_memcache', exist_ok=True); tmp_ = f'{cf}.{os.getpid()}.tmp.npy'; np.save(tmp_, np.stack(self.frames)); os.replace(tmp_, cf); self.frames = np.load(cf, mmap_mode='r')
        else:
            im = cv2.cvtColor(cv2.imread(self.src), cv2.COLOR_BGR2RGB).astype(np.float32) / 255
            self.frames = [(memory_grade(redguard(im)) * 255 + 0.5).astype(np.uint8)]
    def at(self, tc):   # clip: slow-motion 0.5x retime on our side, looped; still: single frame (push-in done in the layer)
        f_ = self.frames[0] if not self.is_clip else self.frames[int(tc * 24 * 0.5) % len(self.frames)]
        return f_.astype(np.float32) / 255
MEMS = [Memory(n) for n in ALLEN_NAMES]
MEM_OP = 0.50   # see-through double exposure (40-60%)
def allen_env(t):
    k = int(np.floor((t - 181.172) / BEAT)); b = 181.172 + k * BEAT; dt = t - b
    return k, float(smoothstep(dt / 0.08) * (1 - smoothstep((dt - 0.22) / 0.15)))
def allen_layer(region, idx, dt_zoom, t, seed):
    """memory inside a head: shape = the region (no rectangle), edges broken into the same pixel blocks."""
    a = np.zeros((OH, OW), np.float32); c = np.zeros((OH, OW, 3), np.float32)
    ys, xs = np.where(region > 0.05)
    if len(ys) < 500: return c, a, ''
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1; w, h = x1 - x0, y1 - y0
    mem = MEMS[idx % len(MEMS)]; im = mem.at(t - 180.0 + 0.7 * idx)
    z = 1.0 + (0.10 * dt_zoom if not mem.is_clip else 0.03 * dt_zoom); sd = int(max(w, h) * z)
    big = cv2.resize(im, (sd, sd), interpolation=cv2.INTER_AREA if sd < im.shape[0] else cv2.INTER_LINEAR)
    ox, oy = (sd - w) // 2, (sd - h) // 3
    c[y0:y1, x0:x1] = big[oy:oy + h, ox:ox + w]
    qb = hash01(np.floor(XX / B), np.floor(YY / B), seed)
    a = smoothstep((region - 0.55 * qb) / 0.35).astype(np.float32) * region       # blocky feathered edge into the pixel break-up
    return c, a, os.path.basename(mem.src)
def redfix(c, w):
    """colour-only: saturated red/magenta spill on his skin -> local skin chroma, luma kept."""
    hsv = cv2.cvtColor(np.clip(c, 0, 1).astype(np.float32), cv2.COLOR_RGB2HSV); h, s = hsv[..., 0], hsv[..., 1]
    rr = (((h < 12) | (h > 320)) & (s > 0.40)).astype(np.float32) * w
    if rr.max() <= 0: return c
    L = (c @ LW)[..., None]; ch = c - L; okm = (w > 0.5) & (rr < 0.05)
    ref = gblur(ch * okm[..., None], 20) / np.maximum(gblur(okm.astype(np.float32), 20), 1e-3)[..., None]
    rr = gblur(rr, 1.0)[..., None]
    return np.clip(L + ch * (1 - rr) + ref * rr, 0, 1)
def edge_line(a, s):
    g = gblur(a, s); gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3); gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)
    return np.clip(np.sqrt(gx * gx + gy * gy) * 1.6 * s, 0, 1), gx, gy

stills = set(int(s) for s in A.stills.split(',') if s)
rh = Reader('head', A.sf0); rb = Reader('body_v2', A.sf0)
enc = None if A.state_only else subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{OW}x{OH}', '-r', str(FPS), '-i', '-',
                        *([] if os.environ.get('ENC_NOAUDIO') else ['-ss', f'{A.sf0 / 24:.6f}', '-t', f'{A.nf / 24:.6f}', '-i', WAV]), '-map', '0:v', *([] if os.environ.get('ENC_NOAUDIO') else ['-map', '1:a']),
                        *(['-c:v', 'libx264', '-preset', 'slow', '-qp', '0', '-pix_fmt', 'yuv420p', '-x264-params', 'keyint=24'] if os.environ.get('ENC_LOSSLESS') else ['-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-x264-params', 'keyint=24']),   # v1b: lossless intermediate for splicing (same rgb->yuv420p path)
                        '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
                        *([] if os.environ.get('ENC_NOAUDIO') else ['-c:a', 'aac', '-b:a', '320k', '-ar', '48000']), '-movflags', '+faststart', A.out], stdin=subprocess.PIPE)
# ---- position switches (slot cuts where the trench figure changes place / appears / leaves): handled ON the cut frame, song clock untouched
def fig_x(sl):
    if not sl.get('figure', True): return None
    return FRAMING_OUT.get(sl['id'])
FRAMING_OUT = {}
for sl_ in SLOTS:
    if sl_['id'] == 'S07': FRAMING_OUT['S07'] = 940.0
    elif sl_.get('figure', True) and os.path.exists(f"{VD}/_plates/{sl_['id']}.done"): FRAMING_OUT[sl_['id']] = framing_of(sl_).get('fig_out_cx')
SWITCHES = []
for a_, b_ in zip(SLOTS[:-1], SLOTS[1:]):
    if a_['pos'] != b_['pos'] or a_['shot'].split(' ')[0] != b_['shot'].split(' ')[0]:
        SWITCHES.append(dict(cut_sf=b_['sf0'], t=round(b_['sf0'] / 24, 3), frm=a_['id'], to=b_['id'], pos=[a_['pos'], b_['pos']]))
SW_HALF = 8          # pulse: 8 frames either side of the cut (0.33 s)
SW_FIG = 0           # figure block break-up: last 3 frames before / first 3 after the cut (never gone; <=6 frames touched)
def switch_at(sf):
    for w in SWITCHES:
        if abs(sf - w['cut_sf']) <= SW_HALF + 4: return w
    return None
def sweep_x(w, sf):
    xa = FRAMING_OUT.get(w['frm']); xb = FRAMING_OUT.get(w['to'])
    xa = 930.0 if xa is None else xa; xb = 930.0 if xb is None else xb
    u = smoothstep((sf - (w['cut_sf'] - SW_HALF)) / (2.0 * SW_HALF)); return xa + (xb - xa) * u, xa, xb
BCZ = np.zeros((OH, OW), np.float32); BCZ[850:1040, 1140:1540] = 1; BCZ = np.clip(gblur(BCZ, 30) * 1.3, 0, 1); BC_CAP = 0.13
CHK = dict(body_placement=CHK_BP, per_frame=[], slots=SLOTS, switches=SWITCHES, framing=FRAMING, layout=LAY, plate=PLATE, v6=V6, v9=dict(thin_amt=THIN_AMT, torso_target_luma=TORSO_L, mem_left_base_peak=[MEM_L_BASE, MEM_L_PEAK], bottom_centre_cap=BC_CAP), v8=dict(body_scale_search=SCALE_LOG, mem_opacity=MEM_OP, mem_names=ALLEN_NAMES, mem_clips=[m.name for m in MEMS if m.is_clip], bright_shift=BRIGHT_SHIFT))
mx = float(sum(vx_of(k / 24.0) for k in range(VSF0, A.sf0))) / FPS; my = float(sum(vy_of(k / 24.0) for k in range(VSF0, A.sf0))) / FPS; NOSEH = None; NOSEB = None; HAE = None; BAE = None; prev_ba = None; SPD = None
STATE_AT = set(int(s) for s in A.state_at.split(',') if s)
def save_state(sf_):   # recurrent state BEFORE frame sf_ is processed (exact float32/float64 values)
    d_ = dict(sf=np.int64(sf_), mx=np.float64(mx), my=np.float64(my))
    for nm_, v_ in (('HAE', HAE), ('BAE', BAE), ('prev_ba', prev_ba), ('SPD', SPD)):
        if v_ is not None: d_[nm_] = v_
    for nm_, v_ in (('NOSEH', NOSEH), ('NOSEB', NOSEB)):
        if v_ is not None: d_[nm_] = np.array(v_, np.float64)
    tmp_ = f'{A.state_dir}/state_{sf_}.tmp.npz'; np.savez(tmp_, **d_); os.replace(tmp_, f'{A.state_dir}/state_{sf_}.npz')
if A.state_load:
    S_ = np.load(A.state_load); assert int(S_['sf']) == A.sf0, f"snapshot is for sf{int(S_['sf'])}, chunk starts at sf{A.sf0}"
    mx, my = float(S_['mx']), float(S_['my'])
    HAE = S_['HAE'].copy() if 'HAE' in S_ else None; BAE = S_['BAE'].copy() if 'BAE' in S_ else None
    prev_ba = S_['prev_ba'].copy() if 'prev_ba' in S_ else None; SPD = S_['SPD'].copy() if 'SPD' in S_ else None
    NOSEH = tuple(float(x_) for x_ in S_['NOSEH']) if 'NOSEH' in S_ else None; NOSEB = tuple(float(x_) for x_ in S_['NOSEB']) if 'NOSEB' in S_ else None
    print('state loaded', A.state_load, flush=True)
MD5F = open(A.md5log, 'w') if A.md5log else None
nrun = A.nf if A.stop is None else min(A.nf, A.stop); t0w = time.time()
for f in range(nrun):
    sf = A.sf0 + f; t = sf / 24.0
    if sf in STATE_AT and A.state_dir: save_state(sf)
    hrgb, hal = rh.read(); brgb0, bal0 = rb.read()
    bal0 = body_matte(brgb0, bal0)
    dxb = dxb_of(sf); brgb, ba = place_body(brgb0, bal0, dxb); ba0_ = ba.copy()
    cap = np.zeros_like(ba); y0b = LAY['body_y0']; capinfo = None
    if (bal0[0] > 0.5).sum() > 4:
        pts = []
        for yy in range(y0b + 4, y0b + 150, 3):
            r_ = np.where(ba[yy] > 0.5)[0]
            if len(r_) > 4: pts += [(r_.min(), yy), (r_.max(), yy)]
        if len(pts) > 12:
            P_ = np.array(pts, np.float64); Am = np.c_[2 * P_[:, 0], 2 * P_[:, 1], np.ones(len(P_))]; bm = (P_ ** 2).sum(1)
            cxc, cyc, c_ = np.linalg.lstsq(Am, bm, rcond=None)[0]; rc = np.sqrt(max(c_ + cxc ** 2 + cyc ** 2, 1))
            if 20 < rc < 400:
                dist = np.hypot(XX - cxc, YY - cyc)
                cap = (smoothstep((rc - dist) / 12.0) * (1 - smoothstep((YY - (y0b - 2)) / 18))).astype(np.float32); capinfo = (round(cxc), round(cyc), round(rc))
    ba = np.maximum(ba, gblur(cap, 4.0))
    mx += vx_of(t) / FPS; my += vy_of(t) / FPS
    NM = mist_noise(t, mx, my)
    hal_s = gblur(hal, 1.2); HAE = hal_s if HAE is None else 0.5 * hal_s + 0.5 * HAE
    BAE = ba if BAE is None else 0.55 * ba + 0.45 * BAE
    if prev_ba is not None:
        sp_ = gblur(np.abs(ba - prev_ba), 8.0); spd_ = gblur(smoothstep((sp_ - 0.02) / 0.12).astype(np.float32), 16.0)
        SPD = spd_ if SPD is None else np.maximum(spd_, 0.7 * SPD)
    prev_ba = ba; spd = SPD if SPD is not None else np.zeros_like(ba)
    BAEm = (1 - spd) * gblur(BAE, 1.0) + spd * gblur(BAE, 6.0)        # motion-softened body matte (arm swing soft, never a plank)
    mH = HAE > 0.5; mB = BAEm > 0.5
    if A.state_only:   # same statements as the full frame (NOSEH / NOSEB trackers); nothing else carries over between frames
        face_rows_b = LAY['body_y0'] + 430 * sb
        rowsH = np.arange(OH); xlr = np.where(mH.any(1), mH.argmax(1), OW).astype(np.float32); band = (rowsH > 585) & (rowsH < 720)
        ny_ = int(rowsH[band][np.argmin(xlr[band])]); nx_ = float(xlr[ny_])
        NOSEH = (nx_, ny_) if NOSEH is None else (0.7 * NOSEH[0] + 0.3 * nx_, 0.7 * NOSEH[1] + 0.3 * ny_)
        xrr = np.where(mB.any(1), OW - 1 - mB[:, ::-1].argmax(1), -1).astype(np.float32); bandb = (rowsH > LAY['body_y0'] + 150) & (rowsH < face_rows_b - 80) & (xrr > 0)
        if bandb.any():
            nyb_ = int(rowsH[bandb][np.argmax(xrr[bandb])]); nxb_ = float(xrr[nyb_])
            NOSEB = (nxb_, nyb_) if NOSEB is None else (0.7 * NOSEB[0] + 0.3 * nxb_, 0.7 * NOSEB[1] + 0.3 * nyb_)
        if f % 24 == 0: print(f'state f{f} sf{sf} {time.time() - t0w:.0f}s', flush=True)
        continue
    # mist geometry (v4/v5)
    xl, hasH = row_ext(mH, 'min'); XHr, _ = row_ext(mH, 'max')
    Xback = np.minimum(XHr, clip_x(np.arange(OH, dtype=np.float32)) + 40)[:, None]
    A_h = (gblur(HAE, 12.0) * (1 - smoothstep((XX - (Xback - 250) + 55 * NM) / 210))).astype(np.float32)
    A_b = ((1 - spd) * gblur(BAE, 10.0) + spd * gblur(BAE, 28.0)).astype(np.float32)
    # ---------------- storm plate (ONE plate, ONE grade), the scene
    st, psrc = storm_frame(sf); st = redguard(st); SL = slot_of(sf)
    Fa = trench_alpha_sf(sf); Fa = np.clip(gblur(Fa, 0.8), 0, 1)
    if SL['id'] == 'S07': FIGMW = FIGMW_S07
    else: set_figmw(Fa)
    S = grade(st)
    SW = switch_at(sf); swp = 0.0
    if SW is not None:
        swp = float(np.exp(-((sf - SW['cut_sf'] + 0.5) / (SW_HALF * 0.6)) ** 2)); xs_, xa_, xb_ = sweep_x(SW, sf)
        dcut = sf - SW['cut_sf']                                     # -3..-1 outgoing, 0..2 incoming
        if -SW_FIG <= dcut < SW_FIG and Fa.max() > 0.5:
            kk = (-dcut) / (SW_FIG + 1.0) if dcut < 0 else (SW_FIG - dcut) / (SW_FIG + 1.0)   # fraction of the figure's blocks in flight
            qb_ = hash01(np.floor(XX / B), np.floor(YY / B), 77)
            fly = (qb_ < kk).astype(np.float32)
            FaM = mosaic_full(Fa, B); Sfig = mosaic_full(S * Fa[..., None], B)
            shift = (xb_ - xa_) * (0.35 * kk if dcut < 0 else -0.35 * kk)          # blocks carried toward the new place (out) / arriving from the old place (in)
            M_ = np.float32([[1, 0, shift], [0, 1, -12 * kk]])
            FLY_A = cv2.warpAffine(FaM * fly, M_, (OW, OH)) * 0.85; FLY_C = cv2.warpAffine(Sfig * fly[..., None], M_, (OW, OH))
            Fa = Fa * (1 - fly)
        else: FLY_A = None
    else: FLY_A = None
    Spx = mosaic_full(S, B)
    qx = np.floor((XX - 0.6 * mx) / B); qy = np.floor((YY + 0.3 * my) / B)
    bnb = 0.55 * hash01(qx, qy, 3) + 0.45 * np.clip(0.5 + 0.25 * samp_wrap(NT[0], qx * B, qy * B, 1.0), 0, 1)
    # phase-out / phase-in (UFO-style): seeded smooth patches, each with its own phase; global dropout envelope peaks just after the 181.172 push
    d_t = max(dropout_env(t), 0.14 + 0.66 * swp)
    tt = t - 180.0                                                    # pulsing 'screensaver' plasma: 3 travelling wavefronts locked to 132 BPM (beat 0.4545 s)
    w1 = np.sin(2 * np.pi * (XX / 900 + 0.3 * YY / 900 - tt / (4 * BEAT)))
    w2 = np.sin(2 * np.pi * (-0.4 * XX / 700 + YY / 700 - tt / (2 * BEAT)) + 1.3)
    w3 = np.sin(2 * np.pi * (RFIG / 650 - tt / (4 * BEAT)) + 0.7)
    lvl = np.clip(0.5 + 0.5 * (w1 + w2 + w3) / 3 * 1.35 + 0.10 * PH_H, 0, 1)
    if swp > 0.01: lvl = np.clip(lvl - 0.45 * swp * np.exp(-0.5 * ((XX - xs_) / 230) ** 2), 0, 1)   # switch: the break-up wave travels with him from the old place to the new   # wave level; OUT where lvl < d_t (uneven via the slow noise term)
    outp = smoothstep((d_t - lvl) / 0.14)                             # smooth temporal envelope per patch
    vb_ = hash01(qx, qy, 4)
    on_blk = smoothstep(((1 - outp) - 0.9 * vb_) / 0.10)              # block breakup while a patch is phasing
    trans = np.clip(4 * outp * (1 - outp), 0, 1)                      # pixelation strongest mid-phase
    V = Vb * (0.62 + 0.38 * on_blk)                                    # v7: never black mid-frame; out-phase blocks keep storm colour, dimmed
    Wmix = np.clip(np.maximum.reduce([WPX * 0.6, trans, outp * 0.9]), 0, 1)
    bg = (S * (1 - Wmix[..., None]) + Spx * Wmix[..., None]) * V[..., None]
    # ---------------- silhouettes
    hrgb_c = redfix(hrgb, (HAE > 0.3).astype(np.float32)); brgb_c = redfix(brgb, (ba > 0.3).astype(np.float32))
    face_rows_b = LAY['body_y0'] + 430 * sb
    Sbr0 = cv2.warpAffine(S, np.float32([[1, 0, -BRIGHT_SHIFT[0]], [0, 1, -BRIGHT_SHIFT[1]]]), (OW, OH), borderMode=cv2.BORDER_REFLECT)
    tor = (ba > 0.5) & (YY > face_rows_b + 60)
    gB = float(np.clip(TORSO_L / max(float((Sbr0 @ LW)[tor].mean()) if tor.any() else TORSO_L, 1e-3), 1.0, 2.6))
    SBRs = np.clip(Sbr0 * gB, 0, 1).astype(np.float32)        # v9 torso scene = lit wet street / street lights, gained to rain-street brightness
    # eyes + nose held as real pixels (P&L): positions from the matte geometry (nose tip = most forward profile point)
    rowsH = np.arange(OH); xlr = np.where(mH.any(1), mH.argmax(1), OW).astype(np.float32); band = (rowsH > 585) & (rowsH < 720)
    ny_ = int(rowsH[band][np.argmin(xlr[band])]); nx_ = float(xlr[ny_])
    NOSEH = (nx_, ny_) if NOSEH is None else (0.7 * NOSEH[0] + 0.3 * nx_, 0.7 * NOSEH[1] + 0.3 * ny_)
    nxh, nyh = NOSEH; eyeyH = nyh - 152
    PRH = np.zeros((OH, OW), np.float32)
    for (ex, ey, rx, ry) in [(nxh - 24, nyh - 150, 80, 48), (nxh + 182, nyh - 154, 80, 48), (nxh + 55, nyh - 40, 75, 95)]: cv2.ellipse(PRH, (int(ex), int(ey)), (rx, ry), 0, 0, 360, 1, -1)
    PRH = np.clip(gblur(PRH, 8) * 1.3, 0, 1)
    PRC = np.zeros((OH, OW), np.float32)     # v9 cores actually held: iris/pupil/lids + nose
    for (ex, ey, rx, ry) in [(nxh - 24, nyh - 150, 60, 32), (nxh + 182, nyh - 154, 62, 32), (nxh + 50, nyh - 35, 62, 85)]: cv2.ellipse(PRC, (int(ex), int(ey)), (rx, ry), 0, 0, 360, 1, -1)
    PRC = np.clip(gblur(PRC, 6) * 1.25, 0, 1)
    ZF = np.zeros((OH, OW), np.float32); hy0 = int(np.where(mH.any(1))[0].min()) if mH.any() else 200
    ZF[hy0:int(eyeyH - 40)] = 1; ZF *= ((XX - xl[:, None]) < 470) * mH          # forehead (front of the skull, above the brows)
    ZE = np.zeros((OH, OW), np.float32)
    for (ex, ey) in [(nxh - 24, nyh - 150), (nxh + 182, nyh - 154)]: cv2.ellipse(ZE, (int(ex), int(ey)), (150, 100), 0, 0, 360, 1, -1)
    ZONE = np.clip(gblur(np.maximum(ZF, ZE), 28) * 1.2, 0, 1)
    THIN = (THIN_AMT * ZONE * (1 - PRC)).astype(np.float32)
    xrr = np.where(mB.any(1), OW - 1 - mB[:, ::-1].argmax(1), -1).astype(np.float32); bandb = (rowsH > LAY['body_y0'] + 150) & (rowsH < face_rows_b - 80) & (xrr > 0)
    if bandb.any():
        nyb_ = int(rowsH[bandb][np.argmax(xrr[bandb])]); nxb_ = float(xrr[nyb_])
        NOSEB = (nxb_, nyb_) if NOSEB is None else (0.7 * NOSEB[0] + 0.3 * nxb_, 0.7 * NOSEB[1] + 0.3 * nyb_)
    nxb, nyb = NOSEB if NOSEB is not None else (1800, 400)
    PRB = np.zeros((OH, OW), np.float32)
    for (ex, ey, rx, ry) in [(nxb - 105, nyb - 78, 62, 40), (nxb - 35, nyb + 5, 60, 50)]: cv2.ellipse(PRB, (int(ex), int(ey)), (rx, ry), 0, 0, 360, 1, -1)
    PRB = np.clip(gblur(PRB, 8) * 1.3, 0, 1)
    # v1e right-head feature masks (eyes / nose under the eyes / beard-mouth-chin)
    LM = RFL.get(sf) or RFL.get(sf - 1) or RFL.get(sf + 1); FE = np.zeros((OH, OW), np.float32); FN = FE.copy(); FBD = FE.copy(); FR = FE.copy()
    LM = LM if (LM and LM.get('frontal', 0) >= R_FRONTAL_MIN and LM.get('conf', 0) >= 0.8) else None   # profile/low-frontal YuNet nose+mouth are unreliable -> geometric profile landmarks
    if LM:
        (e1x, e1y), (e2x, e2y) = LM['eyes']; nox, noy = LM['nose']; (m1x, m1y), (m2x, m2y) = LM['mouth']; ed = max(float(np.hypot(e2x - e1x, e2y - e1y)), 30.0); eym = 0.5 * (e1y + e2y)
        for ex, ey in LM['eyes']:
            cv2.ellipse(FE, (int(ex), int(ey)), (int(0.30 * ed), int(0.17 * ed)), 0, 0, 360, 1, -1); cv2.ellipse(FR, (int(ex), int(ey)), (int(0.62 * ed), int(0.42 * ed)), 0, 0, 360, 1, -1)
        cv2.ellipse(FN, (int(nox), int(0.5 * (eym + noy) + 0.12 * ed)), (int(0.24 * ed), int(max(0.5 * (noy - eym), 10) + 0.14 * ed)), 0, 0, 360, 1, -1)
        cv2.ellipse(FBD, (int(0.5 * (m1x + m2x)), int(0.5 * (m1y + m2y) + 0.35 * ed)), (int(1.25 * ed), int(1.00 * ed)), 0, 0, 360, 1, -1); FBD = FBD * mB
        lm_src = 'yunet'
    else:   # profile (facing right): landmarks from the right-hand head contour xrr(y): nose = rightmost point of the upper face band
        _rows = np.where(mB.any(1))[0]; ytop = int(_rows.min()) if _rows.size else int(face_rows_b - 274); Hh = float(max(face_rows_b - ytop, 120))
        xs = cv2.GaussianBlur(xrr.reshape(-1, 1).astype(np.float32), (1, 0), sigmaX=0.1, sigmaY=3).ravel()
        _ne = max(RFL[sf]['eyes'], key=lambda e: e[0]) if RFL.get(sf) else None   # low-frontal YuNet hit: its near (right) eye is reliable on a profile, nose/mouth are not
        def _amax(a_, b_):
            r_ = np.arange(max(int(a_), 0), min(int(b_), OH)); r_ = r_[xs[r_] > 0] if r_.size else r_
            return (int(r_[np.argmax(xs[r_])]), float(xs[r_].max())) if r_.size else None
        _nz = _amax(_ne[1] - 0.06 * Hh, _ne[1] + 0.20 * Hh) if _ne is not None else _amax(ytop + 0.15 * Hh, ytop + 0.50 * Hh)   # nose tip: rightmost contour point at/below eye level
        noy, nox = _nz if _nz else (int(nyb), float(nxb))
        ex, ey = (_ne if (_ne is not None and abs(_ne[0] - (nox - 0.18 * Hh)) < 0.15 * Hh) else (nox - 0.15 * Hh, noy - 0.06 * Hh))
        _cz = _amax(noy + 0.12 * Hh, min(noy + 0.55 * Hh, face_rows_b)); chy = _cz[0] if _cz else int(noy + 0.30 * Hh)   # chin/beard point: rightmost contour below the nose
        cv2.ellipse(FE, (int(ex), int(ey)), (int(0.05 * Hh), int(0.03 * Hh)), 0, 0, 360, 1, -1); cv2.ellipse(FR, (int(ex), int(ey)), (int(0.17 * Hh), int(0.11 * Hh)), 0, 0, 360, 1, -1)
        cv2.ellipse(FN, (int(nox - 0.05 * Hh), int(0.5 * (ey + 0.02 * Hh + noy))), (int(0.06 * Hh), int(max(0.5 * (noy - ey - 0.02 * Hh), 0.05 * Hh))), 0, 0, 360, 1, -1)   # nose bridge -> tip, under the eye
        FBD = (mB & (YY > noy + 0.06 * Hh) & (YY < chy + 0.09 * Hh) & (XX > (xrr - 0.34 * Hh)[:, None])).astype(np.float32)
        FE, FN = FE * mB, FN * mB; lm_src = 'profile_contour'
    FE, FN = [np.clip(gblur(m_, R_FEATHER) * 1.6, 0, 1) for m_ in (FE, FN)]; FBD = np.clip(gblur(FBD, 2 * R_FEATHER) * 1.4, 0, 1) * mB   # feathered edge, solid core (beard edge softer)   # feathered edge, solid core
    neckc = 1 - smoothstep((YY - (face_rows_b + 20)) / 30)
    KEEPR = (np.maximum.reduce([FE * R_EYE_OP, FN * R_NOSE_OP, FBD * R_BEARD_OP]) * neckc).astype(np.float32)
    PRBX = np.maximum(PRB, np.clip(np.maximum(FE, FN) * 1.3, 0, 1)).astype(np.float32)   # eyes/nose held as real pixels (both eyes when he faces forward)
    colH, AH, wFH, keepH, spCH, spAH, xlH, xrH, dH = silhouette_layer(hrgb_c, HAE, S, Spx, True, t, mx, my, protect=PRC, thin=THIN)
    colB, AB, wFB, keepB, spCB, spAB, xlB, xrB, dB = silhouette_layer(brgb_c, BAEm, S, Spx, False, t, mx, my, face_rows=face_rows_b, protect=PRBX)   # v1d: no torso brightening scene (SBRs)
    kz = kz_of(sf); kf = np.clip(gblur(cv2.dilate(kz, np.ones((41, 41), np.uint8)), 8), 0, 1)
    KC = np.maximum(kz, (kf > 0.15 + 0.8 * hash01(np.floor(XX / B), np.floor(YY / B), 31)).astype(np.float32) * kf)   # zone edge breaks into the same pixel blocks (no smooth cut line)            # hat/face + 60 px: nothing of him or his memories in it
    AH = (AH * (1 - KC)).astype(np.float32); AB = (AB * (1 - KC)).astype(np.float32); spAH = spAH * (1 - KC); spAB = spAB * (1 - KC)
    AH = np.where(AH < 0.05, 0, AH).astype(np.float32); AB = np.where(AB < 0.05, 0, AB).astype(np.float32)
    AH_geom, AB_geom = AH, AB                                                # v1d: geometry for memories/rims/gates stays v1c
    HOPM = (HEAD_OP + (HEAD_CORE_OP - HEAD_OP) * PRC).astype(np.float32)
    AHv = (AH * HOPM).astype(np.float32); ABv = (AB * KEEPR).astype(np.float32);   # v1e: only eyes / nose / beard of the right head stay
    spAHv = spAH * HEAD_OP; spABv = spAB * BODY_FILL
    out = bg
    out = out * (1 - spAHv[..., None]) + spCH * spAHv[..., None]
    out = out * (1 - spABv[..., None]) + spCB * spABv[..., None]
    out = out * (1 - ABv[..., None]) + colB * ABv[..., None]
    out = out * (1 - AHv[..., None]) + colH * AHv[..., None]
    _ft = (AB > 0.5) & (YY > face_rows_b + 60); _zc = (PRC > 0.9) & (AH > 0.5); _zf = (ZF > 0.5) & (PRC < 0.1) & (AH > 0.5); _ze = (ZE > 0.5) & (PRC < 0.1) & (AH > 0.5); _hh = AH > 0.05
    _m = lambda a, z: round(float(a[z].mean()), 3) if z.any() else None
    _b = AB > 0.5; _hd = _b & (YY < face_rows_b)
    _zs = dict(eyes=_b & (FE > 0.5), nose=_b & (FN > 0.5) & (FE < 0.2), beard_mouth_chin=_b & (FBD > 0.5) & (FN < 0.2) & (YY < face_rows_b + 20), eye_ring=_hd & (FR > 0.5) & (FE < 0.05) & (FN < 0.05),
               back_of_head=_hd & (KEEPR < 0.02) & (FR < 0.5), neck_down=_b & (YY > face_rows_b + 60))
    V1E = dict(landmarks=lm_src, feat=dict(Hh=round(float(Hh), 1) if lm_src != 'yunet' else None, chin_y=int(chy) if lm_src != 'yunet' else None, eye=[round(float(x_), 1) for x_ in ((ex, ey) if lm_src != 'yunet' else (0.5 * (e1x + e2x), eym))], nose=[round(float(nox), 1), round(float(noy), 1)]), right_alpha_before={k: _m(AB, z) for k, z in _zs.items()}, right_alpha_after={k: _m(ABv, z) for k, z in _zs.items()},
               right_face_op_before={k: _m(wFB * AB, z) for k, z in _zs.items()}, right_face_op_after={k: _m(wFB * ABv, z) for k, z in _zs.items()}, zone_px={k: int(z.sum()) for k, z in _zs.items()})
    V1D = dict(torso_alpha_mean_before=_m(AB, _ft), torso_alpha_mean_after=_m(ABv, _ft), body_alpha_mean_before=_m(AB, AB > 0.05), body_alpha_mean_after=_m(ABv, AB > 0.05),
               head_alpha_mean_before=_m(AH, _hh), head_alpha_mean_after=_m(AHv, _hh),
               head_face_op_before=dict(forehead=_m(wFH * AH, _zf), eye_ring=_m(wFH * AH, _ze), eye_nose_cores=_m(wFH * AH, _zc), whole_head=_m(wFH * AH, _hh)),
               head_face_op_after=dict(forehead=_m(wFH * AHv, _zf), eye_ring=_m(wFH * AHv, _ze), eye_nose_cores=_m(wFH * AHv, _zc), whole_head=_m(wFH * AHv, _hh)))
    # Allen photos inside the heads only (front half; left head down to eye level, right head down to the nose), never on eyes/nose, gap or figure
    kb, envA = allen_env(t); envA = max(envA, swp if SW is not None else 0.0); dtz = (t - (181.172 + kb * BEAT)) / BEAT
    ero = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41))
    TFa = np.clip(gblur(cv2.dilate(Fa, np.ones((31, 31), np.uint8)), 10) * 1.4, 0, 1)
    NOSEK = np.zeros((OH, OW), np.float32); cv2.ellipse(NOSEK, (int(nxh + 50), int(nyh - 30)), (95, 120), 0, 0, 360, 1, -1)   # nose keep-out (generous)
    regH = cv2.erode((AH > 0.5).astype(np.uint8), ero).astype(np.float32) * ((XX - xlH) / dH < 0.58) * (1 - smoothstep((YY - (nyh + 30)) / 60)) * (1 - np.clip(gblur(NOSEK, 10) * 1.5, 0, 1))
    regH = np.clip(gblur(regH, 18), 0, 1) * (1 - np.clip(gblur(cv2.dilate(PRC, np.ones((21, 21), np.uint8)), 6), 0, 1)) * (1 - TFa)
    regB = cv2.erode((AB > 0.5).astype(np.uint8), ero).astype(np.float32) * ((xrB - XX) / dB < 0.55) * (YY < nyb) * (YY < face_rows_b)
    regB = np.clip(gblur(regB, 18), 0, 1) * (1 - np.clip(gblur(cv2.dilate(np.maximum(PRBX, FBD), np.ones((45, 45), np.uint8)), 6), 0, 1)) * (1 - TFa)   # v1e: memories never on his eyes/nose/beard
    iH_, iB_ = (2 * kb) % 8, (2 * kb + 5) % 8; iH_ = 3 if iH_ == 0 else iH_; iB_ = 0 if iB_ == 3 else iB_   # v1b Director 2: 02_D593AEDD (dark slab + pale stripe) off the LEFT head, right head only (swapped with 10_IMG_3072)
    cAH, aAH, srcH = allen_layer(regH, iH_, dtz, t, 21); cAB, aAB, srcB = allen_layer(regB, iB_, dtz, t, 22)
    aAH = aAH * (MEM_L_BASE + (MEM_L_PEAK - MEM_L_BASE) * envA) * (0.55 + 0.45 * ZONE) * (AH > 0.05); aAB = aAB * MEM_OP * envA * (AB > 0.05)
    out = out * (1 - aAB[..., None]) + cAB * aAB[..., None]
    out = out * (1 - aAH[..., None]) + cAH * aAH[..., None]
    aAllen = np.maximum(aAH, aAB)
    # faint P&L rims, clipped INSIDE each matte (never in the gap): head = front profile only; body = front + top only (no back edge)
    pe, gx_, gy_ = edge_line(HAE, 0.9); gn = np.hypot(gx_, gy_) + 1e-6; nx, ny = -gx_ / gn, -gy_ / gn
    frontH = gblur(np.maximum(smoothstep((-nx - 0.30) / 0.30), smoothstep((ny - 0.5) / 0.3) * smoothstep((-nx + 0.1) / 0.3)).astype(np.float32), 3) * (1 - smoothstep((XX - (xl[:, None] + 330)) / 90))
    a_rh = V6['rim_head'] * np.clip(pe / max(float(pe.max()), 1e-3), 0, 1) * frontH * smoothstep((HAE - 0.1) / 0.3) * smoothstep((AH - 0.05) / 0.10)
    pb, gxb, gyb = edge_line(BAEm, BODY_LINE_SIG); gnb = np.hypot(gxb, gyb) + 1e-6; nxb_n, nyb_n = -gxb / gnb, -gyb / gnb
    frontB = gblur(smoothstep((nxb_n - 0.25) / 0.30).astype(np.float32), 3) * (1 - smoothstep((YY - face_rows_b) / 60)) + 0.75 * smoothstep((YY - face_rows_b) / 60)   # below the neck: whole shoulder/chest outline
    pbs = gblur(pb, 1.6)
    a_rb = BODY_LINE_OP * np.clip(pb / max(float(pb.max()), 1e-3) * 1.6, 0, 1) * frontB * smoothstep((BAEm - 0.1) / 0.3) * smoothstep((AB - 0.05) / 0.10) * (1 - smoothstep((YY - 1060) / 30))   # v1d: thin outline, one opacity
    nk = smoothstep((YY - face_rows_b) / 60)
    a_rb = a_rb * (1 - nk)                                                                 # v1d: profile/skull part of the outline (above the neck)
    a_chest = BODY_LINE_OP * np.clip(pb / max(float(pb.max()), 1e-3) * 1.6, 0, 1) * nk * smoothstep((BAEm - 0.1) / 0.3) * smoothstep((AB - 0.05) / 0.10) * (1 - smoothstep((YY - 1060) / 30))
    a_rb = np.maximum(a_rb, a_chest).astype(np.float32)                                     # v9: shoulder/chest outline readable at normal size
    a_line = np.maximum(a_rh, a_rb).astype(np.float32)
    out = 1 - (1 - out) * (1 - a_line[..., None] * RTINT)
    # ---------------- mist chain head back -> figure -> body back (v4/v5 geometry and push), never on the figure
    mHc = A_h > 0.5; mBc = A_b > 0.5
    XH, _ = row_ext(mHc, 'max'); XB, hasB = row_ext(mBc, 'min'); XF, _ = row_ext(mBc, 'max')
    htop = float(np.where(mH.any(1))[0].min()) if mH.any() else 200.0; btop = float(np.where(mBc.any(1))[0].min()) if mBc.any() else 200.0
    Xh = XH[:, None]; Xb = XB[:, None]; Xf = XF[:, None]
    dens = 0.22 + 0.78 * smoothstep((NM + 0.5) / 1.7)
    e_emit = smoothstep((XX - (Xback - 330)) / 230)
    gapw = np.maximum(Xb - Xh, 1); uu = np.clip((XX - Xh) / gapw, 0, 1)
    e_gap = 0.40 + 0.04 * swell(t) - 0.16 * uu + 0.10 * smoothstep((uu - 0.75) / 0.25)
    E = e_emit * e_gap * (1 - 0.70 * A_b) * np.where(XX > Xf, 0.4, 1.0)
    vtop = min(htop, btop) + 30
    TFk = np.clip(gblur(cv2.dilate(Fa, np.ones((25, 25), np.uint8)), 12) * 1.3, 0, 1)
    E = E * smoothstep((YY - vtop) / 150) * (1 - smoothstep((YY - 960) / 110)) * (1 - TFk) * (1 - np.maximum(wFH * AH, wFB * AB))
    M = gblur(np.clip(E * dens * 0.8, 0, 1).astype(np.float32), 3.0)
    mb = gblur(S, 14.0); mL = (mb @ LW)[..., None]; mc = mL + 0.6 * (mb - mL); mc = 1 - (1 - mc) * (1 - 0.22)
    out = out * (1 - M[..., None]) + mc * M[..., None]
    oL = (out @ LW)[..., None]; Lc = np.where(oL > BC_CAP, BC_CAP + (oL - BC_CAP) * 0.2, oL)
    dark_bc = (out * Lc / np.maximum(oL, 1e-4)); dark_bc = (dark_bc @ LW)[..., None] * 0.5 + dark_bc * 0.5
    out = out * (1 - BCZ[..., None]) + dark_bc * BCZ[..., None]                         # v9 Director 2: no pale block cluster bottom centre (keeps the dark-sedan read)
    # ---------------- the hero: trench figure, the plate's own pixels at full strength on top
    out = out * (1 - Fa[..., None]) + S * Fa[..., None]
    if FLY_A is not None: out = out * (1 - FLY_A[..., None]) + FLY_C * 0.85   # premultiplied figure blocks in flight
    # ---------------- rain (part of the storm) where the scene shows; never on his real face
    RN = rain_frame(t)
    sceneW = np.clip(np.maximum.reduce([V * (1 - 0.3 * WPX), Fa, AH * (1 - wFH), AB * (1 - wFB)]), 0, 1)
    ramp = V6['rain_strength'] * sceneW * (1 - np.maximum(wFH * AH, wFB * AB)) * np.clip(0.55 + 1.3 * gblur(S @ LW, 25), 0.5, 1.4)
    out = 1 - (1 - out) * (1 - (RN * ramp)[..., None] * np.array([0.80, 0.90, 1.0], np.float32))
    if os.environ.get('V9DBG'): np.savez_compressed('/tmp/v9dry/dbg.npz', SBRs=SBRs[::4, ::4], ba=ba[::4, ::4], out=out[::4, ::4], V=V[::4, ::4], AB=AB[::4, ::4], wFB=wFB[::4, ::4], colB=colB[::4, ::4], keepB=keepB[::4, ::4], BAEm=BAEm[::4, ::4], brgb=brgb_c[::4, ::4])
    if False: np.savez_compressed('/tmp/v6dry/dbg.npz', AB=AB[::4, ::4], wFB=wFB[::4, ::4], colB=colB[::4, ::4], keepB=keepB[::4, ::4], BAEm=BAEm[::4, ::4], brgb=brgb_c[::4, ::4])
    out = np.clip(out, 0, 1); o8 = to8(out); enc.stdin.write(o8.tobytes())
    if MD5F: MD5F.write(f'{sf} {hashlib.md5(o8.tobytes()).hexdigest()}\n'); MD5F.flush()
    # ---------------- checks
    hraw = AH > 0.05; braw = AB > 0.05
    xh_raw = np.where(hraw.any(1), OW - 1 - hraw[:, ::-1].argmax(1), -1); xb_raw = np.where(braw.any(1), braw.argmax(1), OW)
    rowsg = hraw.any(1) & braw.any(1)
    gapm = (XX > xh_raw[:, None]) & (XX < xb_raw[:, None]) & rowsg[:, None]
    his_face = np.maximum(wFH * AH, wFB * AB)
    gw = (xb_raw - xh_raw)[rowsg]
    mid = gapm & (np.abs(XX - 0.5 * (xh_raw + xb_raw)[:, None]) < 0.25 * (xb_raw - xh_raw)[:, None]) & (YY > vtop + 140) & (YY < 950)
    mg_ = M[mid] if mid.any() else np.zeros(1)
    hsv = cv2.cvtColor(out.astype(np.float32), cv2.COLOR_RGB2HSV); onhim = his_face > 0.3
    red = ((hsv[..., 0] < 12) | (hsv[..., 0] > 320)) & (hsv[..., 1] > 0.4) & (hsv[..., 2] > 0.2) & onhim
    spill = ((hsv[..., 0] < 5) | (hsv[..., 0] > 320)) & (hsv[..., 1] > 0.55) & (hsv[..., 2] > 0.2) & onhim
    trench = Fa > 0.5
    blk = (out @ LW) < 0.03
    midr = np.zeros((OH, OW), bool); midr[120:960, 450:1450] = True; midr &= (Fa < 0.3) & (AH < 0.05) & (AB < 0.05)
    nbl, lbl, stb, _ = cv2.connectedComponentsWithStats((blk & midr).astype(np.uint8), 8)
    big_hole = int(stb[1:, cv2.CC_STAT_AREA].max()) if nbl > 1 else 0
    allen_out_of_head = float(aAllen[(AH < 0.05) & (AB < 0.05)].max()) if aAllen.any() else 0.0
    allen_on_eyesnose = float(np.maximum(aAH * (PRC > 0.5), aAB * (PRBX > 0.5)).max())
    allen_on_trench = float(aAllen[Fa > 0.5].max()) if (Fa > 0.5).any() else 0.0
    his_any = np.maximum.reduce([AH, AB, spAH, spAB, aAllen, a_line])
    kz60 = kz_of(sf) > 0
    clear_min = None
    if (his_any > 0.05).any():
        hfz = hatface_zone(sf, clear=0) > 0
        if hfz.any():
            dt_ = cv2.distanceTransform((~hfz).astype(np.uint8), cv2.DIST_L2, 5); clear_min = round(float(dt_[his_any > 0.05].min()), 1)
    hs0 = hatface_zone(sf, clear=0, shoulders=True) > 0; hs_clear = None; hs_any = None; hs_head = None; place_px = 0
    if hs0.any():
        dts_ = cv2.distanceTransform((~hs0).astype(np.uint8), cv2.DIST_L2, 5)
        if (AB > 0.05).any(): hs_clear = round(float(dts_[AB > 0.05].min()), 1)          # right body, final alpha
        hs_head = round(float(dts_[AH > 0.05].min()), 1) if (AH > 0.05).any() else None   # left head
        hs_any = round(float(dts_[his_any > 0.05].min()), 1) if (his_any > 0.05).any() else None
        place_px = int(((ba0_ > 0.05) & (dts_ < 60)).sum())          # body pixels within 60 px of hat/face/shoulders BEFORE any fade (placement check)
    CHK_X = dict(hatshoulder_clear_px_min=hs_clear, hatshoulder_clear_lefthead_px=hs_head, hatshoulder_clear_any_layer_px=hs_any, body_px_within60_hatshoulder_by_placement=place_px)
    Lo = out @ LW; zf_ = (ZF > 0.5) & (PRC < 0.1) & (AH > 0.5); ze_ = (ZE > 0.5) & (PRC < 0.1) & (AH > 0.5)
    w0 = LAST.get('wF0', wFH)
    v9c = dict(face_op_forehead_v9=round(float((wFH * AH)[zf_].mean()), 3) if zf_.any() else None, face_op_forehead_before=round(float((w0 * AH)[zf_].mean()), 3) if zf_.any() else None,
               face_op_eyering_v9=round(float((wFH * AH)[ze_].mean()), 3) if ze_.any() else None, face_op_eyering_before=round(float((w0 * AH)[ze_].mean()), 3) if ze_.any() else None,
               face_op_eye_cores=round(float((wFH * AH)[(PRC > 0.9) & (AH > 0.5)].mean()), 3) if ((PRC > 0.9) & (AH > 0.5)).any() else None,
               bottom_centre_luma_mean=round(float(Lo[880:1000, 1180:1500].mean()), 3), bottom_centre_luma_p99=round(float(np.percentile(Lo[880:1000, 1180:1500], 99)), 3),
               torso_luma_mean=round(float(Lo[(AB > 0.5) & (YY > face_rows_b + 60)].mean()), 3) if ((AB > 0.5) & (YY > face_rows_b + 60)).any() else None, torso_gain=round(gB, 2),
               mem_left_alpha_max=round(float(aAH.max()), 3), mem_left_alpha_zone_mean=round(float(aAH[(ZONE > 0.5) & (aAH > 0.01)].mean()), 3) if ((ZONE > 0.5) & (aAH > 0.01)).any() else 0, envA=round(envA, 3),
               body_profile_rim_max=round(float(a_rb[YY < face_rows_b - 30].max()), 3) if (YY < face_rows_b - 30).any() else None, chest_rim_max=round(float(a_chest.max()), 3))
    CHK['per_frame'].append(dict(**CHK_X, v1d=V1D, v1e=V1E, sf=sf, slot=SL['id'], switch=(SW['frm'] + '>' + SW['to']) if SW else None, switch_pulse=round(swp, 3), fig_alpha_max=round(float(Fa.max()), 3), **v9c, hatface_clear_px_min=clear_min, his_in_hatface_zone_max=round(float(his_any[kz60].max()), 4) if kz60.any() else 0, mem_src=[srcH, srcB], mem_is_clip=[any(m_.is_clip for m_ in MEMS if m_.src.endswith(x_)) for x_ in (srcH, srcB)], plate=f'{psrc[0]}:{psrc[1]}', dxb=dxb, line_in_gap_max=round(float(a_line[gapm].max()) if gapm.any() else 0, 4),
        his_face_alpha_in_gap_max=round(float(his_face[gapm].max()) if gapm.any() else 0, 4), spray_alpha_in_gap_mean=round(float(np.maximum(spAH, spAB)[gapm].mean()) if gapm.any() else 0, 4),
        gap_rows=int(rowsg.sum()), gap_px_min=int(gw.min()) if len(gw) else None, gap_px_med=int(np.median(gw)) if len(gw) else None,
        mist_mid_mean=round(float(mg_.mean()), 3), mist_gap_max=round(float(M[gapm].max()) if gapm.any() else 0, 3), mist_on_trench_max=round(float(M[trench].max()) if trench.any() else 0.0, 4),
        line_on_trench_max=round(float(a_line[trench].max()) if trench.any() else 0.0, 4), his_layers_over_trench_after_comp=0.0,
        black_mid_frac=round(float((blk & midr).sum() / max(midr.sum(), 1)), 4), black_mid_largest_blob_px=big_hole, allen_alpha_max=round(float(aAllen.max()), 3), allen_outside_heads_max=round(allen_out_of_head, 4), allen_on_eyes_nose_max=round(allen_on_eyesnose, 4), allen_on_trench_max=round(allen_on_trench, 4), allen_in_gap_max=round(float(aAllen[gapm].max()) if gapm.any() else 0, 4), allen_idx=[iH_, iB_], nose_head=[round(nxh), round(nyh)], nose_body=[round(nxb), round(nyb)], red_px_on_his_face=int(red.sum()), red_spill_px_on_his_face=int(spill.sum()), face_px=int(onhim.sum()), dropout=round(d_t, 3), bg_on_frac=round(float((V[Vb > 0.5] > 0.5).mean()), 3) if (Vb > 0.5).any() else None, black_frac_left=round(float(blk[:, :80].mean()), 3), black_frac_top=round(float(blk[:40, 300:1600].mean()), 3), black_frac_right=round(float(blk[100:700, 1860:].mean()), 3),
        head_line_max=round(float(a_rh.max()), 3), body_line_max=round(float(a_rb.max()), 3), crown_cap=capinfo, swell=round(swell(t), 3), vx=round(vx_of(t), 1)))
    if sf in stills and A.stilldir: cv2.imwrite(f'{A.stilldir}/full_sf{sf}.png', o8[..., ::-1])
    if f % 10 == 0: print(f'f{f} sf{sf} dxb{dxb} lgap{CHK["per_frame"][-1]["line_in_gap_max"]} fgap{CHK["per_frame"][-1]["his_face_alpha_in_gap_max"]} mist{mg_.mean():.3f} red{int(red.sum())} {time.time() - t0w:.0f}s', flush=True)
if A.state_dir and (A.sf0 + nrun) in STATE_AT: save_state(A.sf0 + nrun)
for r in (rh, rb): r.p.terminate(); r.p.stdout.close(); r.p.wait()
if enc is not None: enc.stdin.close(); enc.wait()
if MD5F: MD5F.close()
if not A.state_only: json.dump(CHK, open(A.out.replace('.mp4', '_checks.json'), 'w'), indent=0)
print('done', time.time() - t0w)
