"""The finish of a crane render, $0: the scene brought to his white, his phone's lens, clean edges, one film grain.

This is step 11 of the Meditate chain (docs/videos/meditate/build/08_FINISH.md) as the Studio ran it in
rap/finish_rap.sh, without that script's song mux and face sheet: the file it writes is silent, and no face sheet is
made of his real take. Nothing is generated and his pixels are not redrawn.

usage: crane_finish.py --env <scene frames> --depth <distance frames> --fg <his pass, with track.json> --out <dir>
         --frames N --settings '<json>'

What it does, in finish_rap.sh's order:
  1. the scene to his white: each scene frame x a gain per channel in linear light, kept at 16 bits;
  2. the compositor's inputs (setup_comp_inputs.py's params, with no shadow pass, as the chain ran it);
  3. the distance frames, nothing nearer than him (so nothing in the scene is laid over him);
  4. scripts/edit/blender/comp_scene.py with its own grain off -> <out>/comp.mp4;
  5. film_grain.py, once, after the vignette -> <out>/finished.mp4.
A lens zoom scales the lens blur (08_FINISH.md step 2: "f/11 at a 2x crop is f/5.5"); the zoom on each frame comes
from the set's own track.json. Do not also divide the f-stop by the zoom. The compositor's blur stops at a circle of
BLUR_CAP px, so a close, zoomed frame is blurred less than the lens model asks; the first FINISH line says on how
many frames. The numbers are measured at 2160x3840 and the script refuses another size.
"""
import argparse, json, math, os, shutil, subprocess, sys
import numpy as np, cv2

NATIVE = (2160, 3840)
BLUR_CAP = 6.0          # comp_scene.py's dof(): the widest circle of confusion it gathers, px
NEAREST = 0.1           # metres: nearer than this the camera is at or past him and there is no frame to composite
HERE = os.path.dirname(os.path.abspath(__file__))
COMP = os.path.normpath(os.path.join(HERE, "..", "..", "scripts", "edit", "blender", "comp_scene.py"))
GRAIN = os.path.join(HERE, "film_grain.py")

lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)


def scene_to_his_white(frame_bgr8, gain_bgr):
    """finish_rap.sh's first step on one frame: 8-bit sRGB in, 16-bit sRGB out, the gain applied in linear light."""
    e = frame_bgr8.astype(np.float32) / 255
    return (np.clip(srgb(lin(e) * np.asarray(gain_bgr, np.float32)), 0, 1) * 65535).round().astype(np.uint16)


def clamp_depth(depth16, his_m):
    """Distance frames are metres / 50 at 16 bits. Nothing is kept nearer than him."""
    z = depth16.astype(np.float32) / 65535 * 50.0
    return (np.clip(np.maximum(z, his_m) / 50.0, 0, 1) * 65535).round().astype(np.uint16)


def params(size, frames, track, s):
    """params.json as setup_comp_inputs.py writes it and finish_rap.sh then edits it. s = the shot's settings."""
    w, h = size
    k = h / 1920.0                                   # the set's lens is measured on a 1080x1920 frame
    f = float(track["focal_px"]) * k
    hor = (float(track.get("centre_row", 960.0)) - float(track["focal_px"]) * math.tan(math.radians(float(track.get("tilt_deg", 0.0))))) * k
    white = lambda v: (np.asarray(v, np.float64) / 255).round(4).tolist()
    p = {"_doc": "crane_finish.py: setup_comp_inputs.py's params for a crane render, edited as rap/finish_rap.sh edits them",
         "frame": [w, h], "frames": frames, "render_fps": [24, 1], "room_scale": 1.0,
         # camera_height and horizon_y only place the top light, which the chain runs at 0 stops: they change nothing here
         "plate": {"fps": 24.0, "start_seconds": 0.0, "camera_height": float(track.get("camera_height_m", 1.0)), "focal_px": f, "horizon_y": hor},
         "source": {"px_per_metre_at_face": s["ppm"], "eye_height": s["eye"], "roll_deg": 0.0},
         "light": {"white_plate_srgb": white(s["white_plate"]), "white_source_srgb": white(s["white_source"]),
                   "exposure_stops": s["exposure"], "top_light_stops": [0.0, 0.0], "top_light_low_m": 0.9, "flash_follow": 0.0},
         "lens": {"wrap": s["wrap"], "edge_tween_px": s["edge_tween"], "edge_colour_from_inside_px": s["edge_colour"],
                  "edge_choke": s["edge_choke"], "f_stop": s["f_stop"], "performer_softness_px": s["softness"]}}
    scene = {"lens_mm": f * 36 / h, "performer_depth_per_frame": [float(v) for v in track["his_depth_per_frame"][:frames]],
             "check_horizon_px": [w / 2, hor], "room_scale": 1.0,
             "zoom_per_frame": [float(v) for v in (track.get("zoom_per_frame") or [1.0] * frames)[:frames]]}
    return p, scene


NEEDED = ("scene_gain_rgb", "white_plate", "white_source", "ppm", "eye", "exposure", "f_stop", "wrap", "softness",
          "edge_tween", "edge_colour", "edge_choke", "grain", "vignette")


def far_blur_px(height, lens_mm, f_stop, his_m, zoom):
    """comp_scene.py's circle of confusion for the far scene (distance -> infinity) on one frame, px, before its cap."""
    return (lens_mm / f_stop) * lens_mm / (his_m * 1000 - lens_mm) * (height / 36.0) * zoom


def count_frames(path):
    cap = cv2.VideoCapture(path); n = 0
    while cap.grab(): n += 1
    cap.release(); return n


def read_settings(text):
    s = json.loads(text)
    missing = [k for k in NEEDED if k not in s]
    if missing: raise SystemExit("the finish is missing: " + ", ".join(missing))
    for k in ("scene_gain_rgb", "white_plate", "white_source"):
        if not (isinstance(s[k], list) and len(s[k]) == 3): raise SystemExit(f"{k} must be three numbers")
    return s


def main():
    ap = argparse.ArgumentParser()
    for k in ("env", "depth", "fg", "out", "settings"): ap.add_argument("--" + k, required=True)
    ap.add_argument("--frames", type=int, required=True)
    A = ap.parse_args(); S = read_settings(A.settings); N = A.frames
    name = lambda i: f"f_{i:04d}.png"
    for d, what in ((A.env, "scene"), (A.depth, "distance"), (A.fg, "his")):
        if not os.path.exists(os.path.join(d, name(N))): raise SystemExit(f"the {what} frames are not complete: {d}")
    tp = os.path.join(A.fg, "track.json")
    if not os.path.exists(tp): raise SystemExit("his pass wrote no track.json, so his distance through the move is not known")
    track = json.load(open(tp))
    if len(track.get("his_depth_per_frame", [])) < N: raise SystemExit("the track is shorter than the shot")
    if "focal_px" not in track: raise SystemExit("the track does not carry the lens: his pass came from an older copy of the set")
    e0 = cv2.imread(os.path.join(A.env, name(1))); h, w = e0.shape[:2]
    f0 = cv2.imread(os.path.join(A.fg, name(1)), cv2.IMREAD_UNCHANGED)
    if (w, h) != NATIVE: raise SystemExit(f"the finish is measured at {NATIVE[0]}x{NATIVE[1]} and this render is {w}x{h}")
    if f0 is None or f0.shape[:2] != (h, w) or f0.dtype != np.uint16 or f0.shape[2] != 4: raise SystemExit("his pass is not 16-bit with alpha at the scene's size")
    P, scene = params((w, h), N, track, S)
    near = min(range(N), key=lambda i: scene["performer_depth_per_frame"][i])
    if scene["performer_depth_per_frame"][near] < NEAREST:
        raise SystemExit(f"The camera reaches or passes him on frame {near + 1} (his distance there is {scene['performer_depth_per_frame'][near]:.2f} m). The finish composites him in front of the lens and cannot finish that frame. Switch the finish off for this move, or end the move before it reaches him.")
    passes = os.path.join(A.out, "passes")
    for d in ("static_env", "static_refl", "static_depth"): os.makedirs(os.path.join(passes, d), exist_ok=True)
    fgl = os.path.join(passes, "static_fg")
    if not os.path.lexists(fgl): os.symlink(os.path.abspath(A.fg), fgl)
    gain_bgr = S["scene_gain_rgb"][::-1]; zf = scene["performer_depth_per_frame"]; fast = [cv2.IMWRITE_PNG_COMPRESSION, 1]
    refl = os.path.join(passes, "_refl.png"); cv2.imwrite(refl, np.zeros((h, w, 3), np.uint16))
    for i in range(1, N + 1):
        cv2.imwrite(os.path.join(passes, "static_env", name(i)), scene_to_his_white(cv2.imread(os.path.join(A.env, name(i))), gain_bgr), fast)
        cv2.imwrite(os.path.join(passes, "static_depth", name(i)), clamp_depth(cv2.imread(os.path.join(A.depth, name(i)), cv2.IMREAD_UNCHANGED), zf[i - 1]), fast)
        r = os.path.join(passes, "static_refl", name(i))
        if not os.path.lexists(r): os.symlink(os.path.abspath(refl), r)
    json.dump(P, open(os.path.join(passes, "params.json"), "w"), indent=1)
    json.dump(scene, open(os.path.join(passes, "scene_static.json"), "w"))
    np.save(os.path.join(passes, "plate_light.npy"), np.full((N, 3), 0.5, np.float32))
    zs = scene["zoom_per_frame"]
    asked = [far_blur_px(h, scene["lens_mm"], S["f_stop"], zf[i], zs[i]) for i in range(N)]
    over = [i + 1 for i in range(N) if asked[i] > BLUR_CAP]
    cap = f"; the far scene's blur is held at the compositor's {BLUR_CAP:g} px on {len(over)} frames ({over[0]} to {over[-1]}), where the lens model asks up to {max(asked):.1f} px" if over else f"; the far scene's blur is up to {max(asked):.1f} px, under the compositor's {BLUR_CAP:g} px limit"
    print(f"FINISH inputs: {N} frames, his distance {min(zf):.2f} to {max(zf):.2f} m, lens zoom {min(zs):.2f} to {max(zs):.2f}, f/{S['f_stop']:g}{cap}", flush=True)
    comp = os.path.join(A.out, "comp.mp4"); done = os.path.join(A.out, "finished.mp4")
    env = dict(os.environ, AVT_COMP_GRAIN="0")       # the compositor adds no grain: one grain, afterwards
    subprocess.run([sys.executable, "-I", COMP, os.path.join(passes, "params.json"), passes, "static", os.path.join(passes, "plate_light.npy"), comp], check=True, env=env)
    subprocess.run([sys.executable, "-I", GRAIN, comp, done, "--strength", f"{S['grain']:g}", "--vignette", f"{S['vignette']:g}"], check=True)
    if not os.path.exists(done) or os.path.getsize(done) < 1000: raise SystemExit("the grain step wrote no file")
    got = count_frames(done)
    if got != N: raise SystemExit(f"the finished file has {got} pictures and the shot has {N}")
    for d in ("static_env", "static_depth", "static_refl"): shutil.rmtree(os.path.join(passes, d), ignore_errors=True)   # 16-bit copies, several GB; comp.mp4 stays
    print(f"FINISH wrote {done}: {got} pictures, wrap {S['wrap']:g}, edge blend {S['edge_tween']:g} px, grain {S['grain']:g}, vignette {S['vignette']:g}; comp.mp4 beside it has no grain", flush=True)


if __name__ == "__main__":
    main()
