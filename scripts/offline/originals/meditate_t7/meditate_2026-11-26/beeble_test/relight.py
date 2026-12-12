"""TEST T3 (docs/research/INTEGRATION_DEEP_DIVE_2026-11-28.md): the SCENE's light on HIS surface, from Beeble's passes. $0.
29 Nov 2026. A DECLARED TEST: it changes his light, which the standing rule forbids; shown beside the untouched shot.
usage: relight.py fit   <passes dir> <take dir f_%04d.png> <probe.png> <probe.json> <out model.npz>
       relight.py one   <model.npz> <passes dir> <take dir> <frame> <out.jpg>
       relight.py ratio <model.npz> <passes dir> <N frames> <out dir r_%04d.png>      (16-bit, 32768 = 1.0, B,G,R)
       relight.py colour <model.npz> <passes dir> <N frames> <out dir b_%04d.png>     (B's picture, 16-bit sRGB)
WHAT IT DOES
  E_room(n)   HIS room's light by direction, read from HIS footage ON HIS HEAD (convex, unshadowed): his take over
              Beeble's base colour (= how brightly each pixel was lit), fitted over the head's surface normals with 4
              terms (a level + one direction), per colour channel, frames 1 / 60 / 120 pooled. ONE model for the clip.
  E_scene(n)  the terrace's light by direction: the grey ball at his seat rendered by terrace_layout2.py (the same
              light model that made his shadow: open sky, --skygrad 1.7, the monastery wall, the stone), put in the
              same 4 terms over the same directions.
  ratio(n)    E_scene(n) / E_room(n), scaled per channel so his mean brightness and white stay what they were.
  A  "on his own pixels":  out = take x ratio.   His pixels keep their detail, folds, shadows; only the smooth
                           direction-dependent part of the light moves.
  B  "Beeble's standard":  out = base colour x E_scene(n).   What the Blender add-on route does: his pixels are
                           replaced by Beeble's base colour, lit again. No self-shadowing.
NORMALS: Beeble's are x right, y up, z to the camera, measured from the view through the CROP's centre. The crop sits
below the lens axis, so they are turned about x until the take's own floor points up (floor -> tilt 1.2 deg, the take's
measured tilt). Printed. The passes come from a download and are only READ here (python -I)."""
import sys, os, json, numpy as np, cv2
X0, Y0, W, H = 436, 1400, 1152, 2048
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
def sh(n):
    x, y, z = n[..., 0], n[..., 1], n[..., 2]
    return np.stack([np.ones_like(x), x, y, z, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y], -1)
def sh1(n): return np.concatenate([np.ones_like(n[..., :1]), n], -1)
def normals(pd, i, th):
    n = cv2.imread(os.path.join(pd, "Normal", "Normal_%06d.png" % i)).astype(np.float32)[..., ::-1] / 255 * 2 - 1
    n = cv2.GaussianBlur(n, (0, 0), 1.5); n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-4)
    c, s = np.cos(th), np.sin(th); y = n[..., 1] * c - n[..., 2] * s; z = n[..., 1] * s + n[..., 2] * c
    return np.stack([n[..., 0], y, z], -1)
def floor_turn(pd):
    n = cv2.imread(os.path.join(pd, "Normal", "Normal_000001.png")).astype(np.float32)[..., ::-1] / 255 * 2 - 1
    f = n[1900:2040, 100:500].reshape(-1, 3).mean(0); return float(np.arctan2(f[2], f[1]) - np.radians(1.2))
rd = lambda pd, name, i: cv2.imread(os.path.join(pd, name, "%s_%06d.png" % (name, i)))
take = lambda td, i: cv2.imread(os.path.join(td, "f_%04d.png" % i))[Y0:Y0 + H, X0:X0 + W]
def solid(pd, i): a = rd(pd, "Alpha", i)[..., 0]; return cv2.erode((a > 250).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
mode = sys.argv[1]
if mode == "fit":
    pd, td, probe, pj, out = sys.argv[2:7]; th = floor_turn(pd); print(f"Beeble's normals turned {np.degrees(th):.1f} deg about x (floor made level)")
    # HIS ROOM'S LIGHT is read on HIS HEAD only: a convex, unshadowed surface (the way read_ball.py reads it). The whole
    # body was tried first and is wrong: his lap and sleeves sit in his own shade, and the fit took that shade for a
    # direction (it made "up" 25 % darker than "to the camera" where his head's dome reads 0.996).
    Bs, Ss, Ns = [], [], []
    for i in (1, 60, 120):
        n = normals(pd, i, th); T = lin(take(td, i).astype(np.float32) / 255); A = lin(rd(pd, "BaseColor", i).astype(np.float32) / 255); m = solid(pd, i); top = np.nonzero(m.any(1))[0][0]
        m &= (A.min(-1) > 0.03) & (T.max(-1) < 0.95); m[top + 300:] = False
        S = (T / np.maximum(A, 1e-3))[m][::3]; Bs.append(sh1(n[m][::3])); Ss.append(S); Ns.append(n[m][::3])
    B = np.concatenate(Bs); S = np.concatenate(Ss); NH = np.concatenate(Ns); keep = np.ones(len(B), bool); cr = np.zeros((3, 4))
    for it in range(4):
        for c in range(3): cr[c] = np.linalg.lstsq(B[keep], S[keep, c], rcond=None)[0]
        res = S - B @ cr.T; sd = res[keep].std(0); keep = (np.abs(res) < 2.0 * sd).all(-1)
    print(f"his room's light from {len(B)} pixels of his head (kept {keep.mean() * 100:.0f} %); 4 terms (level + one direction) explain, per channel B,G,R:", np.round(1 - res[keep].var(0) / S[keep].var(0), 3))
    J = json.load(open(pj))["ball"]; im = lin(cv2.imread(probe).astype(np.float32) / 255); k = im.shape[1] / 1080.0; cx, cy, r = J["cx"] * k, J["cy"] * k, J["r"] * k
    yy, xx = np.mgrid[:im.shape[0], :im.shape[1]]; dx, dy = (xx - cx) / r, -(yy - cy) / r; mb = dx * dx + dy * dy < 0.90 ** 2
    nb = np.stack([dx[mb], dy[mb], np.sqrt(1 - dx[mb] ** 2 - dy[mb] ** 2)], -1); c9 = np.zeros((3, 9)); cs = np.zeros((3, 4))
    for c in range(3): c9[c] = np.linalg.lstsq(sh(nb), im[mb][:, c] / 0.5, rcond=None)[0]
    print(f"terrace probe ball: centre {cx:.1f},{cy:.1f} r {r:.1f} px, {mb.sum()} px; 9-term fit error {np.abs(sh(nb) @ c9.T - im[mb] / 0.5).mean():.4f} of mean {(im[mb] / 0.5).mean():.3f}")
    for c in range(3): cs[c] = np.linalg.lstsq(sh1(NH[keep]), sh(NH[keep]) @ c9[c], rcond=None)[0]      # the terrace's light put in the SAME 4 terms, over the SAME directions (his head's)
    # check against the direct readings (read_ball.py bands on a ball): dome left/right and top/forehead
    g = np.linspace(-1, 1, 401); bx, by = np.meshgrid(g, -g); inb = bx * bx + by * by < 0.97 ** 2; bn = np.stack([bx, by, np.sqrt(np.clip(1 - bx * bx - by * by, 0, None))], -1); row = (1 - by) / 2; half = np.sqrt(np.clip(1 - by * by, 0, None))
    band = inb & (row > 0.06) & (row < 0.30) & (np.abs(bx) < 0.76 * half); cw = inb & (np.abs(bx) < 0.38)
    for nm, cf, direct in (("his room", cr, "1.104 / 0.996 on his head in the take"), ("terrace", cs, "1.204 / 1.061 on the probe ball")):
        L = np.clip(sh1(bn) @ cf.T, 0, None) @ np.array([0.0722, 0.7152, 0.2126]); print(f"  {nm}: model's dome left/right {L[band & (bx < 0)].mean() / L[band & (bx > 0)].mean():.3f}, top/forehead {L[cw & (row > 0.06) & (row < 0.18)].mean() / L[cw & (row > 0.24) & (row < 0.36)].mean():.3f}   (read directly: {direct})")
    # one scale per channel: his mean brightness and white are held (frame 60)
    n = normals(pd, 60, th); m = solid(pd, 60); Bn = sh1(n[m]); ratio = np.clip(Bn @ cs.T, 0.02, None) / np.clip(Bn @ cr.T, 0.02, None)
    T = lin(take(td, 60).astype(np.float32) / 255)[m]; kA = T.mean(0) / (T * ratio).mean(0); A = lin(rd(pd, "BaseColor", 60).astype(np.float32) / 255)[m]; kB = T.mean(0) / (A * np.clip(Bn @ cs.T, 0.02, None)).mean(0)
    np.savez(out, room=cr, scene=cs, kA=kA, kB=kB, th=th); rr = ratio * kA; L = rr @ np.array([0.0722, 0.7152, 0.2126])
    print("scale per channel B,G,R: A", np.round(kA, 3), " B", np.round(kB, 3))
    print("ratio over his solid pixels (luminance): 1 % {:.3f}, 10 % {:.3f}, median {:.3f}, 90 % {:.3f}, 99 % {:.3f}".format(*np.percentile(L, [1, 10, 50, 90, 99])))
    for nm, v in {"facing the camera": (0, 0, 1), "frame left": (-0.7, 0, 0.714), "frame right": (0.7, 0, 0.714), "up": (0, 0.8, 0.6), "down": (0, -0.8, 0.6)}.items():
        b = sh1(np.array(v, np.float32)[None]); er, es = (b @ cr.T)[0], (b @ cs.T)[0]; print(f"  {nm:18s} room B,G,R {np.round(er, 3)}  terrace {np.round(es, 3)}  ratio {np.round(es / er * kA, 3)}")
else:
    M = np.load(sys.argv[2]); pd = sys.argv[3]; th = float(M["th"])
    def ratio_of(i):
        Bn = sh1(normals(pd, i, th)); Es = np.clip(Bn @ M["scene"].T, 0.02, None); return np.clip(Es / np.clip(Bn @ M["room"].T, 0.02, None) * M["kA"], 0.6, 1.6), Es
    if mode == "one":
        td, i, out = sys.argv[4], int(sys.argv[5]), sys.argv[6]; t8 = take(td, i); T = lin(t8.astype(np.float32) / 255); r, Es = ratio_of(i)
        a = rd(pd, "Alpha", i).astype(np.float32) / 255; A = lin(rd(pd, "BaseColor", i).astype(np.float32) / 255)
        oA = (np.clip(srgb(T * r), 0, 1) * 255).round().astype(np.uint8); oB = (np.clip(srgb(A * Es * M["kB"]), 0, 1) * 255).round().astype(np.uint8)
        g = np.full_like(t8, 118); cut = lambda im: (im * a + g * (1 - a)).astype(np.uint8); rv = cv2.cvtColor((np.clip((r @ np.array([0.0722, 0.7152, 0.2126], np.float32) - 0.5) / 1.0, 0, 1) * 255).astype(np.uint8), cv2.COLOR_GRAY2BGR)
        tiles = [cut(t8), cut(oA), cut(oB), cut(rv)]
        for t, nm in zip(tiles, ["his take, untouched", "A: scene light on his own pixels", "B: Beeble base colour, lit again", "ratio (grey = no change)"]): cv2.putText(t, nm, (14, 44), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2)
        cv2.imwrite(out, np.hstack(tiles), [cv2.IMWRITE_JPEG_QUALITY, 92]); print("wrote", out)
    elif mode == "ratio":
        N, od = int(sys.argv[4]), sys.argv[5]; os.makedirs(od, exist_ok=True)
        for i in range(1, N + 1): cv2.imwrite(os.path.join(od, "r_%04d.png" % i), np.clip(ratio_of(i)[0] * 32768, 0, 65535).round().astype(np.uint16), [cv2.IMWRITE_PNG_COMPRESSION, 1])
        print("ratio frames", N)
    elif mode == "colour":                                                 # B: Beeble's base colour lit again, 16-bit sRGB, the take's crop
        N, od = int(sys.argv[4]), sys.argv[5]; os.makedirs(od, exist_ok=True)
        for i in range(1, N + 1):
            A = lin(rd(pd, "BaseColor", i).astype(np.float32) / 255); cv2.imwrite(os.path.join(od, "b_%04d.png" % i), (np.clip(srgb(A * ratio_of(i)[1] * M["kB"]), 0, 1) * 65535).round().astype(np.uint16), [cv2.IMWRITE_PNG_COMPRESSION, 1])
        print("colour frames", N)
