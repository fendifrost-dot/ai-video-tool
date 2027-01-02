"""A2 on camera 6550 (7 Dec 2026), $0: his real take (cushion decorated, Beeble matte) over the 6550 terrace plate, one
lens push centred on him, at 4K. Same camera as the plate (solved place, same lens), so he goes in at his own pixels,
no scale, no move. His colour = A1's relight+grade read as a 3D table (look/fit_look_lut.py) after an exposure trim
(the robe reads 1.15x brighter on 6550 than on 6547). The plate is brought to his exposure as in finish_rap.sh (G).
A soft contact shadow lies under the cushion's front edge. Output: comp_d1.mp4 (x264 crf 16 as the compositor) and
fg4k_d1/f_####.png (his matte after the push, for perfmatch_rap.py), comp4k/f_####.png.
usage: comp_a2.py <plate frames dir (1080x1920, p_####.jpg/png, one per frame)> <n> <zoom0> <zoom1> <cx> <cy> [exposure 0.87] [shadow 0.45]"""
import sys, os, glob, subprocess, numpy as np, cv2
from scipy.ndimage import map_coordinates
A = sys.argv; PD, n, z0, z1, cx, cy = A[1], int(A[2]), float(A[3]), float(A[4]), float(A[5]), float(A[6])
EXP = float(A[7]) if len(A) > 7 else 0.87; SH = float(A[8]) if len(A) > 8 else 0.45; D = os.path.dirname(os.path.abspath(__file__))
W, H = 2160, 3840; L = np.load(os.path.join(D, "look/lut_a1_look.npy")); N = L.shape[0]
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
G = np.array([0.679, 0.724, 0.701], np.float32)
def lut(img):   # img float 0-1 BGR -> table, trilinear
    c = np.clip(img, 0, 1) * (N - 1); out = np.empty_like(img)
    co = [c[..., 0].ravel(), c[..., 1].ravel(), c[..., 2].ravel()]
    for k in range(3): out[..., k] = map_coordinates(L[..., k], co, order=1, mode="nearest").reshape(img.shape[:2])
    return out
plates = sorted(glob.glob(os.path.join(PD, "p_*.*")))
gate = np.zeros((H, W), np.float32); gate[2200:2700, 350:2000] = cv2.imread(os.path.join(D, "gate_6550.png"), 0) / 255.0
cols = np.where(gate.max(0) > 0.5)[0]; foot = np.full(W, -1.0)
for x in cols: foot[x] = np.where(gate[:, x] > 0.5)[0].max()
yy = np.arange(H, dtype=np.float32)[:, None]; dy = yy - foot[None, :]; inside = (foot[None, :] >= 0)
shadow = np.where(inside & (dy >= -6), np.exp(-np.clip(dy + 6, 0, None) / 70.0), 0).astype(np.float32)
shadow = cv2.GaussianBlur(shadow, (0, 0), 18) * (1 - gate); 
for d in ("comp4k", "fg4k_d1"): os.makedirs(os.path.join(D, d), exist_ok=True)
enc = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "24", "-i", "-", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p",
                        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", os.path.join(D, "comp_d1.mp4")], stdin=subprocess.PIPE)
for j in range(1, n + 1):
    t = (j - 1) / max(1, n - 1); e = 0.5 - 0.5 * np.cos(np.pi * t); z = z0 * (z1 / z0) ** e
    p = cv2.imread(plates[min(j, len(plates)) - 1]).astype(np.float32) / 255; p = cv2.resize(p, (W, H), interpolation=cv2.INTER_CUBIC)
    pl = lin(np.clip(p, 0, 1)) * G * (1 - SH * shadow)[..., None]
    tk = cv2.imread(os.path.join(D, "take_pillow/f_%04d.png" % j)).astype(np.float32) / 255
    him = lut(srgb(lin(tk) * EXP)); a = cv2.imread(os.path.join(D, "alpha_pillow/f_%04d.png" % j), 0).astype(np.float32) / 255
    comp = srgb(lin(him) * a[..., None] + pl * (1 - a[..., None]))
    M = np.float32([[z, 0, cx - z * cx], [0, z, cy - z * cy]])
    cz = cv2.warpAffine(comp.astype(np.float32), M, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    az = cv2.warpAffine(a, M, (W, H), flags=cv2.INTER_LINEAR)
    c8 = np.clip(cz * 255 + 0.5, 0, 255).astype(np.uint8); cv2.imwrite(os.path.join(D, "comp4k/f_%04d.png" % j), c8, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    fg = np.dstack([np.clip(cz, 0, 1), az]); cv2.imwrite(os.path.join(D, "fg4k_d1/f_%04d.png" % j), (fg * 65535).round().astype(np.uint16), [cv2.IMWRITE_PNG_COMPRESSION, 1])
    enc.stdin.write(c8[..., ::-1].tobytes())
enc.stdin.close(); enc.wait(); print("B4/B5 comp: %d frames, zoom %.2f -> %.2f about (%.0f, %.0f), exposure %.2f, shadow %.2f" % (n, z0, z1, cx, cy, EXP, SH))
