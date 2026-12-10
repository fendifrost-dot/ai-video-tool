"""crane_finish.py against the scripts the approved chain ran. Run: python -m unittest crane_finish_test (needs cv2, numpy, ffmpeg)."""
import json, os, subprocess, sys, tempfile, unittest
import numpy as np, cv2

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import crane_finish as F

SETUP = os.path.normpath(os.path.join(HERE, "..", "..", "scripts", "edit", "blender", "setup_comp_inputs.py"))
# rap/finish_rap.sh as the rap chain ran it: `finish_rap.sh d1 env4k_d1 11 depth4k_d1 fg4k_d1 F SECS 0.15 0 1.7`
CHAIN = {"scene_gain_rgb": [0.701, 0.724, 0.679], "white_plate": [163, 161, 157], "white_source": [163, 161, 157], "ppm": 1190,
         "eye": 0.8, "exposure": 0, "f_stop": 11, "wrap": 0.15, "softness": 0, "edge_tween": 6, "edge_colour": 3.0,
         "edge_choke": 0.15, "grain": 1.7, "vignette": 0.15}
W, H, N = 54, 96, 4


def shot(root, zoom=None):
    """A tiny crane render: scene, distance and his pass with the track the set writes."""
    rng = np.random.default_rng(5)
    for d in ("env", "depth", "fg"): os.makedirs(os.path.join(root, d))
    yy, xx = np.mgrid[0:H, 0:W]
    for i in range(1, N + 1):
        cv2.imwrite(f"{root}/env/f_{i:04d}.png", rng.integers(40, 220, (H, W, 3), dtype=np.uint8))
        cv2.imwrite(f"{root}/depth/f_{i:04d}.png", np.where(yy > 60, 1.0, 300.0).clip(0, 50).astype(np.float32).__mul__(65535 / 50).astype(np.uint16))
        a = (((xx - 27 - i) ** 2 + (yy - 55) ** 2) < 18 ** 2).astype(np.float32)
        fg = np.dstack([np.full((H, W), v, np.float32) for v in (0.3, 0.4, 0.5)] + [cv2.GaussianBlur(a, (0, 0), 1.0)])
        cv2.imwrite(f"{root}/fg/f_{i:04d}.png", (fg * 65535).astype(np.uint16))
    track = {"points": [[540.0, 1300.0]], "per_frame": [[[540.0, 1300.0]]] * N, "his_depth_per_frame": [2.2461, 2.0, 1.6, 1.2],
             "focal_px": 1564.45, "camera_height_m": 1.0, "tilt_deg": 0.0, "centre_row": 926.0}
    if zoom: track["zoom_per_frame"] = zoom
    json.dump(track, open(f"{root}/fg/track.json", "w"))
    return track


class Finish(unittest.TestCase):
    def test_the_scene_gain_is_the_chains_first_step(self):
        e = np.random.default_rng(1).integers(0, 256, (8, 8, 3), dtype=np.uint8)
        g = np.array([0.679, 0.724, 0.701], np.float32)                    # finish_rap.sh's own line, B, G, R
        want = (np.clip(F.srgb(F.lin(e.astype(np.float32) / 255) * g), 0, 1) * 65535).round().astype(np.uint16)
        np.testing.assert_array_equal(F.scene_to_his_white(e, CHAIN["scene_gain_rgb"][::-1]), want)
        self.assertEqual(F.scene_to_his_white(e, [1, 1, 1]).dtype, np.uint16)
        np.testing.assert_allclose(F.scene_to_his_white(e, [1, 1, 1]) / 257.0, e, atol=0.51)   # a gain of 1 changes nothing

    def test_nothing_is_kept_nearer_than_him(self):
        d = (np.array([[0.5, 2.0, 2.2461, 12.0, 300.0]]) / 50).clip(0, 1) * 65535
        z = F.clamp_depth(d.astype(np.uint16), 2.2461).astype(np.float32) / 65535 * 50
        np.testing.assert_allclose(z, [[2.2461, 2.2461, 2.2461, 12.0, 50.0]], atol=0.001)

    def test_params_are_what_setup_comp_inputs_and_finish_rap_write(self):
        with tempfile.TemporaryDirectory() as t:
            track = shot(t); k = H / 1920.0
            placement = {"plate_focal_px": 1564.45 * k, "plate_horizon_row": 926.0 * k, "lens_height_m": 1.0,
                         "depth_m_per_frame": track["his_depth_per_frame"], "feet_row_per_frame": [80.0] * N}
            json.dump(placement, open(f"{t}/placement.json", "w"))
            os.makedirs(f"{t}/ones")
            for i in range(0, N + 1): cv2.imwrite(f"{t}/ones/s_{i:04d}.png", np.full((H, W, 3), 255, np.uint8))
            subprocess.run([sys.executable, "-I", SETUP, "--fg", f"{t}/fg", "--placement", f"{t}/placement.json", "--room", f"{t}/env",
                            "--shadow", f"{t}/ones", "--out", f"{t}/passes", "--white-plate", "163,161,157", "--white-source", "163,161,157",
                            "--ppm", "1190", "--eye", "0.8", "--exposure", "0", "--wall-depth", "12"], check=True, capture_output=True)
            want = json.load(open(f"{t}/passes/params.json")); ws = json.load(open(f"{t}/passes/scene_static.json"))
            # finish_rap.sh's edit of params.json, as written there
            want["light"]["top_light_stops"] = [0.0, 0.0]
            want["lens"].update({"f_stop": 11, "performer_softness_px": 0, "wrap": 0.15, "edge_tween_px": 6, "edge_colour_from_inside_px": 3.0})
            want["source"]["roll_deg"] = 0.0
            got, gs = F.params((W, H), N, track, CHAIN)
            for key in ("frame", "frames", "render_fps", "room_scale", "source", "light"): self.assertEqual(got[key], want[key], key)
            want["lens"].pop("_doc")
            self.assertEqual(got["lens"], want["lens"])
            for key in ("fps", "start_seconds", "camera_height"): self.assertEqual(got["plate"][key], want["plate"][key])
            self.assertAlmostEqual(got["plate"]["focal_px"], want["plate"]["focal_px"], places=6)
            self.assertAlmostEqual(got["plate"]["horizon_y"], want["plate"]["horizon_y"], places=6)
            self.assertAlmostEqual(gs["lens_mm"], ws["lens_mm"], places=6)
            self.assertEqual(gs["performer_depth_per_frame"], ws["performer_depth_per_frame"])
            self.assertEqual(gs["zoom_per_frame"], [1.0] * N)               # no zoom in the track: a zoom of 1 on every frame

    def test_a_shot_missing_a_number_is_refused(self):
        s = dict(CHAIN); s.pop("grain")
        with self.assertRaises(SystemExit): F.read_settings(json.dumps(s))
        with self.assertRaises(SystemExit): F.read_settings(json.dumps(dict(CHAIN, white_plate=[1, 2])))

    def run_finish(self, t, settings=CHAIN):
        argv = sys.argv; native = F.NATIVE
        try:
            F.NATIVE = (W, H)
            sys.argv = ["crane_finish.py", "--env", f"{t}/env", "--depth", f"{t}/depth", "--fg", f"{t}/fg", "--out", f"{t}/out", "--frames", str(N), "--settings", json.dumps(settings)]
            os.makedirs(f"{t}/out", exist_ok=True); F.main()
        finally:
            sys.argv = argv; F.NATIVE = native

    def test_the_whole_finish_runs_and_writes_one_silent_file(self):
        with tempfile.TemporaryDirectory() as t:
            shot(t, zoom=[1.0, 1.3, 1.7, 2.0]); self.run_finish(t)
            done = f"{t}/out/finished.mp4"
            probe = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-show_entries", "stream=codec_type,nb_read_frames,width,height", "-of", "json", done], capture_output=True, text=True)
            streams = json.loads(probe.stdout)["streams"]
            self.assertEqual([s["codec_type"] for s in streams], ["video"])   # no audio stream: the song is never an input
            self.assertEqual((int(streams[0]["nb_read_frames"]), streams[0]["width"], streams[0]["height"]), (N, W, H))
            self.assertTrue(os.path.exists(f"{t}/out/comp.mp4"))
            self.assertFalse(os.path.exists(f"{t}/out/passes/static_env"))     # the 16-bit copies are gone
            self.assertEqual(json.load(open(f"{t}/out/passes/scene_static.json"))["zoom_per_frame"], [1.0, 1.3, 1.7, 2.0])

    def test_his_colour_comes_through_the_finish_and_the_file_says_bt709(self):
        # a flat, saturated him over a flat scene, no grain, no vignette, scene gain 1: what a player decodes is his card's colour
        with tempfile.TemporaryDirectory() as t:
            shot(t)
            for i in range(1, N + 1):
                fg = np.zeros((H, W, 4), np.uint16); fg[20:80, 10:44] = (30 * 257, 23 * 257, 69 * 257, 65535)      # B, G, R: his dark red robe on T1
                cv2.imwrite(f"{t}/fg/f_{i:04d}.png", fg); cv2.imwrite(f"{t}/env/f_{i:04d}.png", np.full((H, W, 3), 128, np.uint8))
            self.run_finish(t, dict(CHAIN, grain=0, vignette=0, wrap=0, scene_gain_rgb=[1, 1, 1]))
            done = f"{t}/out/finished.mp4"
            tags = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_space,color_range", "-of", "csv=p=0", done], capture_output=True, text=True).stdout.strip()
            self.assertEqual(sorted(tags.split(",")), ["bt709", "tv"])
            for matrix in ("auto", "bt709"):       # what the tag says, and what a player assumes for a file this size
                raw = subprocess.run(["ffmpeg", "-v", "error", "-i", done, "-frames:v", "1", "-vf", f"scale=in_color_matrix={matrix}:flags=accurate_rnd+full_chroma_int+bicubic", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True).stdout
                got = np.frombuffer(raw, np.uint8).reshape(H, W, 3)[40:60, 20:34].reshape(-1, 3).mean(0)
                self.assertLess(np.abs(got - np.array([30, 23, 69])).max(), 1.5, f"{matrix}: {got}")

    def test_another_size_is_refused(self):
        with tempfile.TemporaryDirectory() as t:
            shot(t); argv = sys.argv
            try:
                sys.argv = ["crane_finish.py", "--env", f"{t}/env", "--depth", f"{t}/depth", "--fg", f"{t}/fg", "--out", f"{t}/out", "--frames", str(N), "--settings", json.dumps(CHAIN)]
                with self.assertRaises(SystemExit) as c: F.main()
                self.assertIn("2160x3840", str(c.exception))
            finally: sys.argv = argv

    def test_an_older_sets_track_is_refused(self):
        with tempfile.TemporaryDirectory() as t:
            track = shot(t); track.pop("focal_px"); json.dump(track, open(f"{t}/fg/track.json", "w"))
            with self.assertRaises(SystemExit) as c: self.run_finish(t)
            self.assertIn("older copy", str(c.exception))

    def test_a_move_that_reaches_him_is_refused_in_plain_words(self):
        with tempfile.TemporaryDirectory() as t:
            track = shot(t); track["his_depth_per_frame"] = [2.2, 1.0, 0.04, -0.3]; json.dump(track, open(f"{t}/fg/track.json", "w"))
            with self.assertRaises(SystemExit) as c: self.run_finish(t)
            self.assertIn("reaches or passes him on frame 4", str(c.exception))
            self.assertFalse(os.path.exists(f"{t}/out/comp.mp4"))             # refused before anything is composited

    def test_a_finished_file_with_another_number_of_pictures_fails(self):
        with tempfile.TemporaryDirectory() as t:
            shot(t); count = F.count_frames
            try:
                F.count_frames = lambda path: count(path) - 1
                with self.assertRaises(SystemExit) as c: self.run_finish(t)
                self.assertIn(f"has {N - 1} pictures and the shot has {N}", str(c.exception))
            finally: F.count_frames = count
            self.assertEqual(count(f"{t}/out/finished.mp4"), N)

    def test_the_blur_the_lens_asks_for_is_the_compositors_own_formula(self):
        # comp_scene.py: aperture * f_mm * |z - zf| / (z * (zf - f_mm)) * px_per_mm, with z far away, times the zoom
        lens, f_stop, zf, zoom, height = 29.3334, 11.0, 0.95, 2.0, 3840
        z = 1e9; own = (lens / f_stop) * lens * abs(z - zf * 1000) / (z * (zf * 1000 - lens)) * (height / 36.0) * zoom
        self.assertAlmostEqual(F.far_blur_px(height, lens, f_stop, zf, zoom), own, places=3)
        self.assertGreater(F.far_blur_px(height, lens, f_stop, 0.95, 2.0), F.BLUR_CAP)      # T1's close end is over the ceiling
        self.assertLess(F.far_blur_px(height, lens, f_stop, 2.2461, 1.0), F.BLUR_CAP)       # the locked 6547 framing is under it


class Compositor(unittest.TestCase):
    """comp_scene.py's two optional inputs: absent, the picture is the one it always made."""
    def stills(self, t, tag, zoom, grain=None):
        scene = json.load(open(f"{t}/out/passes/scene_static.json"))
        if zoom is None: scene.pop("zoom_per_frame", None)
        else: scene["zoom_per_frame"] = zoom
        json.dump(scene, open(f"{t}/out/passes/scene_static.json", "w"))
        env = dict(os.environ); env.pop("AVT_COMP_GRAIN", None)
        if grain is not None: env["AVT_COMP_GRAIN"] = grain
        subprocess.run([sys.executable, "-I", F.COMP, f"{t}/out/passes/params.json", f"{t}/out/passes", "static", f"{t}/out/passes/plate_light.npy", "x.mp4", "--stills", f"{t}/{tag}"], check=True, capture_output=True, env=env)
        return np.stack([cv2.imread(f"{t}/{tag}/c_{i:04d}.png") for i in range(1, N + 1)]).astype(np.int32)

    def test_no_zoom_is_a_zoom_of_one_and_a_zoom_blurs_the_far_scene_more(self):
        with tempfile.TemporaryDirectory() as t:
            shot(t)
            keep = F.shutil.rmtree; F.shutil.rmtree = lambda *a, **k: None       # keep the compositor's inputs for this test
            try: Finish.run_finish(self, t)
            finally: F.shutil.rmtree = keep
            none = self.stills(t, "a", None, "0"); ones = self.stills(t, "b", [1.0] * N, "0"); two = self.stills(t, "c", [3.0] * N, "0")
            np.testing.assert_array_equal(none, ones)
            sharp = lambda v: float(np.abs(np.diff(v[:, :40, :, :], axis=2)).mean())   # the far scene, above him
            self.assertLess(sharp(two), sharp(ones))
            self.assertGreater(np.abs(self.stills(t, "d", None) - none).mean(), 0.5)   # its own grain is on unless told 0
            np.testing.assert_array_equal(self.stills(t, "e", None, "7"), self.stills(t, "f", None))   # and 7 is what it always was


if __name__ == "__main__":
    unittest.main()
