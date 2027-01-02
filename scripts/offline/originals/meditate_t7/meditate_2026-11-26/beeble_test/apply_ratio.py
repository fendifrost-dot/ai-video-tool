"""TEST T3, step 2: the light ratio (relight.py ratio, in the take's crop) carried onto HIS CARD PASS, $0. 29 Nov 2026.
usage: apply_ratio.py <ratio dir r_%04d.png | colour dir b_%04d.png> <fg4k dir> <take alpha dir> <out fg dir> <N> [replace]
His card pass (terrace_set2.py --pass fg: 16-bit RGBA, 2160x3840, his take through the moving camera) is NOT re-made:
its colour is multiplied, in linear light, by the ratio moved to the same place. Alpha is copied untouched.
Where the take lands in the card pass: the take -> his placed frame is one fixed turn and shift (3.518 deg, measured
by ECC on the mattes, then nudged to the best overlap on frame 1); placed frame -> each frame of the move is the
homography of track.json's four points (frame 1 -> frame i). Printed: the overlap of the take's matte, moved this
way, with the card pass's own alpha (frames 1, mid, last). The ratio is a smooth field (normals blurred 1.5 px), so a
pixel or two of error in the mapping moves nothing visible."""
import sys, os, json, shutil, numpy as np, cv2
rdir, fg, adir, out, N = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5]); REPLACE = len(sys.argv) > 6 and sys.argv[6] == "replace"; X0, Y0, W, H = 436, 1400, 1152, 2048
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
t = json.load(open(os.path.join(fg, "track.json"))); os.makedirs(out, exist_ok=True); shutil.copy(os.path.join(fg, "track.json"), os.path.join(out, "track.json"))
c, s = np.cos(np.radians(3.518)), np.sin(np.radians(3.518)); Rin = np.array([[c, s], [-s, c]]); tt = np.array([214.89868, -63.607952])
def E(dx=0.0, dy=0.0): m = np.eye(3); m[:2, :2] = Rin; m[:2, 2] = -Rin @ tt + np.array([dx, dy]); return m
ta = cv2.imread(os.path.join(adir, "f_0001.png"), 0); fa = (cv2.imread(os.path.join(fg, "f_0001.png"), cv2.IMREAD_UNCHANGED)[..., 3] >> 8).astype(np.uint8) > 127
best = (0, 0.0, 0.0)
for dx in np.arange(-6, 6.5, 1.0):
    for dy in np.arange(-6, 6.5, 1.0):
        w = cv2.warpAffine(ta, E(dx, dy)[:2], (2160, 3840), flags=cv2.INTER_LINEAR) > 127; iou = (w & fa).sum() / (w | fa).sum()
        if iou > best[0]: best = (iou, dx, dy)
E0 = E(best[1], best[2]); print(f"take -> placed frame: nudge {best[1]:+.0f},{best[2]:+.0f} px, matte overlap on frame 1 {best[0]:.4f}")
p1 = np.array(t["per_frame"][0], np.float32) * 2
for i in range(1, N + 1):
    Hm = cv2.getPerspectiveTransform(p1, np.array(t["per_frame"][i - 1], np.float32) * 2) @ E0
    f = cv2.imread(os.path.join(fg, "f_%04d.png" % i), cv2.IMREAD_UNCHANGED); o = f.copy()
    if REPLACE:                                                            # B: the card's colour is REPLACED by the lit-again base colour (one cubic resampling); alpha kept
        b = cv2.imread(os.path.join(rdir, "b_%04d.png" % i), cv2.IMREAD_UNCHANGED).astype(np.float32); full = np.zeros((3840, 2160, 3), np.float32); full[Y0:Y0 + H, X0:X0 + W] = b
        o[..., :3] = np.clip(cv2.warpPerspective(full, Hm, (2160, 3840), flags=cv2.INTER_CUBIC), 0, 65535).round().astype(np.uint16)
    else:
        r = cv2.imread(os.path.join(rdir, "r_%04d.png" % i), cv2.IMREAD_UNCHANGED).astype(np.float32) / 32768.0
        full = np.ones((3840, 2160, 3), np.float32); full[Y0:Y0 + H, X0:X0 + W] = r
        rw = cv2.warpPerspective(full, Hm, (2160, 3840), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(1, 1, 1))
        o[..., :3] = (np.clip(srgb(lin(f[..., :3].astype(np.float32) / 65535) * rw), 0, 1) * 65535).round().astype(np.uint16)
    cv2.imwrite(os.path.join(out, "f_%04d.png" % i), o, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    if i in (1, N // 2, N):
        w = cv2.warpPerspective(cv2.imread(os.path.join(adir, "f_%04d.png" % i), 0), Hm, (2160, 3840)) > 127; a = (f[..., 3] >> 8) > 127
        ch = np.abs(o[..., :3].astype(np.float32) - f[..., :3].astype(np.float32))[a] / 257; print(f"frame {i}: matte overlap {(w & a).sum() / (w | a).sum():.4f}; his card's colour moved by mean {ch.mean():.2f}, 99 % {np.percentile(ch, 99):.1f}, max {ch.max():.0f} levels of 255; alpha identical: {bool((o[..., 3] == f[..., 3]).all())}")
print("card frames written", N)
