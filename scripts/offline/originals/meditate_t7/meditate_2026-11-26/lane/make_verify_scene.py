"""scene_static.json's card corners for verify_scene.py from the level_and_place.py lane, $0.
verify_scene.py pushes the approved take through roll -> texture scale -> the card's four corners. In this lane the
take reaches the shot by ONE homography (the levelling K R K^-1, then the placement scale and shift), so with roll 0
and texture scale 1 the card's corners are simply the take frame's corners pushed through that homography.
usage: make_verify_scene.py <take_solved.json> <placement.json> <prep f_0001/p_0001.png> <passes dir> --plate W,H,f,cx,cy --x X --src WxH"""
import argparse, json, os
import numpy as np, cv2
ap = argparse.ArgumentParser()
for a in ("solved", "placement", "prep1", "passes"): ap.add_argument(a)
ap.add_argument("--plate", required=True); ap.add_argument("--x", type=float, required=True); ap.add_argument("--src", default="1080x1920")
A = ap.parse_args()
SW, SH = (int(v) for v in A.src.split("x")); S = json.load(open(A.solved)); PL = json.load(open(A.placement)); k = SW / S["size"][0]
ft = S["focal_px"] * k; tilt = np.radians(S["tilt_down_deg"]); roll = np.radians(S["roll_deg"])
PW, PH, fp, pcx, pcy = (float(v) for v in A.plate.split(","))
Rx = lambda a: np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
Rz = lambda a: np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
Kt = np.array([[ft, 0, SW / 2], [0, ft, SH / 2], [0, 0, 1]]); LW, LH = SW, SH + 400
Kl = np.array([[ft, 0, LW / 2], [0, ft, LH / 2], [0, 0, 1]]); Hm = Kl @ (Rz(roll) @ Rx(tilt)).T @ np.linalg.inv(Kt)
# the placement: scale s about the level frame, his first-frame median column to --x, the horizon to the plate's
im = cv2.imread(A.prep1, cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535; a = im[..., 3:]
lv = cv2.warpPerspective(np.dstack([im[..., :3] * a, a]), Hm, (LW, LH), flags=cv2.INTER_LINEAR, borderValue=0)
x0 = float(np.median(np.nonzero(lv[..., 3] > 0.5)[1])); s = PL["scale"]
M = np.array([[s, 0, A.x - s * x0], [0, s, pcy - s * LH / 2], [0, 0, 1]]); T = M @ Hm
c = []
for u, v in ((0, SH), (SW, SH), (SW, 0), (0, 0)):            # verify_scene.py's order: UV 00, 10, 11, 01
    p = T @ np.array([u, v, 1.0]); c.append([float(p[0] / p[2]), float(p[1] / p[2])])
p = os.path.join(A.passes, "scene_static.json"); J = json.load(open(p)); n = len(J["performer_depth_per_frame"])
J["card_corners_px_per_frame"] = [c] * n; J["texture_scale"] = 1.0; json.dump(J, open(p, "w"))
pp = os.path.join(A.passes, "params.json"); P = json.load(open(pp)); P["source"]["roll_deg"] = 0.0; json.dump(P, open(pp, "w"), indent=1)
print("card corners", np.round(c, 1).tolist(), "frames", n)
