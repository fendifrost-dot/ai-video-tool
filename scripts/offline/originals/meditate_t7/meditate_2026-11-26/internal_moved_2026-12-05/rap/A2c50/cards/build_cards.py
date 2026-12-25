#!/usr/bin/env python3
"""Meditate cards (map v4 section 12 item 11), $0. One style: a brushed kanji in ink black, a red seal accent, English in small
condensed caps. Sources: cards/kanji_three_r1_gemini.jpeg and cards/seals_r1_gemini.jpeg (Gemini, his plan, 5 Dec 2026; white paper
keyed out by luminance / by red). Writes, per card, an RGBA sequence at 720x1280 (premultiplied = no) to cards/<name>/c_####.png and
cards/<name>.json with the timing. No grain here: the one global grain pass comes last over the edit.
usage: build_cards.py <name> <frames> <cx> <cy> <kanji height px> [light = paper-white English on a soft ink shadow, for a dark or busy picture]
  name: title (静 + FENDI FROST / MEDITATE, stamps on frame 0, reads by 6, English from frame 12, holds to the cut)
        invasion (侵 INVASION: stamps on frame 0, holds, ink-fades, gone 2 frames before the end)
        ring (圍 THE RING: in on frame 0, held about 1 s (24 frames), ink-fades out over 8 frames)
"""
import sys, os, json, numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
C = os.path.dirname(os.path.abspath(__file__)); W, H = 720, 1280
name, n, cx, cy, kh = sys.argv[1], int(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
K = cv2.imread(C + '/kanji_three_r1_gemini.jpeg'); S = cv2.imread(C + '/seals_r1_gemini.jpeg')
ROWS = {'title': (0, 975), 'invasion': (975, 1800), 'ring': (1800, 2752)}
TEXT = {'title': ['FENDI FROST', 'MEDITATE'], 'invasion': ['INVASION'], 'ring': ['THE RING']}
def ink_alpha(img):          # black ink on white paper -> alpha; the paper (above 225) is fully clear
    L = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    return np.clip((225.0 - L) / (225.0 - 60.0), 0, 1)
def bbox(a, t=0.2):
    ys, xs = np.where(a > t); return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
# the kanji
y0, y1 = ROWS[name]; a = ink_alpha(K[y0:y1]); x0, yy0, x1, yy1 = bbox(a); a = a[yy0:yy1, x0:x1]
s = kh / a.shape[0]; ka = cv2.resize(a, (int(round(a.shape[1] * s)), int(round(kh))), interpolation=cv2.INTER_AREA)
# the seal: the left one (静 carved) for the title, the plain one for the section cards; alpha from its redness
hs = S.shape[1] // 2; seal = S[:, :hs] if name == 'title' else S[:, hs:]
b, g, r = [seal[..., i].astype(np.float32) for i in range(3)]; sa = np.clip((r - (g + b) / 2 - 25) / 70.0, 0, 1)
sx0, sy0, sx1, sy1 = bbox(sa, 0.5); m = 6; sx0, sy0, sx1, sy1 = max(sx0 - m, 0), max(sy0 - m, 0), sx1 + m, sy1 + m
seal_rgb = seal[sy0:sy1, sx0:sx1]; seal_a = sa[sy0:sy1, sx0:sx1]
if name == 'title':          # the carved character is white paper inside the red: keep it as a hole (the picture shows through)
    pass
sh = kh * 0.20; q = sh / seal_a.shape[0]
seal_rgb = cv2.resize(seal_rgb, (int(round(seal_a.shape[1] * q)), int(round(sh))), interpolation=cv2.INTER_AREA)
seal_a = cv2.resize(seal_a, (seal_rgb.shape[1], seal_rgb.shape[0]), interpolation=cv2.INTER_AREA)
# the English: DIN Condensed Bold, small caps, tracked
def text_layer(lines, size, track):
    f = ImageFont.truetype('/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf', size); ims = []
    for t in lines:
        w = sum(f.getlength(ch) + track for ch in t); im = Image.new('L', (int(w) + 4, int(size * 1.15)), 0); d = ImageDraw.Draw(im); x = 2
        for ch in t: d.text((x, 0), ch, font=f, fill=255); x += f.getlength(ch) + track
        ims.append(np.asarray(im, np.float32) / 255.0)
    w = max(i.shape[1] for i in ims); out = np.zeros((sum(i.shape[0] for i in ims), w), np.float32); y = 0
    for i in ims: out[y:y + i.shape[0], (w - i.shape[1]) // 2:(w - i.shape[1]) // 2 + i.shape[1]] = i; y += i.shape[0]
    return out
BRUSH = C + '/english_brush_r1_gemini.jpeg'
if name == 'title' and os.path.exists(BRUSH):   # 7 Dec 2026, Fendi: "more of an Asian style script": the English brushed in sumi ink (Gemini, his plan)
    E = cv2.cvtColor(cv2.imread(BRUSH), cv2.COLOR_BGR2GRAY).astype(np.float32)
    paper = cv2.dilate(E, np.ones((41, 41), np.uint8)); paper = cv2.GaussianBlur(paper, (0, 0), 25)   # the paper's own shading, ink removed
    r = np.clip(E / np.maximum(paper, 1), 0, 1); ea = np.clip((0.88 - r) / (0.88 - 0.30), 0, 1)
    ex0, ey0, ex1, ey1 = bbox(ea, 0.3); m = 8; ea = ea[max(ey0 - m, 0):ey1 + m, max(ex0 - m, 0):ex1 + m]
    th = kh * 0.31; q = th / ea.shape[0]; ta = cv2.resize(ea, (int(round(ea.shape[1] * q)), int(round(th))), interpolation=cv2.INTER_AREA)
    TEXT_SRC = 'english_brush_r1_gemini.jpeg'
else:
    ta = text_layer(TEXT[name], int(kh * 0.115), kh * 0.022); TEXT_SRC = 'DIN Condensed Bold'

INK = np.array([16, 14, 13], np.float32)          # BGR: ink black, never pure 0
PAPER = np.array([226, 234, 238], np.float32)     # BGR: warm paper white
TEXT_LIGHT = len(sys.argv) > 6 and sys.argv[6] == 'light'; PAD = 10
ta_shadow = cv2.GaussianBlur(cv2.copyMakeBorder(ta, PAD, PAD, PAD, PAD, cv2.BORDER_CONSTANT, value=0), (0, 0), 3.0); ta_shadow = np.clip(ta_shadow * 1.6, 0, 1)
def put(canvas, alpha, layer_a, colour, x, y, gain):
    h, w = layer_a.shape; X0, Y0 = int(round(x)), int(round(y)); x0, y0 = max(X0, 0), max(Y0, 0); x1, y1 = min(X0 + w, W), min(Y0 + h, H)
    if x1 <= x0 or y1 <= y0: return
    la = layer_a[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0] * gain; col = colour[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0] if colour.ndim == 3 else colour
    A = alpha[y0:y1, x0:x1]; out_a = la + A * (1 - la); canvas[y0:y1, x0:x1] = (col * la[..., None] + canvas[y0:y1, x0:x1] * (A * (1 - la))[..., None]) / np.maximum(out_a, 1e-6)[..., None]; alpha[y0:y1, x0:x1] = out_a
def ease(t): t = float(np.clip(t, 0, 1)); return t * t * (3 - 2 * t)
os.makedirs(f'{C}/{name}', exist_ok=True); rng = np.random.default_rng(7); noise = cv2.GaussianBlur(rng.random((H, W)).astype(np.float32), (0, 0), 6); noise = (noise - noise.min()) / (noise.max() - noise.min())
if name == 'title': k_in, hold_to, fade = 6, n, 0; t_in, t_len = 12, 6
elif name == 'invasion': k_in, fade = 3, 5; hold_to = n - 2 - fade; t_in, t_len = 3, 3
else: k_in, fade = 4, 8; hold_to = 24; t_in, t_len = 4, 4
log = []
for i in range(n):
    canvas = np.zeros((H, W, 3), np.float32); alpha = np.zeros((H, W), np.float32)
    e = ease((i + 1) / k_in); sc = 1.0 + 0.14 * (1 - e)                       # the stamp: lands slightly large and settles
    out = 0.0 if i < hold_to else min((i - hold_to + 1) / max(fade, 1), 1.0)   # the ink fade (0 = held, 1 = gone)
    if out < 1.0:
        k = cv2.resize(ka, (int(round(ka.shape[1] * sc)), int(round(ka.shape[0] * sc))), interpolation=cv2.INTER_LINEAR) if sc != 1.0 else ka
        kx, ky = cx - k.shape[1] / 2, cy - k.shape[0] / 2
        def bleed(layer, x, y):                                               # ink-fade: the thin, dry parts go first, unevenly
            if out <= 0: return layer
            h, w = layer.shape; X0, Y0 = int(max(round(x), 0)), int(max(round(y), 0)); nz = np.zeros_like(layer); nn = noise[Y0:Y0 + h, X0:X0 + w]; nz[:nn.shape[0], :nn.shape[1]] = nn
            return np.clip(layer * (1 + 0.5 * out) - (0.88 + 0.12 * nz) * out * 1.5, 0, 1) * (1 - 0.35 * out)   # the ink's own thin, dry parts go first
        put(canvas, alpha, bleed(k, kx, ky), INK, kx, ky, e)
        sg = ease((i + 1 - k_in * 0.5) / k_in)                                # the seal lands just after the stroke
        sxp, syp = cx + ka.shape[1] * 0.5 - seal_a.shape[1] * 0.35, cy + ka.shape[0] * 0.5 - seal_a.shape[0] * 0.55
        put(canvas, alpha, bleed(seal_a, sxp, syp), seal_rgb.astype(np.float32), sxp, syp, sg * 0.96)
        tg = ease((i + 1 - t_in) / t_len); tx, ty = cx - ta.shape[1] / 2 - (kh * 0.05 if TEXT_SRC != 'DIN Condensed Bold' else 0), (cy + ka.shape[0] * 0.5 + seal_a.shape[0] * 0.5 + kh * 0.04) if TEXT_SRC != 'DIN Condensed Bold' else cy + ka.shape[0] * 0.5 + kh * 0.07
        if TEXT_LIGHT:                                                        # over a dark or busy picture: paper-white letters on a soft ink shadow
            put(canvas, alpha, bleed(ta_shadow, tx - PAD, ty - PAD), INK, tx - PAD, ty - PAD, tg * 0.6)
            put(canvas, alpha, bleed(ta, tx, ty), PAPER, tx, ty, tg * 0.96)
        else: put(canvas, alpha, bleed(ta, tx, ty), INK, tx, ty, tg * 0.94)
    rgba = np.dstack([np.clip(canvas, 0, 255), alpha * 255]).round().astype(np.uint8); cv2.imwrite(f'{C}/{name}/c_{i + 1:04d}.png', rgba)
    log.append(round(float(alpha.max()), 3))
json.dump({'name': name, 'frames': n, 'size': [W, H], 'centre': [cx, cy], 'kanji_height_px': kh, 'text': TEXT[name], 'peak_alpha_per_frame': log,
           'sources': ['kanji_three_r1_gemini.jpeg', 'seals_r1_gemini.jpeg', TEXT_SRC], 'grain': 'none here; the one global pass'}, open(f'{C}/{name}.json', 'w'), indent=1)
print(name, n, 'frames; kanji', ka.shape[::-1], 'seal', seal_a.shape[::-1], 'text', ta.shape[::-1], 'peak alpha first/last', log[0], log[-1])
