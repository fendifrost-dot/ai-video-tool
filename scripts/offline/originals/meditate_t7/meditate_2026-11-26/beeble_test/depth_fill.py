"""His depth relief without the cliff at his outline. $0. 29 Nov 2026.
usage: blender -b --factory-startup -P depth_fill.py -- <passes dir> <out Depth dir> <N> [grow px 48]
Beeble's depth pass also holds the wall behind him; on the relief his outline then falls back to the wall and, seen
from the side, smears into long streaks. Here every pixel OUTSIDE Beeble's alpha (eroded 2 px) takes the depth of the
nearest pixel of him (grown outward `grow` px), and beyond that his median depth. Depth INSIDE him is not touched.
Same file names, same units, EXR."""
import bpy, sys, os, numpy as np
A = sys.argv[sys.argv.index("--") + 1:]; passes, out, N = A[0], A[1], int(A[2]); GROW = int(A[3]) if len(A) > 3 else 48; ERO = int(A[4]) if len(A) > 4 else 2; os.makedirs(out, exist_ok=True)
dn = sorted(n for n in os.listdir(os.path.join(passes, "Depth")) if n.endswith(".exr")); an = sorted(n for n in os.listdir(os.path.join(passes, "Alpha")) if n.endswith(".png"))
def read(p, cs):
    im = bpy.data.images.load(p); im.colorspace_settings.name = cs; w, h = im.size; px = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im); return px.reshape(h, w, 4)
for i in range(N):
    d4 = read(os.path.join(passes, "Depth", dn[i]), "Non-Color"); a = read(os.path.join(passes, "Alpha", an[i]), "Non-Color")[..., 0] > 0.5; v = d4[..., 0].copy(); h, w = v.shape
    m = a.copy()
    for _ in range(ERO): m[1:-1, 1:-1] = m[1:-1, 1:-1] & m[:-2, 1:-1] & m[2:, 1:-1] & m[1:-1, :-2] & m[1:-1, 2:]
    med = float(np.median(v[m])); f = m.copy()
    for _ in range(GROW):
        for sl_d, sl_s in (((slice(1, None), slice(None)), (slice(None, -1), slice(None))), ((slice(None, -1), slice(None)), (slice(1, None), slice(None))), ((slice(None), slice(1, None)), (slice(None), slice(None, -1))), ((slice(None), slice(None, -1)), (slice(None), slice(1, None)))):
            take = (~f[sl_d]) & f[sl_s]; vv = v[sl_d]; vv[take] = v[sl_s][take]; ff = f[sl_d]; ff[take] = True
    v[~f] = med; o4 = np.stack([v, v, v, np.ones_like(v)], -1)
    im = bpy.data.images.new("o", w, h, alpha=False, float_buffer=True); im.colorspace_settings.name = "Non-Color"; im.pixels.foreach_set(o4.reshape(-1)); im.filepath_raw = os.path.join(out, dn[i]); im.file_format = "OPEN_EXR"; im.save(); bpy.data.images.remove(im)
    if i in (0, N // 2, N - 1): print(f"frame {i}: him {int(m.sum())} px, depth inside him {v[m].min():.4f}..{v[m].max():.4f} (median {med:.4f}), wall was {float(np.median(d4[..., 0][~a])):.4f}; inside him changed {float(np.abs(v - d4[..., 0])[m].max()):.6f}", flush=True)
print("depth frames written", N)
