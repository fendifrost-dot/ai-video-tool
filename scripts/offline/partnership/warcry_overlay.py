# Port of originals/partnership/work/handoff_grokbot_war_cry_2026-11-22/08_how_the_first_pass_was_built.py
# (same bytes as work/storm_wacker_1m27/warcry/overlay/build_warcry_overlay.py)
# Maths unchanged. Locked numbers: method_settings/; per-shot values: --shot (see README.md).
"""War cry overlay that bursts into the storm (Fendi, 22 Nov 2026: 'The war cry goes directly after I say clean with my partner
them not on it. And it's not going to be in the scene it's going to be an overlay that transitions into the final scene';
'War cry and then it's like the final scene explodes out of my head and starts a storm').
usage: warcry_overlay.py --shot SHOT.json [--work DIR]
His pixels are his take's own (no grade): alpha-over with the matte eroded 1 px and feathered (sigma 1.2).
From frame `burst` the storm scene opens out of the top of his head: a ragged, growing opening, the storm picture
zooming out of that point, a short cold flash and a bright rim. $0, offline; a FIRST PASS of the transition."""
import subprocess, numpy as np, cv2
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
SH, _ = settings.load("partnership", "warcry_overlay"); C = SH.method; FF = settings.ffmpeg()
fgp, alp, bgp, stp = (str(SH.path(k)) for k in ("foreground", "alpha", "background", "storm")); bg0 = int(SH.free["background_first_frame"])
out = str(SH.out("output")); N = int(SH.free["frames"]); FE = int(SH.free["burst_frame"])
W, H = C["width"], C["height"]
def read(p, gray=False, vf=""):
    f = (vf + "," if vf else "") + f"scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,crop={W}:{H}"
    raw = subprocess.run([FF, "-v", "error", "-i", p, "-vf", f, "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "gray" if gray else "bgr24", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape((-1, H, W) if gray else (-1, H, W, 3))
fg = read(fgp); al = read(alp, gray=True); bg = read(bgp, vf=f"select='gte(n,{bg0})',setpts=N/{C['fps']}/TB"); st = read(stp)
print("fg", len(fg), "alpha", len(al), "bg", len(bg), "storm", len(st))
assert len(fg) == len(al) and len(bg) >= N and len(st) >= N - FE
k3 = np.ones((C["matte_erode_px"],) * 2, np.uint8)
def alpha_of(k):
    a = cv2.erode(al[k], k3); a = cv2.GaussianBlur(a, (0, 0), C["matte_feather_sigma"]).astype(np.float32) / 255
    return np.clip((a - C["matte_floor"]) / C["matte_span"], 0, 1)
# where the storm comes out: the top-centre of his head on the burst frame (top 6 % of the matte's height, its median x)
a = alpha_of(min(FE, len(al) - 1)); ys, xs = np.where(a > 0.6); y0 = ys.min(); band = ys < y0 + max(12, int(0.06 * (ys.max() - y0)))
hx, hy = float(np.median(xs[band])), float(y0 + 30); print("burst point", round(hx), round(hy))
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); dist = np.hypot(xx - hx, yy - hy); theta = np.arctan2(yy - hy, xx - hx)
rmax = float(dist.max()); rng = np.random.default_rng(C["noise_seed"])
noise = sum(rng.uniform(0.4, 1.0) * np.sin(theta * f + rng.uniform(0, 6.28)) for f in (2, 3, 5, 7, 11)) / 3.5   # ragged edge, fixed in angle
DUR = C["burst_frames"]
enc = subprocess.Popen([FF, "-v", "error", "-n", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(C["fps"]), "-i", "-", "-an",
                        "-c:v", "libx264", "-crf", str(C["crf"]), "-preset", C["preset"], "-pix_fmt", C["pix_fmt"], out], stdin=subprocess.PIPE)
for k in range(N):
    frame = bg[k].astype(np.float32)
    if k < len(fg):
        a = alpha_of(k)[..., None]; frame = frame * (1 - a) + fg[k].astype(np.float32) * a
    if k >= FE:
        t = min(1.0, (k - FE + 1) / DUR); e = 1 - (1 - t) ** 3                       # ease out
        S0 = st[k - FE].astype(np.float32)
        z = 1 + C["zoom_out_from"] * (1 - e)                                                        # the storm picture comes out of the point, zooming out
        def zoomed(zz):
            M = np.float32([[zz, 0, hx * (1 - zz)], [0, zz, hy * (1 - zz)]]); return cv2.warpAffine(S0, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        S = zoomed(z) if e > 0.8 else (zoomed(z) + zoomed(z * 1.05) + zoomed(z * 1.10)) / 3     # a little zoom blur while it rushes out
        R = e * rmax * 1.15; edge = R * (1 + C["ragged_amount"] * noise * (1 - 0.5 * e))
        m = np.clip((edge - dist) / (60 + 220 * e) + 0.5, 0, 1); m = m * m * (3 - 2 * m)
        rim = np.exp(-((dist - edge) / (40 + 120 * e)) ** 2) * (1 - e) * C["rim_gain"]
        flash = np.exp(-(dist / (120 + 500 * t)) ** 2) * max(0.0, 1 - t * 4) * C["flash_gain"]
        sheet = max(0.0, 1 - t * 5) * C["sheet_gain"]                                           # the whole picture lit for two frames, like lightning
        frame = frame * (1 - m[..., None]) + S * m[..., None]
        glow = (rim + flash + sheet)[..., None] * np.float32(C["glow_bgr"])        # cold white, BGR
        frame = frame + glow
    enc.stdin.write(np.clip(frame, 0, 255).astype(np.uint8).tobytes())
enc.stdin.close(); enc.wait(); print("wrote", out, N)
