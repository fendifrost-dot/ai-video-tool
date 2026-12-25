"""Ursa Hause animated logo card v1 - code-built (numpy / Pillow / opencv / ffmpeg). $0.
Usage:
  python3 render_ursa_card.py all                 # audio + 3 formats -> 6 mp4 + posters + contact strips
  python3 render_ursa_card.py preview [fmt]       # a few PNG test frames into _preview/
  python3 render_ursa_card.py fmt 916_720x1280    # one format
  python3 render_ursa_card.py check               # grain-off match test of resolved frame vs source logo
Formats: 916_720x1280, 916_1080x1920, 169_1920x1080.  Env URSA_SCALE=2 doubles every size (4K-ready).
"""
# Ported from originals/brand_studio/ursa_hause/animated_v1/render_ursa_card.py
# Usage: python render_ursa_card.py --shot examples/render_ursa_card.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
import numpy as np, cv2, math, os, sys, subprocess, json, shutil, argparse
MS = settings.load_method('brand', 'render_ursa_card')
from PIL import Image
cv2.setNumThreads(2)
SRC = None                  # set from free_settings.logo
FPS, DUR = MS['fps'], MS['duration_s']
N = MS['frames']              # 3.5 s
# --- timeline (s) ---
T_TILE0, T_TILE_END = MS['tiles_s']     # tiles drift in / lock
T_GLINT0, T_GLINT1 = MS['glint_s']
T_WM0, T_WM1 = MS['wordmark_s']
T_FADE0, T_FADE1 = MS['fade_from_s'], (N - 1) / FPS
FORMATS = {k: tuple(v) for k, v in MS['formats'].items()}
# --- source grid (measured from the mosaic seams) ---
GX0, GPX, GY0, GPY = MS['mosaic_grid']     # cell origin / pitch in source px (x, y)
COLS, ROWS = range(*MS['cols']), range(*MS['rows'])
BEAR_X1 = 970                                   # gap between bear (<=931) and wordmark (>=1012)
BG_EDGE = np.array([0.012, 0.010, 0.009], np.float32); BG_CTR = np.array([0.085, 0.066, 0.052], np.float32)

def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def ease_out(u, p=4): return 1 - (1 - np.clip(u, 0, 1)) ** p
def ease_io(u): return sstep(0, 1, u)

def load_logo():
    im = np.array(Image.open(SRC).convert('RGBA')).astype(np.float32) / 255
    im[..., :3] *= im[..., 3:4]          # premultiplied
    return im

def resize_premult(img, w, h):
    chans = [np.array(Image.fromarray(img[..., c]).resize((w, h), Image.LANCZOS)) for c in range(4)]
    out = np.stack(chans, -1); out[..., 3] = np.clip(out[..., 3], 0, 1)
    out[..., :3] = np.minimum(out[..., :3], out[..., 3:4]); return np.maximum(out, 0).astype(np.float32)

class Layout:
    def __init__(s, W, H, mode, logo):
        s.W, s.H, s.mode = W, H, mode
        bx0, bx1 = int(round(GX0 + GPX * COLS[0])), int(round(GX0 + GPX * (COLS[-1] + 1)))
        by0, by1 = int(round(GY0)), int(round(GY0 + GPY * ROWS[-1] + GPY))
        bear = logo[by0:by1, bx0:bx1]; wm = logo[230:625, 1005:4015]   # wordmark crop (art bbox 1012..4007 x 237..616)
        wmx0, wmy0 = 1005, 230
        if mode == 'stack':
            sw = 0.82 * W / 2996; sb = 0.56 * W / 862
            bh, wh = 719 * sb, 380 * sw; gap = 0.055 * H
            top = 0.47 * H - (bh + gap + wh) / 2
            bear_art_top = top; wm_art_top = top + bh + gap
            bear_art_left = W / 2 - 862 * sb / 2; wm_art_left = W / 2 - 2996 * sw / 2
        else:
            sw = sb = 0.70 * W / 3938
            total_h = 719 * sb; top = 0.495 * H - total_h / 2
            bear_art_top = top; wm_art_top = top + (237 - 76) * sb
            bear_art_left = W / 2 - 3938 * sb / 2; wm_art_left = bear_art_left + (1012 - 70) * sb
        s.sb, s.sw = sb, sw
        # place bear crop (art starts at src x=70,y=76)
        s.bear_w, s.bear_h = int(round((bx1 - bx0) * sb)), int(round((by1 - by0) * sb))
        s.bear_img = resize_premult(bear, s.bear_w, s.bear_h)
        s.bear_x = int(round(bear_art_left - (70 - bx0) * sb)); s.bear_y = int(round(bear_art_top - (76 - by0) * sb))
        s.wm_w, s.wm_h = int(round(wm.shape[1] * sw)), int(round(wm.shape[0] * sw))
        s.wm_img = resize_premult(wm, s.wm_w, s.wm_h)
        s.wm_x = int(round(wm_art_left - (1012 - wmx0) * sw)); s.wm_y = int(round(wm_art_top - (237 - wmy0) * sw))
        s.k = W / 1080.0
        # tiles
        s.tiles = []
        rng = np.random.RandomState(7)
        xs = [int(round((GX0 + GPX * c - bx0) * sb)) for c in range(COLS[0], COLS[-1] + 2)]
        ys = [int(round((GY0 + GPY * r - by0) * sb)) for r in range(ROWS[0], ROWS[-1] + 2)]
        xs[-1] = s.bear_w; ys[-1] = s.bear_h; xs[0] = 0; ys[0] = 0
        cx, cy = s.bear_w * 0.52, s.bear_h * 0.5
        P = 14
        for ri in range(len(ys) - 1):
            for ci in range(len(xs) - 1):
                sp = s.bear_img[ys[ri]:ys[ri + 1], xs[ci]:xs[ci + 1]]
                if sp.shape[0] < 1 or sp.shape[1] < 1 or sp[..., 3].max() <= 0: continue
                pad = np.pad(sp, ((P, P), (P, P), (0, 0)))
                tcx, tcy = (xs[ci] + xs[ci + 1]) / 2, (ys[ri] + ys[ri + 1]) / 2
                dist = math.hypot((tcx - cx) / s.bear_w, (tcy - cy) / s.bear_h)
                z = rng.uniform(-0.55, 1.0)
                ang = rng.uniform(0, 2 * math.pi)
                # scatter: mostly out from the centre, with noise; some travel in from depth only
                rad = (0.18 + 0.50 * rng.uniform()) * W * (0.55 if mode == 'wide' else 1.0) * (0.6 + 0.8 * dist)
                out = math.atan2(tcy - cy, tcx - cx)
                ang = out + rng.uniform(-1.1, 1.1) if rng.uniform() < 0.7 else ang
                s.tiles.append(dict(pad=pad, P=P, x=s.bear_x + tcx, y=s.bear_y + tcy, z=z,
                                    dx=math.cos(ang) * rad, dy=math.sin(ang) * rad * 0.8 + 0.06 * H * rng.uniform(-1, 1),
                                    rot=rng.uniform(-35, 35) * (0.4 + abs(z)) , sc0=math.exp(z * 0.75),
                                    t0=T_TILE0 + (T_TILE_END - T_TILE0 - 0.85) * np.clip(0.55 * dist / 0.55 + 0.45 * rng.uniform(), 0, 1),
                                    dur=0.85, w=sp.shape[1], h=sp.shape[0], ix=s.bear_x + xs[ci], iy=s.bear_y + ys[ri],
                                    drift=rng.uniform(0, 2 * math.pi), bl=(3.0 + 7.0 * abs(z)) * s.k))
        s.tiles.sort(key=lambda t: t['z'])
        # wordmark blur stack (pad for blur)
        s.WP = int(24 * s.k) + 6
        wmp = np.pad(s.wm_img, ((s.WP, s.WP), (s.WP, s.WP), (0, 0)))
        s.wm_levels = []
        K = 8
        for k in range(K):
            sig = (0.0 if k == 0 else 1.2 * s.k * (1.55 ** (k - 1)) * 1.0)
            s.wm_levels.append(wmp if sig == 0 else cv2.GaussianBlur(wmp, (0, 0), sig))
        s.wm_levels = np.stack(s.wm_levels)    # K,h,w,4  (level 0 = sharp)
        # background pieces
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        r = np.sqrt(((xx - W / 2) / (W * 0.62)) ** 2 + ((yy - H * 0.47) / (H * 0.62)) ** 2)
        v = np.exp(-(r ** 2) * 1.35)[..., None]
        s.bg = BG_EDGE + (BG_CTR - BG_EDGE) * v
        bcx, bcy = s.bear_x + s.bear_w / 2, s.bear_y + s.bear_h / 2
        rr = np.sqrt(((xx - bcx) / (s.bear_w * 0.95)) ** 2 + ((yy - bcy) / (s.bear_h * 0.85)) ** 2)
        s.glow = np.exp(-rr ** 2 * 1.6)[..., None].astype(np.float32)
        nrng = np.random.RandomState(3)
        hz = np.zeros((H // 8 + 8, W // 8 + 8), np.float32)
        for o, a in ((1, 1.0), (2, .5), (4, .25)):
            g = nrng.rand(max(3, H // 8 // o), max(3, W // 8 // o)).astype(np.float32)
            hz += a * cv2.resize(g, (hz.shape[1], hz.shape[0]), interpolation=cv2.INTER_CUBIC)
        hz = (hz - hz.mean()) / hz.std()
        s.haze = cv2.resize(hz, (int(W * 1.25), int(H * 1.25)), interpolation=cv2.INTER_CUBIC)
        # glint axis
        s.bear_alpha_full = np.zeros((H, W), np.float32)
        y0, x0 = max(s.bear_y, 0), max(s.bear_x, 0)
        s.bear_alpha_full[s.bear_y:s.bear_y + s.bear_h, s.bear_x:s.bear_x + s.bear_w] = s.bear_img[..., 3]
        # dust
        d = np.random.RandomState(11); n = 70
        s.dust = dict(x=d.uniform(0, W, n), y=d.uniform(0, H, n), vy=d.uniform(-9, -2, n) * s.k, vx=d.uniform(-3, 3, n) * s.k,
                      r=d.uniform(0.7, 2.0, n) * s.k, a=d.uniform(0.05, 0.20, n), ph=d.uniform(0, 6.28, n), tw=d.uniform(0.6, 1.8, n))

def put_over(canvas, prem, x, y, gain=1.0, alpha_mul=1.0):
    """premultiplied RGBA sprite over float canvas at integer pos (clipped)."""
    H, W = canvas.shape[:2]; h, w = prem.shape[:2]
    x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + w, W), min(y + h, H)
    if x1 <= x0 or y1 <= y0: return
    sp = prem[y0 - y:y1 - y, x0 - x:x1 - x]
    a = sp[..., 3:4] * alpha_mul
    canvas[y0:y1, x0:x1] = canvas[y0:y1, x0:x1] * (1 - a) + sp[..., :3] * (gain * alpha_mul)

def tile_state(t, tl, tm):
    u = (tm - tl['t0']) / tl['dur']
    return float(np.clip(u, 0, 1))

def draw_tile(canvas, L, tl, t):
    u = (t - tl['t0']) / tl['dur']
    if u >= 1.0:
        put_over(canvas, tl['pad'][tl['P']:-tl['P'], tl['P']:-tl['P']], tl['ix'], tl['iy']); return
    if u <= 0: return
    nsub = 4; shutter = 0.5 / FPS
    for si in range(nsub):
        tm = t - shutter * (si / (nsub - 1) if nsub > 1 else 0)
        uu = (tm - tl['t0']) / tl['dur']
        if uu <= 0: continue
        p = float(ease_out(uu, 3))
        k = 1 - p
        dx = tl['dx'] * k + math.sin(tl['drift'] + 5 * k) * 14 * L.k * k
        dy = tl['dy'] * k + math.cos(tl['drift'] + 4 * k) * 10 * L.k * k
        sc = 1 + (tl['sc0'] - 1) * k
        rot = tl['rot'] * k ** 1.3
        al = float(sstep(0.0, 0.30, uu))
        gain = 0.55 + 0.45 * float(sstep(0.0, 1.0, p))
        sig = tl['bl'] * k ** 1.5
        sp = tl['pad']
        if sig > 0.3: sp = cv2.GaussianBlur(sp, (0, 0), sig)
        h, w = sp.shape[:2]
        cx, cy = w / 2, h / 2
        ca, sa = math.cos(math.radians(rot)) * sc, math.sin(math.radians(rot)) * sc
        px, py = tl['x'] + dx, tl['y'] + dy
        M = np.array([[ca, -sa, px - (ca * cx - sa * cy)], [sa, ca, py - (sa * cx + ca * cy)]], np.float32)
        corners = np.array([[0, 0, 1], [w, 0, 1], [0, h, 1], [w, h, 1]], np.float32) @ M.T
        x0, y0 = int(math.floor(corners[:, 0].min())) - 1, int(math.floor(corners[:, 1].min())) - 1
        x1, y1 = int(math.ceil(corners[:, 0].max())) + 1, int(math.ceil(corners[:, 1].max())) + 1
        X0, Y0, X1, Y1 = max(x0, 0), max(y0, 0), min(x1, L.W), min(y1, L.H)
        if X1 <= X0 or Y1 <= Y0: continue
        M2 = M.copy(); M2[0, 2] -= X0; M2[1, 2] -= Y0
        roi = cv2.warpAffine(sp, M2, (X1 - X0, Y1 - Y0), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
        a = roi[..., 3:4] * (al / nsub)
        canvas[Y0:Y1, X0:X1] = canvas[Y0:Y1, X0:X1] * (1 - a) + roi[..., :3] * (gain * al / nsub)

def render_frame(L, i, grain=True, fade=True):
    t = i / FPS; W, H = L.W, L.H
    # background: vignette + slow haze + glow
    c = L.bg.copy()
    hz = L.haze; ox, oy = 0.5 * t * L.k * 6, -0.3 * t * L.k * 6
    x0 = int(W * 0.1 + ox); y0 = int(H * 0.1 + oy)
    c += hz[y0:y0 + H, x0:x0 + W][..., None] * np.array([0.0030, 0.0024, 0.0018], np.float32)
    asm = float(sstep(T_TILE0, T_TILE_END, t))
    glow_amp = 0.020 * asm + 0.020 * float(np.sin(np.pi * np.clip((t - T_GLINT0) / (T_GLINT1 - T_GLINT0), 0, 1)))
    c += L.glow * glow_amp * np.array([1.0, 0.72, 0.38], np.float32)
    # dust
    D = L.dust
    for j in range(len(D['x'])):
        px = (D['x'][j] + D['vx'][j] * t) % W; py = (D['y'][j] + D['vy'][j] * t) % H
        a = D['a'][j] * (0.6 + 0.4 * math.sin(D['ph'][j] + D['tw'][j] * t * 2.0)) * float(sstep(0, 0.6, t))
        r = D['r'][j]; R = int(r * 3) + 1
        xi, yi = int(px), int(py)
        xa, xb, ya, yb = max(xi - R, 0), min(xi + R + 1, W), max(yi - R, 0), min(yi + R + 1, H)
        if xb <= xa or yb <= ya: continue
        gx = np.exp(-((np.arange(xa, xb) - px) ** 2) / (2 * r * r)); gy = np.exp(-((np.arange(ya, yb) - py) ** 2) / (2 * r * r))
        c[ya:yb, xa:xb] += (gy[:, None] * gx[None, :] * a * 0.5)[..., None] * np.array([1.0, 0.82, 0.58], np.float32)
    # bear tiles
    for tl in L.tiles: draw_tile(c, L, tl, t)
    # glint (only on the bear's own pixels)
    g = (t - T_GLINT0) / (T_GLINT1 - T_GLINT0)
    if 0 < g < 1:
        phi = math.radians(24)   # band tilt
        yy, xx = np.mgrid[0:L.bear_h, 0:L.bear_w].astype(np.float32)
        proj = (xx * math.cos(phi) - yy * math.sin(phi)) / L.bear_w
        lo, hi = -0.35, 1.05
        pos = lo + (hi - lo) * float(ease_io(g))
        band = np.exp(-((proj - pos) / 0.085) ** 2)
        amp = 0.50 * math.sin(math.pi * g) ** 0.8
        sub = c[L.bear_y:L.bear_y + L.bear_h, L.bear_x:L.bear_x + L.bear_w]
        ba = L.bear_img[..., 3]
        lum = (0.3 * sub[..., 0] + 0.5 * sub[..., 1] + 0.2 * sub[..., 2])
        add = (band * amp * ba * (0.30 + 1.2 * lum))[..., None] * np.array([1.0, 0.80, 0.48], np.float32)
        sub[:] = np.minimum(sub + add, 1.0)
    # wordmark reveal
    q_all = (t - T_WM0) / (T_WM1 - T_WM0)
    if q_all > 0:
        if q_all >= 1:
            put_over(c, L.wm_img, L.wm_x, L.wm_y)
        else:
            p = float(ease_io(q_all)); wpx = L.wm_w + L.WP * 2
            edge = 0.34 * L.wm_w
            front = -edge * 0.2 + p * (L.wm_w + edge * 1.2)           # wipe front in wordmark px (left→right)
            xs = np.arange(wpx, dtype=np.float32) - L.WP
            q = np.clip((front - xs) / edge, 0, 1); q = q * q * (3 - 2 * q)       # 0 hidden .. 1 sharp
            K = L.wm_levels.shape[0]
            idx = (1 - q) * (K - 1)
            lv = np.zeros_like(L.wm_levels[0])
            for kk in range(K):
                w = np.maximum(0, 1 - np.abs(idx - kk))
                if w.max() > 0: lv += L.wm_levels[kk] * w[None, :, None]
            lv = lv * q[None, :, None]
            rise = (1 - float(ease_out(q_all, 3))) * 9 * L.k
            if rise > 0.01:
                M = np.array([[1, 0, 0], [0, 1, rise]], np.float32)
                lv = cv2.warpAffine(lv, M, (lv.shape[1], lv.shape[0]), flags=cv2.INTER_LINEAR)
            put_over(c, lv, L.wm_x - L.WP, L.wm_y - L.WP)
    # fade out / in
    f = 1.0
    if fade:
        f = 1 - float(sstep(T_FADE0, T_FADE1, t))
        f *= float(sstep(0.0, 0.30, t)) * 0.0 + (0.0 + float(sstep(0.0, 0.30, t)))   # fade up from black over first 0.3 s
    c = c * f
    if grain:
        rng = np.random.RandomState(1000 + i)
        n = rng.randn(H, W, 1).astype(np.float32) * 0.0055 + rng.randn(H, W, 3).astype(np.float32) * 0.0018
        c = c + n * min(1.0, f * 1.5)
    return np.clip(c * 255 + 0.5, 0, 255).astype(np.uint8)

# ---------------------------------------------------------------- audio
SR = 48000
def synth_audio():
    from scipy.signal import fftconvolve
    rng = np.random.RandomState(5); n = int(SR * DUR); t = np.arange(n) / SR
    def svf_bp(x, fc, q):
        out = np.zeros_like(x); lp = bp = 0.0
        f = 2 * np.sin(np.pi * np.minimum(fc, SR * 0.2) / SR)
        for i in range(len(x)):
            hp = x[i] - lp - bp / q; bp += f[i] * hp; lp += f[i] * bp; out[i] = bp
        return out
    # whoosh: rising band-passed noise while tiles converge (0.10 -> 1.32)
    seg = (t >= 0.08) & (t <= 1.34); u = np.clip((t - 0.10) / 1.22, 0, 1)
    env = (u ** 2.4) * (1 - sstep(0.96, 1.0, u)) * sstep(0.0, 0.05, u)
    stereo = []
    for ch in range(2):
        nz = rng.randn(n).astype(np.float64)
        fc = 260 * (11.0 ** u)
        w = svf_bp(nz, fc, 1.3)
        w = w / (np.abs(w).max() + 1e-9) * env
        stereo.append(w)
    whoosh = np.stack(stereo, 1) * 0.50
    # low hit at lock (1.32 s): pitch-dropping sub + soft thump
    th = np.clip(t - 1.32, 0, None); on = (t >= 1.32)
    freq = 46 + 52 * np.exp(-th / 0.07); ph = 2 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(ph) * np.exp(-th / 0.50) * sstep(0, 0.004, th) * on
    thump = np.zeros(n); k = int(0.06 * SR); i0 = int(1.32 * SR)
    nz = rng.randn(k); lpn = np.zeros(k); a = 0.06
    for i in range(1, k): lpn[i] = lpn[i - 1] + a * (nz[i] - lpn[i - 1])
    thump[i0:i0 + k] = lpn * np.exp(-np.arange(k) / (0.02 * SR)) * 6
    hit = (sub * 0.75 + thump * 0.35)[:, None] * np.array([1, 1])
    # shimmer on the glint (1.25 -> 2.4) + a single crystalline ping
    sh = np.zeros((n, 2))
    for j, (fr, pan) in enumerate([(1318.5, 0.35), (1975.5, 0.65), (2637.0, 0.45), (3951.0, 0.6), (5274.0, 0.4)]):
        for dt in (-1.2, 1.2):
            tt = np.clip(t - 1.25, 0, None)
            e = sstep(0, 0.30, tt) * np.exp(-tt / 0.62) * (0.6 + 0.4 * np.sin(2 * np.pi * (4.5 + j) * tt + j))
            s = np.sin(2 * np.pi * (fr + dt) * t) * e * (1.0 / (1 + j * 0.6)) * (t >= 1.25)
            sh[:, 0] += s * (1 - pan); sh[:, 1] += s * pan
    tt = np.clip(t - 1.55, 0, None)
    ping = np.sin(2 * np.pi * 2093.0 * t) * np.exp(-tt / 0.40) * sstep(0, 0.003, tt) * (t >= 1.55)
    sh = sh * 0.050 + ping[:, None] * 0.040
    # airy wordmark swell, falling filter
    uw = np.clip((t - 1.35) / 0.8, 0, 1)
    air = svf_bp(rng.randn(n), 5200 - 3200 * uw, 0.9); air = air / (np.abs(air).max() + 1e-9)
    air = air * np.sin(np.pi * uw) ** 2 * 0.07
    air2 = np.stack([air, np.roll(air, 37)], 1)
    dry = whoosh + hit + sh + air2
    # soft room: synthetic decaying-noise IR
    irn = int(0.9 * SR); ir = rng.randn(irn, 2) * np.exp(-np.arange(irn) / (0.22 * SR))[:, None]
    ir[:int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))[:, None]
    wet = np.stack([fftconvolve(dry[:, c], ir[:, c])[:n] for c in range(2)], 1) * 0.0035
    mix = dry * 0.85 + wet
    mix *= (1 - sstep(3.0, 3.45, t))[:, None]
    mix[:int(0.01 * SR)] *= np.linspace(0, 1, int(0.01 * SR))[:, None]
    return mix

def loudness(path):
    r = subprocess.run([settings.ffmpeg(), '-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    i = r.rfind('Integrated loudness:'); seg = r[i:]
    lufs = float(seg.split('I:')[1].split('LUFS')[0]); pk = float(seg.split('Peak:')[1].split('dBFS')[0]) if 'Peak:' in seg else None
    return lufs, pk

def write_wav(path, x):
    import wave
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

def make_audio(workdir):
    x = synth_audio(); wav = os.path.join(workdir, 'hit_audio.wav')
    x = x / np.abs(x).max() * 0.5; write_wav(wav, x); lufs, pk = loudness(wav)
    CEIL = 0.70; gain_db = MS['target_lufs'] - lufs               # soft-limited to ~ -3 dBFS, then re-aim at -18 LUFS
    for _ in range(8):
        y = np.tanh(x * 10 ** (gain_db / 20) / CEIL) * CEIL
        write_wav(wav, y); l2, pk = loudness(wav)
        if abs(l2 - MS['target_lufs']) < 0.3: break
        gain_db += MS['target_lufs'] - l2
    x = y; lufs = l2
    json.dump(dict(integrated_lufs=lufs, true_peak_dbfs=pk, sample_peak=float(np.abs(x).max())), open(os.path.join(workdir, 'audio_levels.json'), 'w'))
    return wav, lufs, pk

# ---------------------------------------------------------------- encode
def render_format(name, outdir, wav):
    W, H, mode = FORMATS[name]; sc = float(os.environ.get('URSA_SCALE', 1)); W, H = int(W * sc), int(H * sc)
    logo = load_logo(); L = Layout(W, H, mode, logo)
    tmp = os.path.join(outdir, f'_{name}_video.mp4')
    enc = [settings.ffmpeg(), '-n', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
           '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', str(MS['crf']),
           '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-r', str(FPS), '-an', '-movflags', '+faststart', tmp]
    p = subprocess.Popen(enc, stdin=subprocess.PIPE)
    keep = {int(round(s * FPS)): None for s in (0.45, 0.85, 1.20, 1.60, 2.30, 3.00)}
    poster = None
    for i in range(N):
        fr = render_frame(L, i)
        if i in keep: keep[i] = fr
        if i == int(round(3.0 * FPS)): poster = fr
        p.stdin.write(fr.tobytes())
        if i % 12 == 0: print(name, 'frame', i, flush=True)
    p.stdin.close(); p.wait()
    # contact strip (6 frames)
    fr = list(keep.values())
    if mode == 'stack':
        th = [cv2.resize(f, (int(W * 480 / H), 480), interpolation=cv2.INTER_AREA) for f in fr]; strip = np.concatenate(th, 1)
    else:
        th = [cv2.resize(f, (640, 360), interpolation=cv2.INTER_AREA) for f in fr]; strip = np.concatenate([np.concatenate(th[:3], 1), np.concatenate(th[3:], 1)], 0)
    for var in ('quiet', 'hit'):
        base = os.path.join(outdir, f'ursa_hause_card_{name}_{var}')
        if var == 'hit':
            a = ['-i', wav, '-map', '0:v', '-map', '1:a']
        else:
            a = ['-f', 'lavfi', '-t', str(DUR), '-i', 'anullsrc=r=48000:cl=stereo', '-map', '0:v', '-map', '1:a']
        subprocess.run([settings.ffmpeg(), '-n', '-loglevel', 'error', '-i', tmp] + a + ['-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', f'{N / FPS:.4f}', '-movflags', '+faststart', base + '.mp4'], check=True)
        Image.fromarray(poster).save(base + '_poster.png'); Image.fromarray(strip).save(base + '_contact.jpg', quality=92)
    os.remove(tmp)

def check_match(name='916_720x1280'):
    """grain-off, fade-off hold frame must equal 'scaled logo over the bg' (alpha-over); report diff only inside logo art."""
    W, H, mode = FORMATS[name]; logo = load_logo(); L = Layout(W, H, mode, logo)
    f = render_frame(L, int(2.5 * FPS), grain=False, fade=False).astype(np.float32) / 255
    # rebuild expected: bg at same time with logo pieces replaced by the layout's scaled art
    ref = f.copy()
    for img, x, y in ((L.bear_img, L.bear_x, L.bear_y), (L.wm_img, L.wm_x, L.wm_y)):
        h, w = img.shape[:2]; a = img[..., 3:4]
        # undo composite: logo pixels with alpha==1 must equal premult rgb exactly
        m = a[..., 0] >= 0.999
        out = f[y:y + h, x:x + w][m]; exp = img[..., :3][m]
        print(name, 'opaque art px', int(m.sum()), 'max abs diff (8-bit levels):', float(np.abs(out - exp).max() * 255))

if __name__ == '__main__':
    pa = argparse.ArgumentParser(); pa.add_argument('cmd', nargs='?', default='all', choices=['all', 'preview', 'fmt', 'check']); pa.add_argument('fmt', nargs='?')
    shot, a_ = settings.load('brand', 'render_ursa_card', parser=pa)
    SRC = str(shot.path('logo'))
    cmd = a_.cmd
    if cmd == 'check': check_match()
    else:
        out = str(shot.out('out_dir')); os.makedirs(out, exist_ok=True)
        if cmd == 'preview':
            names = [a_.fmt] if a_.fmt else list(FORMATS)
            os.makedirs(os.path.join(out, '_preview'), exist_ok=True)
            logo = load_logo()
            for nm in names:
                W, H, mode = FORMATS[nm]; L = Layout(W, H, mode, logo)
                for i in shot.free.get('preview_frames') or (6, 14, 22, 30, 36, 44, 52, 72):
                    Image.fromarray(render_frame(L, i)).save(os.path.join(out, '_preview', f'{nm}_{i:02d}.png'))
        elif cmd == 'fmt':
            if not a_.fmt: pa.error('fmt needs a format name')
            render_format(a_.fmt, out, str(shot.path('audio')))
        else:
            wav, lufs, pk = make_audio(out); print('audio LUFS', lufs, 'peak', pk, flush=True)
            for nm in FORMATS: render_format(nm, out, wav)
            print('DONE')
