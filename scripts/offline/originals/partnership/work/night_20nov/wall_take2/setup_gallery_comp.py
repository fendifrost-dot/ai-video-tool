"""Inputs for comp_scene.py: Fendi (wall take 82-86 s, in profile, sweater + white cap, put back) in the gallery
(plate 348d1c96 with Allen's living portrait, gallery_G2_wide_plate.mp4 at 24 fps), turned to the portrait. $0.
Placement: scale 0.883 (310 / 351 px per metre: 0.4 m in front of the wall at 5.95 m, see gallery_shadow_pass.py)
about the eye level (take row 415 -> plate row 470); first-frame body column 1085 -> 1386 (between the rose plaque and
the red rose). Whites: the gallery wall beside him (207,197,187) over the take's door (151,149,143).
The giant-wall version of this file is the template; the rest of its doc string describes that shot.

Placement (MEASURED, see giant_wall_take2.py): the plate camera keeps the take's lens height (1.63 m) and tilt (4.65 deg
down) and stands twice as far (8 m instead of 3.9 m), so his picture is the take's scaled by 0.4936 (= 192 / 389 px
per metre) about the take's horizon: take row 415 lands on the plate's horizon row 757, his first-frame feet (row 1065)
on the floor at 8 m (row 1067). Across he is set right of the bear head and its walnut slab (first frame x 1382).
Everything else is comp_scene.py's verified lane: his white balance from the room's white over the take's white, top
light, the outline settings proven on c033 room 2, grain. His pixels are scaled once (area filter), never redrawn.

usage: setup_giant_comp.py <prep_dir> <env.png> <card.png> <out_dir>
"""
import json, os, sys
import numpy as np, cv2

prep, env_dir, shadow_dir, out = sys.argv[1:5]
W, H = 1920, 1080
S = 0.883
TAKE_HOR, PLATE_HOR = 415.0, 470.0
X_TAKE0, X_OUT0 = 1085.0, 1386.0
for d in ("static_env", "static_refl", "static_fg", "static_depth"):
    os.makedirs(os.path.join(out, d), exist_ok=True)
files = sorted(f for f in os.listdir(prep) if f.startswith("p_"))
N = len(files)
M = np.float32([[S, 0, X_OUT0 - S * X_TAKE0], [0, S, PLATE_HOR - S * TAKE_HOR]])
for i, f in enumerate(files, 1):
    im = cv2.imread(os.path.join(prep, f), cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535   # BGRA straight
    a = im[..., 3:]
    pm = np.dstack([im[..., :3] * a, a])
    small = cv2.resize(pm, (round(im.shape[1] * S), round(im.shape[0] * S)), interpolation=cv2.INTER_AREA)
    Ms = np.float32([[1, 0, M[0, 2]], [0, 1, M[1, 2]]])
    pl = cv2.warpAffine(small, Ms, (W, H), flags=cv2.INTER_LINEAR, borderValue=0)
    aa = pl[..., 3:]
    rgb = np.where(aa > 1e-4, pl[..., :3] / np.maximum(aa, 1e-4), 0)
    cv2.imwrite(os.path.join(out, "static_fg", f"f_{i:04d}.png"),
                (np.dstack([np.clip(rgb, 0, 1), np.clip(aa, 0, 1)]) * 65535).round().astype(np.uint16))
refl = np.zeros((H, W, 3), np.uint16)
cv2.imwrite(os.path.join(out, "_refl.png"), refl)
HAVE_SHADOW = os.path.exists(os.path.join(shadow_dir, "s_0000.png"))   # placement-only run first (the shadow pass needs the placed cut-out)
ref0 = cv2.imread(os.path.join(shadow_dir, "s_0000.png"), cv2.IMREAD_UNCHANGED)[..., :3].astype(np.float32) + 64 if HAVE_SHADOW else None
for i in range(1, N + 1):
    plate = cv2.imread(os.path.join(env_dir, f"f_{i:04d}.png"), cv2.IMREAD_UNCHANGED)[..., :3].astype(np.float32)
    if HAVE_SHADOW:
        sh = cv2.imread(os.path.join(shadow_dir, f"s_{i:04d}.png"), cv2.IMREAD_UNCHANGED)[..., :3].astype(np.float32) + 64
        r = np.clip(sh / ref0, 0, 1).mean(2); r[r > 0.97] = 1.0
        r = cv2.resize(cv2.GaussianBlur(r, (0, 0), 1.0), (W, H), interpolation=cv2.INTER_CUBIC)
    else:
        r = np.ones((H, W), np.float32)
    # the plate is lit in display space: the shadow scales its linear light
    lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
    srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
    env_i = srgb(lin(plate / 65535) * np.clip(r, 0, 1)[..., None])
    cv2.imwrite(os.path.join(out, "static_env", f"f_{i:04d}.png"), (np.clip(env_i, 0, 1) * 65535).round().astype(np.uint16))
    dst = os.path.join(out, "static_refl", f"f_{i:04d}.png")
    if not os.path.exists(dst): os.symlink(os.path.abspath(os.path.join(out, "_refl.png")), dst)
white_plate = np.array([207.0, 197.0, 187.0])
# depth: the wall at 6.35 m everywhere (nothing stands in front of him; DOF is negligible)
cv2.imwrite(os.path.join(out, "static_depth", "f_0001.png"), np.full((H, W), int(6.35 / 50 * 65535), np.uint16))
params = {
    "_doc": "Gallery (plate 348d1c96, Allen portrait) + wall take 82-86 s; setup_gallery_comp.py writes this. MEASURED unless marked.",
    "frame": [W, H], "frames": N, "render_fps": [24, 1], "room_scale": 1.0,
    "plate": {"fps": 24.0, "start_seconds": 0.0, "camera_height": 1.6, "focal_px": 1843.6, "horizon_y": PLATE_HOR},
    "source": {"px_per_metre_at_face": 351.0, "eye_height": 1.78},
    "light": {"white_plate_srgb": (white_plate / 255).round(4).tolist(), "white_source_srgb": [151 / 255, 149 / 255, 143 / 255],
              "_white_source": "MEASURED: the take's door, upper panel (82 s window, frame 0)", "_white_plate": "MEASURED: the gallery wall beside him (x 1300-1420, rows 700-850)",
              "exposure_stops": 0.0, "top_light_stops": [0.1, -0.25], "top_light_low_m": 0.9, "flash_follow": 0.0},
    "lens": {"wrap": 0.0, "edge_tween_px": 3, "edge_colour_from_inside_px": 1.5, "edge_choke": 0.15, "f_stop": 2.0,
             "performer_softness_px": 0.5, "_doc": "the c033 room 2 v2 settings (PROBLEM_INDEX: outline flash)"}}
json.dump(params, open(os.path.join(out, "params.json"), "w"), indent=1)
# comp_scene reads px per mm as H / 36: a lens of 1536 * 36 / 1080 mm gives this camera's 1536 px focal
json.dump({"lens_mm": 1843.6 * 36 / H, "performer_depth_per_frame": [5.95] * N, "check_horizon_px": [W / 2, PLATE_HOR],
           "room_scale": 1.0}, open(os.path.join(out, "static_fg", "..", "scene_static.json"), "w"), indent=1)
np.save(os.path.join(out, "plate_light.npy"), np.full((N, 3), 0.5, np.float32))
print("frames", N, "->", out)
