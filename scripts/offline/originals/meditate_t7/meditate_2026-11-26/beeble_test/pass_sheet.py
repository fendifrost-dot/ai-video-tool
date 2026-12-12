"""Beeble VFX passes of his take shown on one sheet, and Beeble's matte measured against ours, $0. 29 Nov 2026.
usage: pass_sheet.py <passes dir (Source/ Alpha/ BaseColor/ Normal/ Roughness/ Specular/ Metallic/ Depth/)> <our alpha dir f_%04d.png>
                     <crop x0,y0 of the 4K take> <out sheet.mp4> <out still.jpg> <out edges.mp4>
Sheet: 8 tiles, each 576x1024 (half of Beeble's 1152x2048), 4 x 2, a label bar on each; every frame, 24 fps, no loop.
Edges: his outline at 3x (nearest neighbour) laid straight over black and over mid grey, ours beside Beeble's, every frame.
Prints, per frame then summed: IoU of the two mattes (threshold 0.5), partial pixels (0.05-0.95), frame-to-frame matte
change (sum |d alpha|), the normal pass's frame-to-frame change on the wall, his chest and his face.
The passes come from a download: this script only READS them (run with python -I)."""
import sys, os, subprocess, glob, numpy as np, cv2
pd, our, xy, out, still, edges = sys.argv[1:7]; X0, Y0 = map(int, xy.split(",")); W, H = 1152, 2048
names = ["Source", "Alpha", "BaseColor", "Normal", "Roughness", "Specular", "Metallic", "Depth"]
N = len(glob.glob(os.path.join(pd, "Alpha", "Alpha_*.png")))
def depth(i):
    p = os.path.join(pd, "Depth", "Depth_%06d.exr" % i)
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", "gbrpf32le", "-"], stdout=subprocess.PIPE).stdout
    return np.frombuffer(raw, np.float32).reshape(3, H, W)[0]
def tile(name, i):
    if name == "Depth": d = depth(i); im = cv2.cvtColor((np.clip(d, 0, 1) * 255).astype(np.uint8), cv2.COLOR_GRAY2BGR)
    else: im = cv2.imread(os.path.join(pd, name, "%s_%06d.png" % (name, i)))
    im = cv2.resize(im, (576, 1024), interpolation=cv2.INTER_AREA); cv2.rectangle(im, (0, 0), (576, 38), (0, 0, 0), -1)
    cv2.putText(im, name, (12, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.85, (255, 255, 255), 2); return im
enc = lambda path, w, h: subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", "24", "-i", "-", "-c:v", "libx264", "-crf", "17", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path], stdin=subprocess.PIPE)
vs = enc(out, 2304, 2048); ve = None
iou = []; partB = []; partO = []; dB = []; dO = []; only_b = []; only_o = []; nrm = {"wall": [], "chest": [], "face": []}; pa = po = pn = None; box = None
for i in range(1, N + 1):
    fr = np.vstack([np.hstack([tile(n, i) for n in names[:4]]), np.hstack([tile(n, i) for n in names[4:]])]); vs.stdin.write(fr.tobytes())
    if i == N // 2: cv2.imwrite(still, fr, [cv2.IMWRITE_JPEG_QUALITY, 90])
    a = cv2.imread(os.path.join(pd, "Alpha", "Alpha_%06d.png" % i), 0).astype(np.float32) / 255
    o = cv2.imread(os.path.join(our, "f_%04d.png" % i), 0)[Y0:Y0 + H, X0:X0 + W].astype(np.float32) / 255
    src = cv2.imread(os.path.join(pd, "Source", "Source_%06d.png" % i)).astype(np.float32); nm = cv2.imread(os.path.join(pd, "Normal", "Normal_%06d.png" % i)).astype(np.float32)
    A, O = a > 0.5, o > 0.5; iou.append((A & O).sum() / max((A | O).sum(), 1)); only_b.append(int((A & ~O).sum())); only_o.append(int((O & ~A).sum()))
    partB.append(int(((a > 0.05) & (a < 0.95)).sum())); partO.append(int(((o > 0.05) & (o < 0.95)).sum()))
    if box is None:
        ys, xs = np.nonzero(A); top, cx = ys.min(), int(xs[ys < ys.min() + 200].mean())     # his head: top of the matte
        box = {"face": (top + 90, top + 330, cx - 110, cx + 110), "chest": (top + 520, top + 760, cx - 150, cx + 150), "wall": (60, 400, 60, 400)}
        hx0, hy0 = max(cx - 190, 0), max(top - 40, 0); print("his head top row", top, "centre col", cx, "regions", box)
    if pa is not None:
        dB.append(float(np.abs(a - pa).sum())); dO.append(float(np.abs(o - po).sum()))
        for k, (r0, r1, c0, c1) in box.items(): nrm[k].append(float(np.abs(nm[r0:r1, c0:c1] - pn[r0:r1, c0:c1]).mean()))
    pa, po, pn = a, o, nm
    # his head and shoulders at 3x, straight over black and over mid grey: ours | Beeble's
    c = src[hy0:hy0 + 380, hx0:hx0 + 380]; rows = []
    for bg in (0.0, 128.0):
        row = []
        for m in (o, a):
            mm = m[hy0:hy0 + 380, hx0:hx0 + 380, None]; row.append(cv2.resize(np.clip(c * mm + bg * (1 - mm), 0, 255).astype(np.uint8), (1140, 1140), interpolation=cv2.INTER_NEAREST))
        rows.append(np.hstack(row))
    ef = np.vstack(rows)[:, :, :]; ef = cv2.resize(ef, (1520, 1520), interpolation=cv2.INTER_AREA)
    cv2.putText(ef, "our matte", (16, 40), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (255, 255, 255), 2); cv2.putText(ef, "Beeble's matte", (776, 40), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (255, 255, 255), 2)
    if ve is None: ve = enc(edges, 1520, 1520)
    ve.stdin.write(ef.tobytes())
vs.stdin.close(); vs.wait(); ve.stdin.close(); ve.wait()
med = lambda v: float(np.median(v))
print(f"{N} frames")
print(f"matte IoU ours vs Beeble: median {med(iou):.4f}, min {min(iou):.4f}; Beeble-only px median {med(only_b):.0f} (max {max(only_b)}), ours-only {med(only_o):.0f} (max {max(only_o)})")
print(f"partial pixels per frame (0.05-0.95): Beeble {med(partB):.0f}, ours {med(partO):.0f}")
print(f"matte change frame to frame (sum |d alpha|): Beeble median {med(dB):.0f}, max {max(dB):.0f}; ours median {med(dO):.0f}, max {max(dO):.0f}")
for k in nrm: print(f"normal pass, frame-to-frame change on {k}: median {med(nrm[k]):.2f}, max {max(nrm[k]):.2f} levels")
