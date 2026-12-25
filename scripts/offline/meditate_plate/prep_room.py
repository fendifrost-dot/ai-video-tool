"""The fight clip made ready as the room behind him, $0: registered to the plate it was animated from and balanced
to his light. The scene is fitted to him, never the reverse.
usage: prep_room.py <fight.mp4> <plate_1080.png> <out_dir> --roi x0,y0,x1,y1 --grey x0,y0,x1,y1 --target R,G,B [--frames N]

1. Registration: Seedance redraws the place a few per cent off the plate. ONE affine for the whole clip (the camera
   is locked) is measured on --roi (the still foreground: the platform and cushion) between the plate and the clip's
   first frame (ECC), checked on the last frame, and every frame is warped by it so the cushion lies where the
   Blender scene (and so his placement) says. Rows the warp leaves empty are filled from the frame's own edge.
2. Balance: per-channel gain in linear light so the clip's --grey patch (the cushion's top, first frame) reads
   --target (the same patch's level, with his take's white ratios). One gain for the clip.
Writes <out_dir>/f_0001.png ... (8-bit) and prep_room.json."""
# Ported from originals/meditate_t7/meditate_2026-11-26/lane/prep_room.py
# Usage: python prep_room.py --shot examples/prep_room.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
shot, _args = settings.load("meditate_plate", "prep_room")
MS, S = shot.method, shot.free
import argparse, json, os, subprocess
import numpy as np, cv2
import types
A = types.SimpleNamespace(fight=str(shot.path("fight_video")), plate=str(shot.path("plate")), out=str(shot.out("out_dir")), roi=S["roi"], grey=S.get("grey", ""), target=S.get("target", ""), frames=int(S.get("frames", 0)), exclude=str(shot.path("exclude_mask")) if S.get("exclude_mask") else "", match=S.get("match", "")); os.makedirs(A.out, exist_ok=True)
plate = cv2.imread(A.plate); H, W = plate.shape[:2]
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
raw = subprocess.run([settings.ffmpeg(), "-loglevel", "error", "-i", A.fight, "-vf", f"scale={W}:{H}:flags=lanczos", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True).stdout
fr = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3); N = len(fr) if not A.frames else min(A.frames, len(fr))
x0, y0, x1, y1 = (int(v) for v in A.roi.split(","))
g = lambda im: cv2.cvtColor(im[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
def ecc(a, b):
    M = np.eye(2, 3, dtype=np.float32)
    cc, M = cv2.findTransformECC(g(a), g(b), M, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, MS["ecc_iterations"], MS["ecc_eps"]), None, MS["ecc_gauss"])
    # the transform was found in ROI coordinates: move it to whole-frame coordinates
    T = np.array([[1, 0, x0], [0, 1, y0], [0, 0, 1.0]]); M3 = T @ np.vstack([M, [0, 0, 1]]) @ np.linalg.inv(T); return float(cc), M3[:2].astype(np.float32)
cc, M = ecc(plate, fr[0]); ccl, Ml = ecc(plate, fr[N - 1])
drift = float(np.abs(M - Ml).max())
gx0, gy0, gx1, gy1 = (int(v) for v in (A.match or A.grey).split(","))
warp = lambda im: cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_LANCZOS4 | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
w0 = warp(fr[0])
if A.match:      # mean light over the region, per channel, in linear light (a mean is steadier than one dark median)
    keep = np.ones((gy1 - gy0, gx1 - gx0), bool)
    if A.exclude:
        ex = cv2.dilate((cv2.imread(A.exclude, cv2.IMREAD_GRAYSCALE) > 0).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (MS["exclude_grow_kernel"], MS["exclude_grow_kernel"]))) > 0; keep = ~ex[gy0:gy1, gx0:gx1]
    pl_ = lin(w0[gy0:gy1, gx0:gx1][keep].astype(np.float32) / 255).mean(0)[::-1]; tl_ = lin(plate[gy0:gy1, gx0:gx1][keep].astype(np.float32) / 255).mean(0)[::-1]
    print("match region pixels used:", int(keep.sum()))
    gain = tl_ / pl_; patch = srgb(pl_) * 255; tgt = srgb(tl_) * 255
else:
    patch = np.median(w0[gy0:gy1, gx0:gx1].reshape(-1, 3), 0)[::-1]            # RGB
    tgt = np.array([float(v) for v in A.target.split(",")]); gain = lin(tgt / 255) / lin(patch / 255)
for i in range(N):
    w = warp(fr[i]).astype(np.float32) / 255
    o = srgb(np.clip(lin(w) * gain[::-1], 0, 1))
    cv2.imwrite(os.path.join(A.out, f"f_{i + 1:04d}.png"), (o * 255).round().astype(np.uint8))
_o = cv2.imread(os.path.join(A.out, "f_0001.png"))[gy0:gy1, gx0:gx1]
chk = srgb(lin((_o[keep] if A.match else _o.reshape(-1, 3)).astype(np.float32) / 255).mean(0)[::-1]) * 255
json.dump({"affine_plate_to_clip": M.tolist(), "ecc_first": cc, "ecc_last": ccl, "affine_change_first_to_last": drift, "grey_patch_before": np.asarray(patch).tolist(),
           "target": tgt.tolist(), "gain_rgb_linear": gain.tolist(), "grey_patch_after": np.asarray(chk).tolist(), "frames": N}, open(os.path.join(A.out, "prep_room.json"), "w"), indent=1)
print(f"frames {N}; plate->clip affine {np.round(M, 4).tolist()} (ecc {cc:.4f}); last frame differs by {drift:.4f}; patch {np.round(patch, 0)} -> {np.round(chk, 0)} (plate {np.round(tgt, 0)}) (gain {np.round(gain, 3)})")
