"""The performance-match grade on a shot's ungrained comp, $0: gains, Lab chroma, one grain pass last.

usage: perfmatch_rap.py --shot S  (shot_dir, k0, k1, static_sky; optional face_gain, face_lift false = keep
his face as relit, the old PERFMATCH_NO_FACE_LIFT=1). Writes shot_dir/graded_d1/f_####.png (720x1280).
"""
import json
import subprocess

import cv2
import numpy as np

import _common
from perfgrade import H, W, grade_pre, sm, stable_alpha, stable_sky, temporal_plate, toLin


def face_matte(img, A, frac, hp_full=None):
    a = A[..., 0] > 0.5
    ys = np.where(a.any(1))[0]
    y0, y1 = ys.min(), ys.max()
    hp = int(hp_full) if hp_full else y1 - y0
    head = np.zeros((H, W), bool)
    head[y0:y0 + int(frac * hp)] = True
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    h, s, v = (hsv[..., i].astype(np.float32) for i in range(3))
    skin = (((h <= 24) | (h >= 168)) & (s > 36) & (s < 215) & (v > 28)).astype(np.uint8)
    m = skin & head & (cv2.erode(a.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    return cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.0)[..., None]


def face_step(pre, fm, sky, p):
    out = pre.copy()
    out = out * (1 + (np.array(p["fg_gain_rgb"][::-1], np.float32) - 1) * fm)
    bp = p["black_point"]
    x = np.clip((out - bp) * 255.0 / (255.0 - bp), 0, None) * np.array(p["below_gain_rgb"][::-1], np.float32)
    m = (1 - sky) * (1 - fm)
    return out * (1 - m) + x * m


def grain(img_f, seed, amp):
    out = img_f.astype(np.float32)
    rng = np.random.default_rng(seed)
    gg = cv2.GaussianBlur(rng.normal(0, 1, (H, W)).astype(np.float32), (0, 0), 0.6)
    gg /= (gg.std() + 1e-8)
    Y = cv2.cvtColor(np.clip(out, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    return np.clip(np.round(out + (gg * amp * (0.6 + 0.8 * Y * (1 - Y) * 2))[..., None]), 0, 255).astype(np.uint8)


def sky_open(img):
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    h = hsv[..., 0].astype(np.float32) * 2
    s = hsv[..., 1].astype(np.float32)
    return (sm(h, 180, 195) * (1 - sm(h, 235, 250)) * sm(s, 8, 16)).astype(np.float16)


def head_heights(track_path, A, n):
    """His whole height per frame from the card track, so a cropped close-up keeps a right-sized head band."""
    try:
        tr = json.loads(track_path.read_text())["per_frame"]
        ch = [max(p[1] for p in r) - min(p[1] for p in r) for r in tr[:n]]
        full = [i for i in range(n) if (A[i][..., 0] > 0.5).any(1).nonzero()[0].max() < H - 3]
        if full and len(ch) == n:
            k = full[-1]
            ys = (A[k][..., 0] > 0.5).any(1).nonzero()[0]
            hpf = [(ys.max() - ys.min()) / ch[k] * c for c in ch]
            print("head band from his whole height: frame %d full figure, %.1f px -> frame 1 %.1f px"
                  % (k + 1, hpf[k], hpf[0]), flush=True)
            return hpf
    except Exception as e:  # as the original: no track means the visible outline
        print("head band: visible outline (", e, ")", flush=True)
    return [None] * n


def main():
    shot, _ = _common.load()
    p = shot.method["perfmatch"]
    n = _common.frames(shot)
    d = shot.path("shot_dir")
    out = _common.fresh_dir(d / "graded_d1")
    report = _common.fresh(d / "graded_d1_report.json")
    raw = subprocess.run([_common.settings.ffmpeg(), "-v", "error", "-i", str(d / "comp_d1.mp4"), "-vf",
                          f"scale={W}:{H}:flags=area+accurate_rnd+full_chroma_int", "-f", "rawvideo", "-pix_fmt",
                          "bgr24", "-"], stdout=subprocess.PIPE, check=True).stdout
    U = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)
    if len(U) != n:
        raise SystemExit("the comp has %d frames, not %d" % (len(U), n))
    U = [u.copy() for u in U]
    alpha = []
    for i in range(1, n + 1):
        a = cv2.imread(str(d / "fg4k_d1" / f"f_{i:04d}.png"), cv2.IMREAD_UNCHANGED)[:, :, 3]
        a = cv2.resize(a, (W, H), interpolation=cv2.INTER_AREA)
        alpha.append((a / 257.0).round().astype(np.uint8) if a.dtype == np.uint16 else a)
    lo, hi = p["sky_ramp_rows"]
    ramp = (1 - sm(np.arange(H, dtype=np.float32), lo * H, hi * H))[:, None, None]
    SKY = [k * ramp for k in stable_sky([sky_open(f) for f in U], static=bool(shot.free["static_sky"]))]
    A = stable_alpha(alpha)
    PLATE = temporal_plate(U)
    HPF = head_heights(d / "fg4k_d1" / "track.json", A, n)
    FM = [face_matte(U[i], A[i], p["head_band"], HPF[i]) for i in range(n)]
    if not shot.free.get("face_lift", True):
        FM = [np.zeros_like(f) for f in FM]
        print("face lift off", flush=True)
    lum = None
    if "face_gain" in shot.free:
        FACE = float(shot.free["face_gain"])
    else:
        lum = float(np.median([(toLin(U[i]) @ np.array([0.0722, 0.7152, 0.2126], np.float32))[FM[i][..., 0] > 0.5].mean()
                               for i in range(0, n, max(1, n // 12))]))
        FACE = p["face_gain"]
    print("face luma (linear, ungrained comp) %s -> face gain %.3f" % ("%.4f" % lum if lum else "given", FACE),
          flush=True)
    rep = []
    for i in range(n):
        pre = grade_pre(U[i], A[i], SKY[i], p["levers"], face_gain=FACE, plate=PLATE[i])
        g = grain(face_step(pre, FM[i], SKY[i], p), p["grain_seed"] + i, p["grain_amp"])
        cv2.imwrite(str(out / f"f_{i + 1:04d}.png"), g, [cv2.IMWRITE_PNG_COMPRESSION, 3])
        if i % max(1, n // 6) == 0:
            f = FM[i][..., 0] > 0.5
            s = SKY[i][..., 0] > 0.95
            gg = cv2.cvtColor(g, cv2.COLOR_BGR2GRAY)
            rep.append(dict(frame=i + 1, face_rgb=g[f][:, ::-1].mean(0).round(1).tolist(),
                            sky_rgb=(g[s][:, ::-1].mean(0).round(1).tolist() if s.sum() else None),
                            darkest5=round(float(np.sort(gg.ravel())[:int(0.05 * gg.size)].mean()), 1)))
    report.write_text(json.dumps(dict(face_gain=FACE, face_luma=lum, static_sky=bool(shot.free["static_sky"]),
                                      frames=n, targets_from_Y2=p["targets_from_Y2"], samples=rep), indent=1))
    for r in rep:
        print(r)
    print("graded frames:", n, "->", out)


if __name__ == "__main__":
    main()
