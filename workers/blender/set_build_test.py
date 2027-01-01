"""The Meditate terrace plan, built in Blender with rendering off, and the scene read back.

Run: cd workers/blender && python -m unittest set_build_test

Blender is found the way the worker finds it: AVT_BLENDER when it is set, otherwise the highest
versioned Blender app under /Applications. With no Blender on the machine every test here is
skipped. The terrace is built with --no-render. One tiny set (a crate on a floor, 64 pixels a side)
is rendered, to run the measuring code on real frames. No video is made.

The last four classes render the three things a plan may ask for and none does unless it says so: haze by
distance, the sun's glow and a paving of worn stones, each measured on small frames, and a plan that asks for none
of them against the build as git holds it from before they existed.
"""
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import set_geometry as G  # noqa: E402  (no Blender in it)

FIXTURE = os.path.join(HERE, "__fixtures__", "meditate_terrace_plan.json")
SCRIPT = os.path.join(HERE, "set_build.py")
APP = re.compile(r"^Blender(?: ?(\d+(?:\.\d+)*))?\.app$")

# Run inside Blender on the saved set.blend: what the file itself holds.
PROBE = r'''
import json, sys
import bpy
from mathutils import Vector

def box(obj):
    corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    return [[round(min(c[i] for c in corners), 4) for i in range(3)], [round(max(c[i] for c in corners), 4) for i in range(3)]]

scene = bpy.context.scene
objects = {}
for obj in bpy.data.objects:
    if obj.type == "MESH":
        objects.setdefault(obj.get("set_node", "?"), []).append({"name": obj.name, "kind": obj.get("set_kind"), "box": box(obj), "faces": len(obj.data.polygons),
            "materials": [m.name for m in obj.data.materials if m], "tone": "tone" in obj.data.attributes})
cameras = {}
for obj in bpy.data.objects:
    if obj.type == "CAMERA":
        m = obj.matrix_world
        cameras[obj.name] = {"at": [round(v, 5) for v in m.translation], "forward": [round(-m[i][2], 5) for i in range(3)], "right": [round(m[i][0], 5) for i in range(3)],
            "lens": obj.data.lens, "shift_y": obj.data.shift_y, "fit": obj.data.sensor_fit, "sensor": obj.data.sensor_height, "clip_end": obj.data.clip_end}
orbit = bpy.data.objects.get("cam_seat")
turn = []
for frame in (1, 25, 49, 96):
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    m = orbit.matrix_world
    turn.append({"frame": frame, "at": [round(v, 5) for v in m.translation], "forward": [round(-m[i][2], 5) for i in range(3)]})
sun = bpy.data.objects["Set sun"]
materials = {}
for mat in bpy.data.materials:
    tree = mat.node_tree
    materials[mat.name] = {"kind": mat.get("set_kind"), "nodes": sorted({n.type for n in tree.nodes}) if tree else [],
        "surface": bool(tree and any(n.type == "OUTPUT_MATERIAL" and n.inputs["Surface"].is_linked for n in tree.nodes))}
world = scene.world
out = {"objects": objects, "cameras": cameras, "turn": turn, "materials": materials,
    "sun": {"type": sun.data.type, "to_sun": [round(v, 5) for v in (sun.matrix_world.to_3x3() @ Vector((0, 0, 1)))], "angle": sun.data.angle, "energy": sun.data.energy},
    "world": {"name": world.name if world else None, "linked": bool(world and world.node_tree and any(n.type == "OUTPUT_WORLD" and n.inputs["Surface"].is_linked for n in world.node_tree.nodes))},
    "engine": scene.render.engine, "view_transform": scene.view_settings.view_transform, "frames": [scene.frame_start, scene.frame_end], "unit": scene.unit_settings.system,
    "images": [i.name for i in bpy.data.images if i.source in ("FILE", "MOVIE", "SEQUENCE")]}
with open(sys.argv[sys.argv.index("--") + 1], "w") as fh:
    json.dump(out, fh)
'''


def find_blender():
    named = (os.environ.get("AVT_BLENDER") or "").strip()
    if named:
        return named if os.path.exists(named) else None
    apps = []
    try:
        names = os.listdir("/Applications")
    except OSError:
        names = []
    for name in names:
        match = APP.match(name)
        if match:
            version = tuple(int(p) for p in match.group(1).split(".")) if match.group(1) else None
            apps.append((0 if version else 1, tuple(-v for v in version) if version else (), name))
    for _rank, _version, name in sorted(apps):
        binary = f"/Applications/{name}/Contents/MacOS/Blender"
        if os.path.exists(binary):
            return binary
    return shutil.which("blender")


BLENDER = find_blender()


def run_blender(args, timeout=600):
    return subprocess.run([BLENDER, "--python-exit-code", "1", "-b", "--factory-startup", *args], capture_output=True, text=True, timeout=timeout)


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class BuildsTheMeditateTerrace(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.mkdtemp(prefix="avt-set-build-test-")
        cls.ran = run_blender(["-P", SCRIPT, "--", "--plan", FIXTURE, "--out", cls.dir, "--no-render"])
        if cls.ran.returncode != 0:
            raise AssertionError(f"the build stopped:\n{cls.ran.stdout[-3000:]}\n{cls.ran.stderr[-3000:]}")
        with open(os.path.join(cls.dir, "report.json")) as fh:
            cls.report = json.load(fh)
        with open(FIXTURE) as fh:
            cls.plan = json.load(fh)
        probe = os.path.join(cls.dir, "probe.py")
        with open(probe, "w") as fh:
            fh.write(PROBE)
        cls.seen_file = os.path.join(cls.dir, "seen.json")
        seen = subprocess.run([BLENDER, "--python-exit-code", "1", "-b", os.path.join(cls.dir, "set.blend"), "-P", probe, "--", cls.seen_file], capture_output=True, text=True, timeout=600)
        if seen.returncode != 0:
            raise AssertionError(f"the saved scene could not be read back:\n{seen.stdout[-3000:]}\n{seen.stderr[-3000:]}")
        with open(cls.seen_file) as fh:
            cls.seen = json.load(fh)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.dir, ignore_errors=True)

    def boxes(self, node):
        return [o["box"] for o in self.seen["objects"][node]]

    def test_the_build_says_it_finished_and_rendered_nothing(self):
        lines = [l for l in self.ran.stdout.splitlines() if l.startswith("{")]
        result = json.loads(lines[-1])
        self.assertEqual(result, {"ok": True, "blend": "set.blend", "report": "report.json", "views": [], "orbits": []})
        self.assertTrue(any(l.startswith("PROGRESS 1.000 ") for l in self.ran.stdout.splitlines()))
        self.assertFalse(self.report["rendered"])
        self.assertEqual((self.report["views"], self.report["orbits"]), ([], []))
        # rendering is off: no picture was written and the scene holds none
        self.assertEqual([f for f in os.listdir(self.dir) if f.endswith((".png", ".jpg", ".mp4", ".exr"))], [])
        self.assertEqual(self.seen["images"], [])
        self.assertGreater(os.path.getsize(os.path.join(self.dir, "set.blend")), 20000)
        self.assertIn(self.report["engine"], ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"))
        self.assertEqual(self.seen["engine"], self.report["engine"])
        self.assertEqual(self.seen["view_transform"], "Standard")
        self.assertEqual(self.seen["unit"], "METRIC")

    def test_every_object_the_plan_lays_out_is_in_the_scene(self):
        scene = self.report["scene"]
        planned = self.report["planned"]
        self.assertEqual(planned, {"objects": 108, "instances": 343})
        # every planned object, and the bed the terrace flags sit in
        self.assertEqual(scene["objects"], planned["instances"] + 1)
        self.assertEqual(sum(len(v) for k, v in self.seen["objects"].items() if k not in ("set_ground", "set_horizon")), scene["objects"])
        count = scene["by_node"]
        self.assertEqual(count["rail_left_post_shaft"], 21)      # 11.84 m of railing, posts no more than 0.6 m apart
        self.assertEqual(count["rail_left_post_finial"], 21)
        self.assertEqual(count["rail_left_baluster"], 81)
        self.assertEqual(count["rail_back_post_shaft"], 7)
        self.assertEqual(count["rail_back_baluster"], 25)
        self.assertEqual((count["stupa_tier_1"], count["stupa_dome"], count["stupa_spire"]), (2, 2, 2))
        self.assertEqual((count["window_frame"], count["window_pane"]), (4, 4))
        self.assertEqual((count["rack_L_trident_prong"], count["rack_R_trident_prong"]), (3, 3))
        self.assertEqual((count["cushion_body"], count["cushion_piping"], count["monastery"], count["mountains"]), (1, 1, 1, 1))
        self.assertEqual(count["terrace_floor"], 2)
        self.assertEqual((count["flags_left_a"], count["flags_left_b"], count["flags_back"], count["flags_to_wall"]), (25, 25, 15, 21))
        self.assertEqual(scene["by_kind"]["pennant"], 24 + 24 + 14 + 20)
        self.assertEqual(scene["by_kind"]["terrain"], 1)
        self.assertGreater(scene["flags"], 60)
        self.assertEqual(self.report["skipped"], [])
        self.assertEqual(self.report["flat_materials"], [])
        # repeated things share one mesh: far fewer meshes than objects
        self.assertLess(scene["meshes"], 140)
        for node, items in self.seen["objects"].items():
            for item in items:
                self.assertGreater(item["faces"], 0, node)
                self.assertEqual(len(item["materials"]), 1, node)

    def test_no_object_is_below_the_ground_and_the_ground_closes_the_view(self):
        scene = self.report["scene"]
        level = self.plan["ground"]["level"]
        self.assertEqual(scene["ground_level"], level)
        self.assertGreaterEqual(scene["lowest_z"], level - 1e-4)
        for node, items in self.seen["objects"].items():
            for item in items:
                self.assertGreaterEqual(item["box"][0][2], level - 1e-3, node)
        self.assertLessEqual(scene["bounds"]["max"][2], 2600.0)
        radius = self.plan["ground"]["radius"]
        (ground,) = self.boxes("set_ground")
        self.assertEqual((ground[0][2], ground[1][2]), (level, level))
        self.assertAlmostEqual(ground[1][0], radius, places=2)
        (band,) = self.boxes("set_horizon")
        self.assertEqual((band[0][2], band[1][2]), (level, self.plan["ground"]["horizon_top"]))
        # everything stands inside the ground's edge, and every camera is above the ground and under the band's top
        for axis in (0, 1):
            self.assertGreater(scene["bounds"]["min"][axis], -radius)
            self.assertLess(scene["bounds"]["max"][axis], radius)
        for name, cam in self.seen["cameras"].items():
            self.assertGreater(cam["at"][2], level, name)
            self.assertLess(cam["at"][2], self.plan["ground"]["horizon_top"], name)
            self.assertGreater(cam["clip_end"], 2 * radius, name)

    def test_the_measured_things_stand_where_they_were_measured(self):
        (body,) = self.boxes("cushion_body")
        self.assertEqual(body, [[-0.31, -0.23, 0.0], [0.35, 0.43, 0.11]])
        shafts = sorted(self.boxes("rail_left_post_shaft"), key=lambda b: b[0][1])
        self.assertEqual(shafts[0], [[1.02, -5.4, 0.0], [1.14, -5.28, 0.95]])
        self.assertAlmostEqual(shafts[-1][1][1], 6.56, places=3)
        gaps = [b[0][1] - a[0][1] for a, b in zip(shafts, shafts[1:])]
        self.assertLessEqual(max(gaps), 0.6 + 1e-3)
        self.assertAlmostEqual(max(gaps), min(gaps), places=3)
        finials = self.boxes("rail_left_post_finial")
        self.assertAlmostEqual(max(b[1][2] for b in finials), 1.02 + 0.085, places=3)
        back = sorted(self.boxes("rail_back_post_shaft"), key=lambda b: b[0][0])
        self.assertAlmostEqual(back[0][0][0], -2.23 - 0.06, places=3)
        self.assertAlmostEqual(back[-1][1][0], 1.10 + 0.06, places=3)
        self.assertTrue(all(abs(b[0][1] + 5.40) < 1e-3 for b in back))
        (top_rail,) = self.boxes("rail_left_top")
        self.assertAlmostEqual(top_rail[1][2], 0.95, places=3)
        (mid_rail,) = self.boxes("rail_left_mid")
        self.assertAlmostEqual((mid_rail[0][2] + mid_rail[1][2]) / 2, 0.5, places=3)
        (monastery,) = self.boxes("monastery")
        self.assertEqual((monastery[0][2], monastery[1][2]), (0.0, 7.0))
        self.assertEqual(monastery[0][1], -5.34)
        stupas = sorted(self.boxes("stupa_spire"), key=lambda b: b[0][0])
        self.assertAlmostEqual((stupas[0][0][0] + stupas[0][1][0]) / 2, -1.89, places=3)
        self.assertAlmostEqual((stupas[1][0][0] + stupas[1][1][0]) / 2, 0.90, places=3)
        self.assertAlmostEqual(stupas[0][1][2], 1.65, places=3)
        for tag, x in (("L", 1.05), ("R", -1.15)):
            (low,) = self.boxes(f"rack_{tag}_rail_low")
            self.assertAlmostEqual((low[0][0] + low[1][0]) / 2, x, places=3)
            self.assertAlmostEqual(low[1][1] - low[0][1], 0.9, places=3)       # the rack runs along Y
            self.assertAlmostEqual((low[0][1] + low[1][1]) / 2, -3.4, places=3)
            (halberd,) = self.boxes(f"rack_{tag}_halberd_spike")
            self.assertAlmostEqual(halberd[1][2], 2.05, places=3)
            (staff,) = self.boxes(f"rack_{tag}_staff_shaft")
            self.assertAlmostEqual(staff[1][2], 1.85, places=3)
        floor = [o for o in self.seen["objects"]["terrace_floor"] if o["kind"] == "paving"]
        flags = next(o for o in floor if o["tone"])
        self.assertAlmostEqual(flags["box"][0][2], -0.06, places=4)
        self.assertLessEqual(flags["box"][1][2], 0.006 + 1e-4)
        self.assertGreaterEqual(flags["box"][1][2], 0.0)
        self.assertLessEqual(flags["box"][1][0], 1.08 + 1e-4)
        self.assertGreaterEqual(flags["box"][0][0], -2.23 - 1e-4)
        self.assertEqual(flags["materials"], ["flagstone"])
        bed = next(o for o in floor if not o["tone"])
        self.assertEqual(bed["materials"], ["joint_sand"])
        self.assertLess(bed["box"][1][2], 0.0)
        # the prayer flags hang below their line's ends and above the railing
        pennants = [o for o in self.seen["objects"]["flags_left_a"] if o["kind"] == "pennant"]
        self.assertEqual(len(pennants), 24)
        self.assertEqual([o["materials"][0] for o in sorted(pennants, key=lambda o: o["name"])][:5], ["flag_blue", "flag_white", "flag_red", "flag_green", "flag_yellow"])
        self.assertTrue(all(1.5 < o["box"][0][2] and o["box"][1][2] < 2.35 for o in pennants))
        (mountains,) = self.boxes("mountains")
        self.assertEqual(mountains[0][2], -420.0)
        self.assertGreater(mountains[1][2], 500.0)

    def test_every_material_the_plan_names_is_made_and_is_wired(self):
        self.assertEqual(self.report["scene"]["materials"], sorted(self.plan["materials"]))
        for name, spec in self.plan["materials"].items():
            made = self.seen["materials"][name]
            self.assertEqual(made["kind"], spec["kind"], name)
            self.assertTrue(made["surface"], name)
            self.assertIn("BSDF_PRINCIPLED", made["nodes"], name)
        self.assertIn("ATTRIBUTE", self.seen["materials"]["flagstone"]["nodes"])
        self.assertIn("NEW_GEOMETRY", self.seen["materials"]["rock_and_snow"]["nodes"])
        self.assertNotIn("TEX_IMAGE", {n for m in self.seen["materials"].values() for n in m["nodes"]})

    def test_the_cameras_stand_and_look_as_the_plan_says(self):
        cams = self.seen["cameras"]
        c47 = cams["cam_6547"]
        self.assertEqual(c47["at"], [-0.056, 2.63, 1.0])
        self.assertEqual([abs(v) for v in c47["forward"]], [0.0, 1.0, 0.0])
        self.assertLess(c47["forward"][1], 0)                       # it looks toward -Y
        self.assertEqual(c47["right"][0], -1.0)                     # so +X is frame-left
        self.assertEqual((c47["fit"], c47["sensor"]), ("VERTICAL", 36.0))
        self.assertAlmostEqual(c47["lens"], 1564.45 * 36.0 / 1920.0, places=4)
        self.assertAlmostEqual(c47["shift_y"], (926 - 960) / 1920, places=6)
        c48 = cams["cam_6548"]
        self.assertEqual(c48["at"], [-1.054, 1.034, 0.222])
        heading = math.degrees(math.atan2(c48["forward"][0], -c48["forward"][1]))
        self.assertAlmostEqual(heading, 40.53, places=2)
        self.assertAlmostEqual(math.degrees(-math.asin(c48["forward"][2])), 1.689, places=2)
        c50 = cams["cam_6550"]
        self.assertAlmostEqual(c50["lens"], 782.225 * 36.0 / 1920.0, places=4)
        self.assertAlmostEqual(c50["at"][2], 0.271, places=5)
        checks = {v["name"]: v for v in self.report["checks"]["views"]}
        self.assertEqual((checks["6547"]["width"], checks["6547"]["height"]), (540, 960))
        self.assertEqual(checks["6547"]["inside"], "")
        self.assertEqual(checks["6550"]["inside"], "")

    def test_the_orbit_goes_round_his_seat_and_says_where_it_leaves_the_terrace(self):
        self.assertEqual(self.seen["frames"], [1, 96])
        for step in self.seen["turn"]:
            x, y, z = step["at"]
            self.assertAlmostEqual(math.hypot(x, y - 0.38), 2.2, places=3)
            self.assertAlmostEqual(z, 0.9, places=4)
            # it looks at his seat, 0.8 m up
            fx, fy, _fz = step["forward"]
            flat = math.hypot(fx, fy)
            self.assertAlmostEqual(fx / flat, -x / 2.2, places=3)
            self.assertAlmostEqual(fy / flat, -(y - 0.38) / 2.2, places=3)
        self.assertEqual(self.seen["turn"][0]["at"][:2], [2.2, 0.38])
        self.assertAlmostEqual(self.seen["turn"][1]["at"][1], 2.58, places=3)
        # 2.2 m is wider than the terrace at his seat: the orbit passes through the monastery, and the report says so
        (orbit,) = self.report["checks"]["orbits"]
        inside = [f for f in orbit["inside_frames"] if f["object"] == "monastery"]
        self.assertGreater(len(inside), 10)
        self.assertLess(len(inside), 60)
        self.assertTrue(all(25 <= f["frame"] <= 70 for f in inside))
        self.assertEqual([f["frame"] for f in inside], list(range(inside[0]["frame"], inside[-1]["frame"] + 1)))
        # and at 0.9 m it passes through the left railing's top rail, once on the way out and once on the way back
        rail = [f["frame"] for f in orbit["inside_frames"] if f["object"].startswith("rail_left")]
        self.assertEqual(rail, [17, 81])
        self.assertNotIn(1, [f["frame"] for f in orbit["inside_frames"]])
        # camera 6548's recorded place is 0.07 m behind the wall line as the record draws it: the report says so
        self.assertEqual({v["name"]: v["inside"] for v in self.report["checks"]["views"]}["6548"], "monastery")

    def test_the_sun_stands_45_degrees_up_behind_him(self):
        sun = self.seen["sun"]
        self.assertEqual(sun["type"], "SUN")
        self.assertAlmostEqual(sun["to_sun"][2], math.sin(math.radians(45)), places=4)
        self.assertLess(sun["to_sun"][1], 0)        # toward -Y: he faces +Y, so it is behind him
        self.assertLess(sun["to_sun"][0], 0)        # and slightly toward -X, which is frame-right
        self.assertAlmostEqual(sun["angle"], math.radians(4.0), places=5)
        self.assertTrue(self.seen["world"]["linked"])


def mean_colour(path, rows=None):
    """Mean R, G, B (0 to 255) of a PNG, or of its top `rows` rows."""
    import cv2

    image = cv2.imread(path)
    if rows:
        image = image[:rows]
    blue, green, red = image.reshape(-1, 3).mean(0)
    return float(red), float(green), float(blue)


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class RendersAPhysicalSkyAndALook(unittest.TestCase):
    """A physical sky and a film look, rendered on a crate and a floor, 64 pixels a side. Each plan differs from
    the one it is compared with in one thing only."""

    # heading 0 looks along -Y, 90 along +X, 180 along +Y, 270 along -X
    HEADINGS = {"plus_x": 90, "plus_y": 180, "minus_x": 270, "minus_y": 0}

    @classmethod
    def setUpClass(cls):
        with open(FIXTURE) as fh:
            base = json.load(fh)
        ground = dict(base["ground"], level=-1.0, radius=100.0, horizon_top=20.0)
        ground.pop("note", None)
        crate = next(name for name, spec in base["materials"].items() if spec["kind"] == "aged_wood")
        view = {"focal": 64, "focal_width": 64, "frame": [64, 64]}
        views = [dict(view, name=name, at=[0, 0, 1.5], heading=heading, tilt=-25) for name, heading in cls.HEADINGS.items()]
        views.append(dict(view, name="level", at=[0, 0, 1.5], heading=0, tilt=0))
        objects = [{"name": "crate", "kind": "box", "at": [0, -10, 0], "size": [4, 4, 4], "material": crate}]
        common = {"version": 1, "name": "tiny", "materials": base["materials"], "ground": ground, "objects": objects, "views": views, "orbits": []}
        sun = lambda azimuth: {"elevation": 20, "azimuth": azimuth, "strength": 4.0, "angle": 2.0, "colour": [1, 1, 1]}
        physical = lambda azimuth: {"kind": "physical", "sun": sun(azimuth), "strength": 0.2}
        agx = {"film": "agx", "contrast": "medium"}
        plans = {
            "gradient": dict(common, sky=dict(base["sky"], sun=sun(0))),
            "sun_plus_x": dict(common, sky=physical(0), look=agx),
            "sun_plus_y": dict(common, sky=physical(90), look=agx),
            "sun_minus_x": dict(common, sky=physical(180), look=agx),
            "standard_film": dict(common, sky=physical(0)),
            "bounce": dict(common, sky=physical(0), look=dict(agx, bounce=True)),
        }
        cls.folder = tempfile.mkdtemp(prefix="avt-set-look-test-")
        cls.ran, cls.report, cls.out = {}, {}, {}
        for name, plan in plans.items():
            path = os.path.join(cls.folder, f"{name}.json")
            with open(path, "w") as fh:
                json.dump(plan, fh)
            cls.out[name] = os.path.join(cls.folder, name)
            cls.ran[name] = run_blender(["-P", SCRIPT, "--", "--plan", path, "--out", cls.out[name], "--pct", "100", "--samples", "4"])
            if cls.ran[name].returncode == 0:
                with open(os.path.join(cls.out[name], "report.json")) as fh:
                    cls.report[name] = json.load(fh)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def sky_of(self, kind, view):
        """Mean R, G, B of the top 12 rows of a view tilted up 25 degrees: open sky, no object."""
        self.assertEqual(self.ran[kind].returncode, 0, self.ran[kind].stderr[-2000:])
        row = next(v for v in self.report[kind]["views"] if v["name"] == view)
        return mean_colour(os.path.join(self.out[kind], row["file"]), rows=12)

    def test_every_plan_renders_and_counts_the_same_object_sky_and_void(self):
        for name in self.ran:
            self.assertEqual(self.ran[name].returncode, 0, name + ": " + self.ran[name].stderr[-2000:])
        counts = lambda kind: [(v["name"], v["object"], v["sky"], v["void"]) for v in self.report[kind]["views"]]
        for name in self.ran:
            self.assertEqual(counts(name), counts("gradient"), name)
        self.assertGreater(dict((v["name"], v["sky"]) for v in self.report["gradient"]["views"])["level"], 300)

    def test_the_physical_sky_is_brightest_on_the_side_the_sun_stands_in(self):
        for plan, side in (("sun_plus_x", "plus_x"), ("sun_plus_y", "plus_y"), ("sun_minus_x", "minus_x")):
            light = {view: sum(self.sky_of(plan, view)) for view in self.HEADINGS}
            self.assertEqual(max(light, key=light.get), side, f"{plan}: {light}")
            others = [value for view, value in light.items() if view != side]
            self.assertGreater(light[side], max(others) + 30, f"{plan}: {light}")

    def test_at_the_strength_the_readme_names_the_sky_is_neither_burnt_out_nor_black_and_is_blue_off_the_sun(self):
        for view in self.HEADINGS:
            colour = self.sky_of("sun_plus_x", view)
            self.assertLess(max(colour), 250, view)
            self.assertGreater(min(colour), 20, view)
        away = self.sky_of("sun_plus_x", "minus_x")
        self.assertGreater(away[2], away[0] + 15)

    def test_the_film_alone_changes_the_picture(self):
        # the same sky and sun, developed two ways
        standard = self.sky_of("standard_film", "minus_x")
        film = self.sky_of("sun_plus_x", "minus_x")
        self.assertGreater(abs(sum(standard) - sum(film)), 20, f"{standard} against {film}")

    def test_the_report_says_which_sky_and_look_a_build_used(self):
        self.sky_of("gradient", "level")
        self.assertEqual(self.report["gradient"]["look"], {"film": "Standard", "contrast": "None", "exposure": 0.0, "bounce": [], "sky": "gradient"})
        look = self.report["sun_plus_x"]["look"]
        self.assertEqual((look["film"], look["contrast"], look["bounce"]), ("AgX", "AgX - Base Contrast", []))
        self.assertIn(look["sky"], ("MULTIPLE_SCATTERING", "NISHITA", "SINGLE_SCATTERING"))
        self.sky_of("bounce", "level")
        self.assertIn("ray tracing", self.report["bounce"]["look"]["bounce"])


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class RendersAndCountsATinySet(unittest.TestCase):
    """The only test that renders: one crate on a floor, 64 pixels a side, so the two-pass render, the check of
    the measurement, the alpha read and the count have run on real frames before a job on the Studio does."""

    @classmethod
    def setUpClass(cls):
        with open(FIXTURE) as fh:
            base = json.load(fh)
        ground = dict(base["ground"], level=-1.0, radius=100.0, horizon_top=20.0)
        ground.pop("note", None)
        crate = next(name for name, spec in base["materials"].items() if spec["kind"] == "aged_wood")
        view = {"focal": 64, "focal_width": 64, "frame": [64, 64]}
        plan = {"version": 1, "name": "tiny", "materials": base["materials"], "sky": base["sky"], "ground": ground,
                "objects": [{"name": "crate", "kind": "box", "at": [0, -10, 0], "size": [4, 4, 4], "material": crate}],
                "views": [
                    dict(view, name="level", at=[0, 0, 1.5], heading=0, tilt=0),
                    # above the far band and looking out over it: past the floor's edge there is nothing
                    dict(view, name="over_the_edge", at=[0, 0, 80], heading=0, tilt=10),
                    dict(view, name="in_the_crate", at=[0, -10, 2], heading=0, tilt=0),
                    # 3 cm in front of the crate's face and looking at it: the near plane is 5 cm ahead, inside the crate
                    dict(view, name="at_its_face", at=[0, -7.97, 2], heading=0, tilt=0),
                    # 10 cm from the same face, looking away: close, and cutting nothing
                    dict(view, name="back_to_it", at=[0, -7.9, 2], heading=180, tilt=0),
                    # 10 cm above the floor, looking up: a low angle is not "inside the floor"
                    dict(view, name="low", at=[3, 0, -0.9], heading=0, tilt=-30),
                ],
                "orbits": [dict(view, name="round", centre=[0, -10], radius=8, height=3, look_at_height=2, frames=3)]}
        cls.folder = tempfile.mkdtemp(prefix="avt-set-render-test-")
        path = os.path.join(cls.folder, "plan.json")
        with open(path, "w") as fh:
            json.dump(plan, fh)
        cls.out = os.path.join(cls.folder, "out")
        cls.ran = run_blender(["-P", SCRIPT, "--", "--plan", path, "--out", cls.out, "--pct", "100", "--samples", "1"])
        cls.report = None
        if cls.ran.returncode == 0:
            with open(os.path.join(cls.out, "report.json")) as fh:
                cls.report = json.load(fh)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def test_every_frame_is_rendered_and_its_three_counts_add_up(self):
        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-2000:])
        self.assertTrue(self.report["rendered"])
        views = {v["name"]: v for v in self.report["views"]}
        self.assertEqual(sorted(views), ["at_its_face", "back_to_it", "in_the_crate", "level", "low", "over_the_edge"])
        for name, v in views.items():
            self.assertEqual(v["pixels"], 64 * 64, name)
            self.assertEqual(v["object"] + v["sky"] + v["void"], v["pixels"], name)
            self.assertTrue(os.path.getsize(os.path.join(self.out, v["file"])) > 100, name)
        (orbit,) = self.report["orbits"]
        self.assertEqual(orbit["frames"], 3)
        self.assertEqual(sorted(os.listdir(os.path.join(self.out, orbit["dir"]))), ["f_0001.png", "f_0002.png", "f_0003.png"])
        self.assertFalse(os.path.exists(os.path.join(self.out, "tmp_coverage.png")))

    def test_sky_reads_as_sky_and_nothing_as_void(self):
        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-2000:])
        views = {v["name"]: v for v in self.report["views"]}
        # level with the horizon: the crate and the floor below, open sky above, and no void (the floor and far band close it)
        self.assertGreater(views["level"]["object"], 1000)
        self.assertGreater(views["level"]["sky"], 300)
        self.assertEqual(views["level"]["void"], 0)
        # from above the far band, past the floor's edge the camera looks down at nothing, and that is counted
        self.assertGreater(views["over_the_edge"]["void"], 300)
        self.assertGreater(views["over_the_edge"]["sky"], 300)
        # inside the crate every pixel is covered and none is void: which is why "inside" has to be said another way
        self.assertEqual(views["in_the_crate"]["object"], 64 * 64)
        (orbit,) = self.report["orbits"]
        self.assertEqual(orbit["void_frames"], [])

    def test_inside_is_said_of_a_camera_in_an_object_or_cutting_into_one_and_of_no_other(self):
        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-2000:])
        inside = {v["name"]: v["inside"] for v in self.report["views"]}
        self.assertEqual(inside, {"level": "", "over_the_edge": "", "in_the_crate": "crate", "at_its_face": "crate", "back_to_it": "", "low": ""})
        self.assertEqual(self.report["orbits"][0]["inside_frames"], [])
        # after a render the orbit's frames are listed once
        self.assertEqual(self.report["checks"]["orbits"][0], {"name": "round", "frames": 3, "width": 64, "height": 64, "inside_count": 0})


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class RefusesABadPlan(unittest.TestCase):
    def build(self, change):
        with open(FIXTURE) as fh:
            plan = json.load(fh)
        change(plan)
        folder = tempfile.mkdtemp(prefix="avt-set-build-test-")
        try:
            path = os.path.join(folder, "plan.json")
            with open(path, "w") as fh:
                json.dump(plan, fh)
            ran = run_blender(["-P", SCRIPT, "--", "--plan", path, "--out", os.path.join(folder, "out"), "--no-render"])
            return ran, os.path.exists(os.path.join(folder, "out", "set.blend"))
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    def last(self, ran):
        return [l for l in ran.stderr.splitlines() if l.strip()][-1]

    def test_a_material_the_plan_does_not_have_stops_the_build_with_a_plain_sentence(self):
        def change(plan):
            plan["objects"][1]["material"] = "marble"
        ran, saved = self.build(change)
        self.assertEqual(ran.returncode, 1)
        self.assertFalse(saved)
        self.assertEqual(self.last(ran), "The set was not built: terrace_base: material names a material the plan does not have: 'marble'. Change the plan on Setup, save it and build again.")

    def test_a_plan_that_asks_for_too_much_is_refused_before_anything_is_built(self):
        def change(plan):
            plan["objects"].append({"name": "too_many", "kind": "repeat", "from": [0, 0, 0], "to": [10000, 0, 0], "spacing": 0.01,
                                    "child": {"name": "dot", "kind": "box", "size": [0.01, 0.01, 0.01], "material": "steel"}})
        ran, saved = self.build(change)
        self.assertEqual(ran.returncode, 1)
        self.assertFalse(saved)
        self.assertRegex(self.last(ran), r"^The set was not built: .*lays out more than 6000")

    def test_a_mesh_file_is_left_out_and_said_so(self):
        def change(plan):
            plan["objects"] = plan["objects"][:3] + [{"name": "rock", "kind": "mesh", "path": "u/p/sets/rock.glb"}]
            # a pbr material that names no picture is the one case left that is drawn flat, and it is said
            plan["materials"]["scan"] = {"kind": "pbr", "colour": [0.5, 0.5, 0.5]}
            plan["views"], plan["orbits"] = [], []
        with open(FIXTURE) as fh:
            plan = json.load(fh)
        change(plan)
        folder = tempfile.mkdtemp(prefix="avt-set-build-test-")
        try:
            path = os.path.join(folder, "plan.json")
            with open(path, "w") as fh:
                json.dump(plan, fh)
            ran = run_blender(["-P", SCRIPT, "--", "--plan", path, "--out", folder, "--no-render"])
            self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
            with open(os.path.join(folder, "report.json")) as fh:
                report = json.load(fh)
            self.assertEqual([s["name"] for s in report["skipped"]], ["rock"])
            self.assertEqual([s["name"] for s in report["flat_materials"]], ["scan"])
            self.assertEqual(report["textured_materials"], [])
            self.assertNotIn("rock", report["scene"]["by_node"])
        finally:
            shutil.rmtree(folder, ignore_errors=True)


def write_picture(path, colour_at):
    """A 64 by 64 PNG. colour_at(u, v) answers (R, G, B), 0 to 255, for u and v from 0 to 1, v up."""
    import cv2
    import numpy as np

    size = 64
    image = np.zeros((size, size, 3), np.uint8)
    for row in range(size):
        for col in range(size):
            red, green, blue = colour_at((col + 0.5) / size, 1.0 - (row + 0.5) / size)
            image[row, col] = (blue, green, red)
    if not cv2.imwrite(path, image):
        raise OSError(f"the test picture {path} was not written")


def centre_light(path):
    """R + G + B, 0 to 765, of the middle quarter of a picture."""
    import cv2

    image = cv2.imread(path)
    height, width = image.shape[:2]
    middle = image[height * 3 // 8:height * 5 // 8, width * 3 // 8:width * 5 // 8]
    return float(middle.reshape(-1, 3).mean(0).sum())


def decoy_jpeg(path, width=300, height=40):
    """A real JPEG of `width` by `height` with its bytes arranged to mislead a reader of its header: FF 00 after
    the application block, written as if it were a block that reaches over the whole real picture to a frame
    header of 16 by 16 put after its end. A reader that steps by block lengths reads 16 by 16; Blender's hunts for
    the next marker and opens the real picture."""
    import cv2
    import numpy as np

    ok, coded = cv2.imencode(".jpg", np.random.default_rng(5).integers(0, 255, (height, width, 3), np.uint8))
    data = coded.tobytes()
    if not ok or data[2:4] != b"\xff\xe0":
        raise OSError("the test JPEG does not start with an application block")
    cut = 4 + int.from_bytes(data[4:6], "big")
    rest = data[cut:]
    decoy = bytes([0xFF, 0xC0, 0x00, 0x0B, 0x08]) + (16).to_bytes(2, "big") * 2 + bytes([1, 1, 0x11, 0])
    with open(path, "wb") as fh:
        fh.write(data[:cut] + b"\xff\x00" + (2 + len(rest)).to_bytes(2, "big") + rest + decoy)
    return path


def deep_png(path):
    """A 64 by 64 PNG of 16 bits a channel."""
    import cv2
    import numpy as np

    if not cv2.imwrite(path, np.full((64, 64, 3), 30000, np.uint16)):
        raise OSError(f"the test picture {path} was not written")
    return path


# Inside Blender: count the files the picture library opens and the rows it is asked for, so a test can say a
# file was refused before it was opened, or before a row of it was read.
ROWS_SPY = """
import OpenImageIO as oiio
rows, opens = [], []
class Seen:
    def __init__(self, source):
        self.source = source
    def spec(self):
        return self.source.spec()
    def read_scanlines(self, *args):
        rows.append(args[:2])
        return self.source.read_scanlines(*args)
    def geterror(self):
        return self.source.geterror()
    @property
    def has_error(self):
        return self.source.has_error
    def close(self):
        return self.source.close()
class Library:
    class ImageInput:
        @staticmethod
        def open(path):
            opens.append(path)
            source = oiio.ImageInput.open(path)
            return None if source is None else Seen(source)
sys.modules["OpenImageIO"] = Library
"""
NO_ROW_CHECK = "B.Pictures.fault = staticmethod(lambda local, data, opened=None: '')\n"


def ripple(path):
    """How uneven the light is across the middle half of a picture, 0 for a flat floor: the larger of the spread of
    its column means and of its row means (R + G + B, 0 to 765)."""
    import cv2

    image = cv2.imread(path).astype(float).sum(2)
    height, width = image.shape
    middle = image[height // 4:height * 3 // 4, width // 4:width * 3 // 4]
    return float(max(middle.mean(0).std(), middle.mean(1).std()))


def stripes_down_the_middle(path):
    """Along the middle column: how many pixels read red, how many green, and how often one follows the other."""
    import cv2

    image = cv2.imread(path)
    column = image[:, image.shape[1] // 2].astype(int)
    kinds = []
    for blue, green, red in column:
        if red > 1.5 * green and red > 40:
            kinds.append("red")
        elif green > 1.5 * red and green > 40:
            kinds.append("green")
    changes = sum(1 for a, b in zip(kinds, kinds[1:]) if a != b)
    return kinds.count("red"), kinds.count("green"), changes



NODE_PROBE = """
import bpy, json, sys
def upstream(socket):
    seen, todo = set(), [socket]
    while todo:
        for link in todo.pop().links:
            node = link.from_node
            if node.name in seen:
                continue
            seen.add(node.name)
            todo.extend(node.inputs)
    return sorted(seen)
def told(name):
    mat = bpy.data.materials[name]
    nodes = mat.node_tree.nodes
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    row = {"bsdf": {key: ([l.from_node.name for l in bsdf.inputs[key].links] or None) for key in ("Base Color", "Roughness", "Normal")}}
    row["normal_from"] = upstream(bsdf.inputs["Normal"])
    row["colour_from"] = upstream(bsdf.inputs["Base Color"])
    row["attributes"] = {n.name: [n.attribute_type, n.attribute_name] for n in nodes if n.type == "ATTRIBUTE"}
    row["pictures"] = {n.name: {"image": n.image.name, "space": n.image.colorspace_settings.name, "alpha": n.image.alpha_mode, "projection": n.projection,
                                "vector_from": upstream(n.inputs["Vector"]), "alpha_used": bool(n.outputs["Alpha"].links)} for n in nodes if n.type == "TEX_IMAGE"}
    if "height" in nodes:
        bump = nodes["height"]
        row["height"] = {"strength": bump.inputs["Strength"].default_value, "distance": bump.inputs["Distance"].default_value,
                         "height_from": [l.from_node.name for l in bump.inputs["Height"].links], "normal_from": upstream(bump.inputs["Normal"])}
    row["relief"] = {n.name: n.inputs[1].default_value for n in nodes if n.name in ("relief right", "relief up")}
    return row
out = {"materials": {name: told(name) for name in sys.argv[sys.argv.index("--") + 2:]}}
out["objects"] = {o.name: {"shift": list(o.get("set_shift3", [])), "scale": list(o.get("set_scale3", []))} for o in bpy.data.objects if o.type == "MESH"}
paved = bpy.data.objects["paved"].data
tones = [round(d.value, 6) for d in paved.attributes["tone"].data]
out["paved"] = {"faces": len(paved.polygons), "tones": len(tones), "different": len(set(tones)), "flags": paved["set_flags"]}
open(sys.argv[sys.argv.index("--") + 1], "w").write(json.dumps(out))
"""


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class RendersATexturedSet(unittest.TestCase):
    """A pbr material's picture files, on real frames, 64 pixels a side. The pictures are made here: red and green
    stripes, four normal maps that each lean the surface one known way, and a grey picture that is see-through all
    over. One build, seventeen views, and the saved scene's node trees read back."""

    FOLDER = "u1/p1/textures"
    LEANS = {"plus_u": (204, 128, 230), "minus_u": (51, 128, 230), "plus_v": (128, 204, 230), "minus_v": (128, 51, 230)}

    @classmethod
    def setUpClass(cls):
        with open(FIXTURE) as fh:
            base = json.load(fh)
        cls.folder = tempfile.mkdtemp(prefix="avt-set-texture-test-")
        local = {}

        def picture(name, colour_at):
            local[f"{cls.FOLDER}/{name}.png"] = os.path.join(cls.folder, f"{name}.png")
            write_picture(local[f"{cls.FOLDER}/{name}.png"], colour_at)
            return f"{cls.FOLDER}/{name}.png"

        stripes = picture("stripes", lambda u, v: (255, 0, 0) if u < 0.5 else (0, 255, 0))
        grey = picture("grey", lambda u, v: (180, 180, 180))
        materials = dict(base["materials"])
        materials["stripes_2m"] = {"kind": "pbr", "base_colour": stripes, "scale": 2}
        materials["stripes_4m"] = {"kind": "pbr", "base_colour": stripes, "scale": 4}
        materials["no_picture"] = {"kind": "pbr", "colour": [0.6, 0.6, 0.6]}
        materials["tinted"] = {"kind": "pbr", "base_colour": grey, "tint": [1.0, 0.2, 0.2]}
        materials["plain"] = {"kind": "pbr", "base_colour": grey}
        # the same grey with an alpha channel that says every pixel is see-through
        clear = f"{cls.FOLDER}/clear.png"
        local[clear] = os.path.join(cls.folder, "clear.png")
        import cv2
        import numpy as np
        cv2.imwrite(local[clear], np.dstack([np.full((64, 64, 3), 180, np.uint8), np.zeros((64, 64, 1), np.uint8)]))
        materials["see_through"] = {"kind": "pbr", "base_colour": clear}
        # every file a material can name, with a scale and a relief that are not the defaults
        rough = picture("rough", lambda u, v: (90, 90, 90))
        height = picture("height", lambda u, v: (int(255 * u),) * 3)
        materials["full"] = {"kind": "pbr", "base_colour": grey, "roughness_map": rough, "normal": f"{cls.FOLDER}/lean_plus_u.png", "displacement": height, "scale": 2, "bump": 1.5}
        for name, colour in cls.LEANS.items():
            materials[f"lean_{name}"] = {"kind": "pbr", "base_colour": grey, "normal": picture(f"lean_{name}", lambda u, v, c=colour: c), "scale": 1}
        materials["lean_plus_u_flat"] = dict(materials["lean_plus_u"], bump=0)
        # a height file of smooth waves, two to a repeat, at three reliefs
        waves = picture("waves", lambda u, v: (int(127.5 + 127.5 * math.sin(4 * math.pi * u)),) * 3)
        for relief in (0, 1, 2):
            materials[f"waves_{relief}"] = {"kind": "pbr", "base_colour": grey, "displacement": waves, "scale": 2, "bump": relief}
        ground = dict(base["ground"], level=-1.0, radius=100.0, horizon_top=20.0)
        ground.pop("note", None)
        view = {"focal": 64, "focal_width": 64, "frame": [64, 64]}
        down = lambda name, x, y: dict(view, name=name, at=[x, y, 8], heading=0, tilt=89)
        objects = [
            {"name": "floor_2m", "kind": "box", "at": [-30, 60, 0], "size": [10, 10, 0.2], "material": "stripes_2m"},
            {"name": "floor_4m", "kind": "box", "at": [-10, 60, 0], "size": [10, 10, 0.2], "material": "stripes_4m"},
            # the same floor made half the size inside a group that doubles it: the picture must still repeat every 2 m
            {"name": "doubled", "kind": "group", "at": [10, 60, 0], "scale": 2, "children": [
                {"name": "floor_doubled", "kind": "box", "at": [0, 0, 0], "size": [5, 5, 0.1], "material": "stripes_2m"}]},
            {"name": "floor_flat", "kind": "box", "at": [30, 60, 0], "size": [10, 10, 0.2], "material": "no_picture"},
            {"name": "floor_tinted", "kind": "box", "at": [50, 60, 0], "size": [10, 10, 0.2], "material": "tinted"},
            # the 2 m floor again, 20 m away: a whole number of repeats, so only its own start can tell the two apart
            {"name": "floor_2m_far", "kind": "box", "at": [-30, 80, 0], "size": [10, 10, 0.2], "material": "stripes_2m"},
            {"name": "floor_plain", "kind": "box", "at": [-10, 80, 0], "size": [10, 10, 0.2], "material": "plain"},
            {"name": "floor_clear", "kind": "box", "at": [10, 80, 0], "size": [10, 10, 0.2], "material": "see_through"},
            {"name": "tile_flat_relief", "kind": "box", "at": [-9, -10, 0], "size": [4, 4, 0.2], "material": "lean_plus_u_flat"},
            {"name": "tile_full", "kind": "box", "at": [-3, -10, 0], "size": [4, 4, 0.2], "material": "full"},
            {"name": "paved", "kind": "paving", "at": [9, -10, 0], "region": [[-2, -2], [2, -2], [2, 2], [-2, 2]], "flag": [0.4, 0.8], "joint": 0.02, "thickness": 0.05, "material": "stripes_2m"},
        ]
        views = [down("over_2m", -30, 60), down("over_4m", -10, 60), down("over_doubled", 10, 60), down("over_flat", 30, 60), down("over_tinted", 50, 60),
                 down("over_2m_far", -30, 80), down("over_plain", -10, 80), down("over_clear", 10, 80)]
        views.append(dict(view, name="tile_flat_relief", at=[-9, -10, 6], heading=0, tilt=89))
        for i, relief in enumerate((0, 1, 2)):
            objects.append({"name": f"tile_waves_{relief}", "kind": "box", "at": [-9 + 6 * i, -20, 0], "size": [4, 4, 0.2], "material": f"waves_{relief}"})
            views.append(dict(view, name=f"tile_waves_{relief}", at=[-9 + 6 * i, -20, 6], heading=0, tilt=89))
        for i, name in enumerate(cls.LEANS):
            x = -9 + 6 * i
            objects.append({"name": f"tile_{name}", "kind": "box", "at": [x, 0, 0], "size": [4, 4, 0.2], "material": f"lean_{name}"})
            views.append(dict(view, name=f"tile_{name}", at=[x, 0, 6], heading=0, tilt=89))
        for i, name in enumerate(("plus_u", "minus_u")):
            # a wall whose +X face is looked at from +X, and a wall whose -Y face is looked at from -Y
            objects.append({"name": f"wall_x_{name}", "kind": "box", "at": [-20, -6 + 12 * i, 0], "size": [1, 4, 4], "material": f"lean_{name}"})
            views.append(dict(view, name=f"wall_x_{name}", at=[-14, -6 + 12 * i, 2], heading=270, tilt=0))
            objects.append({"name": f"wall_y_{name}", "kind": "box", "at": [20 + 12 * i, 20, 0], "size": [4, 1, 4], "material": f"lean_{name}"})
            views.append(dict(view, name=f"wall_y_{name}", at=[20 + 12 * i, 14, 2], heading=180, tilt=0))
        # the sun stands 30 degrees up, between +X and -Y: it lights a floor, a +X face and a -Y face
        sky = dict(base["sky"], sun={"elevation": 30, "azimuth": 315, "strength": 4.0, "angle": 2.0, "colour": [1, 1, 1]})
        plan = {"version": 1, "name": "textured", "materials": materials, "sky": sky, "ground": ground, "objects": objects, "views": views, "orbits": []}
        cls.local = local
        path = os.path.join(cls.folder, "plan.json")
        with open(path, "w") as fh:
            json.dump(plan, fh)
        handed = os.path.join(cls.folder, "textures.json")
        with open(handed, "w") as fh:
            json.dump(local, fh)
        cls.out = os.path.join(cls.folder, "out")
        cls.ran = run_blender(["-P", SCRIPT, "--", "--plan", path, "--textures", handed, "--out", cls.out, "--pct", "100", "--samples", "4"])
        cls.report = None
        if cls.ran.returncode == 0:
            with open(os.path.join(cls.out, "report.json")) as fh:
                cls.report = json.load(fh)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def still(self, name):
        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-2000:])
        row = next(v for v in self.report["views"] if v["name"] == name)
        return os.path.join(self.out, row["file"])

    def test_the_picture_reaches_the_render_and_a_material_with_no_picture_stays_one_colour(self):
        red, green, changes = stripes_down_the_middle(self.still("over_2m"))
        self.assertGreater(red, 12)
        self.assertGreater(green, 12)
        self.assertGreater(changes, 2)
        self.assertEqual(stripes_down_the_middle(self.still("over_flat")), (0, 0, 0))

    def test_scale_is_the_metres_one_repeat_covers(self):
        # the view sees about 8 m of floor: four repeats of a 2 m picture, two of a 4 m one
        fine = stripes_down_the_middle(self.still("over_2m"))[2]
        coarse = stripes_down_the_middle(self.still("over_4m"))[2]
        self.assertIn(fine, (7, 8, 9), f"{fine} changes at 2 m")
        self.assertIn(coarse, (3, 4, 5), f"{coarse} changes at 4 m")

    def test_a_group_that_scales_an_object_does_not_stretch_its_picture(self):
        fine = stripes_down_the_middle(self.still("over_2m"))[2]
        doubled = stripes_down_the_middle(self.still("over_doubled"))[2]
        self.assertLessEqual(abs(fine - doubled), 1, f"{fine} changes on the plain floor, {doubled} on the doubled one")

    def test_two_objects_a_whole_number_of_repeats_apart_do_not_show_the_same_patch(self):
        import cv2
        import numpy as np

        near = cv2.imread(self.still("over_2m")).astype(int)
        far = cv2.imread(self.still("over_2m_far")).astype(int)
        # the same floor, the same camera over it, the same sun: only where the picture starts differs
        self.assertEqual(stripes_down_the_middle(self.still("over_2m_far"))[2], stripes_down_the_middle(self.still("over_2m"))[2])
        self.assertGreater(float(np.abs(near - far).mean()), 20.0)

    def test_a_see_through_base_colour_is_drawn_as_its_colour_not_black(self):
        plain = centre_light(self.still("over_plain"))
        clear = centre_light(self.still("over_clear"))
        self.assertGreater(plain, 150, plain)
        self.assertLess(abs(plain - clear), 12, (plain, clear))

    def test_bump_sets_how_far_a_normal_map_leans_the_surface(self):
        # the same normal map at bump 0 is a flat floor: between the map leaning to the sun and away from it
        light = {name: centre_light(self.still(f"tile_{name}")) for name in ("plus_u", "minus_u", "flat_relief")}
        plain = centre_light(self.still("over_plain"))
        self.assertGreater(light["plus_u"], light["flat_relief"] + 25, light)
        self.assertGreater(light["flat_relief"], light["minus_u"] + 25, light)
        self.assertLess(abs(light["flat_relief"] - plain), 12, (light, plain))

    def test_bump_sets_how_far_a_height_file_leans_the_surface_and_2_is_more_than_1(self):
        uneven = {relief: ripple(self.still(f"tile_waves_{relief}")) for relief in (0, 1, 2)}
        self.assertLess(uneven[0], 2.0, uneven)
        self.assertGreater(uneven[1], uneven[0] + 4.0, uneven)
        self.assertGreater(uneven[2], uneven[1] * 1.4, uneven)

    def test_the_saved_scene_links_every_file_to_the_shader_and_starts_each_object_and_flag_at_its_own_place(self):
        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-2000:])
        probe = os.path.join(self.folder, "nodes.py")
        with open(probe, "w") as fh:
            fh.write(NODE_PROBE)
        answer = os.path.join(self.folder, "nodes.json")
        ran = run_blender([os.path.join(self.out, "set.blend"), "-P", probe, "--", answer, "full", "lean_plus_u", "stripes_2m"])
        self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
        with open(answer) as fh:
            got = json.load(fh)
        full = got["materials"]["full"]
        # the roughness file drives the roughness; the height file's node is the last word on the normal, and the
        # normal map reaches the shader through it: neither replaces the other
        self.assertEqual(full["bsdf"]["Roughness"], ["picture roughness_map"])
        self.assertEqual(full["bsdf"]["Normal"], ["height"])
        self.assertEqual(full["height"]["height_from"], ["picture displacement"])
        self.assertIn("picture normal", full["height"]["normal_from"])
        self.assertIn("picture normal", full["normal_from"])
        self.assertIn("picture displacement", full["normal_from"])
        self.assertIn("picture base_colour", full["colour_from"])
        # bump 1.5 on a 2 m picture: the normal map's lean is multiplied by it, and so is the height's reach
        self.assertEqual(full["relief"], {"relief right": 1.5, "relief up": 1.5})
        self.assertTrue({"relief right", "relief up"} <= set(full["height"]["normal_from"]), full["height"]["normal_from"])
        self.assertAlmostEqual(full["height"]["distance"], 0.02 * 2 * 1.5, places=6)
        self.assertEqual(full["height"]["strength"], 1.0)
        # every picture is laid on by the object's own size, the object's own start and the flag's own tone
        self.assertEqual(full["attributes"], {"object scale": ["OBJECT", "set_scale3"], "object shift": ["OBJECT", "set_shift3"], "flag tone": ["GEOMETRY", "tone"]})
        self.assertEqual(sorted(full["pictures"]), ["picture base_colour", "picture displacement", "picture normal", "picture roughness_map"])
        for name, picture in full["pictures"].items():
            self.assertTrue({"object scale", "object shift", "flag tone"} <= set(picture["vector_from"]), (name, picture["vector_from"]))
            self.assertEqual([picture["projection"], picture["alpha"], picture["alpha_used"]], ["BOX", "NONE", False], name)
            self.assertEqual(picture["space"], "sRGB" if name == "picture base_colour" else "Non-Color", name)
        # a material with a normal map and no height file: the map itself is the normal
        lean = got["materials"]["lean_plus_u"]
        self.assertNotIn("height", lean)
        self.assertIn("picture normal", lean["normal_from"])
        self.assertEqual(lean["bsdf"]["Roughness"], None)
        self.assertEqual(lean["relief"], {"relief right": 1.0, "relief up": 1.0})
        # two objects of one material start the picture at different places, each a part of one repeat
        shifts = {name: tuple(row["shift"]) for name, row in got["objects"].items()}
        self.assertTrue(all(len(s) == 3 and all(0.0 <= v < 1.0 for v in s) for s in shifts.values()), shifts)
        self.assertNotEqual(shifts["floor_2m"], shifts["floor_2m_far"])
        self.assertEqual(len(set(shifts.values())), len(shifts))
        self.assertEqual(shifts["floor_2m"], tuple(G.picture_shift("floor_2m")))
        # and two flags of one paving carry different tones, which move the picture flag by flag
        paved = got["paved"]
        self.assertEqual(paved["tones"], paved["faces"])
        self.assertGreater(paved["flags"], 8)
        self.assertGreater(paved["different"], paved["flags"] // 2)
        self.assertIn("flag tone", got["materials"]["stripes_2m"]["pictures"]["picture base_colour"]["vector_from"])

    def test_a_tint_multiplies_the_picture(self):
        # the same grey picture: untinted it is grey, tinted [1, 0.2, 0.2] it is red
        plain = mean_colour(self.still("tile_plus_v"))
        tinted = mean_colour(self.still("over_tinted"))
        self.assertLess(abs(plain[0] - plain[1]), 25, plain)
        self.assertGreater(tinted[0], 1.5 * tinted[1], tinted)
        self.assertGreater(tinted[0], 1.5 * tinted[2], tinted)

    def test_a_normal_map_leans_a_floor_the_way_the_picture_lies_on_it(self):
        # on a top face the picture's right is -Y and its up is +X; the sun stands in +X and -Y
        light = {name: centre_light(self.still(f"tile_{name}")) for name in self.LEANS}
        self.assertGreater(light["plus_u"], light["minus_u"] + 60, light)
        self.assertGreater(light["plus_v"], light["minus_v"] + 60, light)

    def test_a_normal_map_leans_a_wall_the_way_the_picture_lies_on_it(self):
        # on a +X face the picture's right is +Y, away from this sun; on a -Y face it is +X, towards it
        wall_x = {name: centre_light(self.still(f"wall_x_{name}")) for name in ("plus_u", "minus_u")}
        wall_y = {name: centre_light(self.still(f"wall_y_{name}")) for name in ("plus_u", "minus_u")}
        self.assertGreater(wall_x["minus_u"], wall_x["plus_u"] + 60, wall_x)
        self.assertGreater(wall_y["plus_u"], wall_y["minus_u"] + 60, wall_y)

    def test_the_report_names_every_textured_material_and_file_and_the_scene_holds_the_pictures(self):
        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-2000:])
        textured = {m["name"]: m for m in self.report["textured_materials"]}
        self.assertEqual(sorted(textured), ["full", "lean_minus_u", "lean_minus_v", "lean_plus_u", "lean_plus_u_flat", "lean_plus_v", "plain", "see_through", "stripes_2m", "stripes_4m", "tinted", "waves_0", "waves_1", "waves_2"])
        self.assertEqual(textured["full"], {"name": "full", "scale": 2.0, "files": {"base_colour": f"{self.FOLDER}/grey.png", "roughness_map": f"{self.FOLDER}/rough.png", "normal": f"{self.FOLDER}/lean_plus_u.png", "displacement": f"{self.FOLDER}/height.png"}})
        self.assertEqual(textured["stripes_4m"], {"name": "stripes_4m", "scale": 4.0, "files": {"base_colour": f"{self.FOLDER}/stripes.png"}})
        self.assertEqual(textured["lean_plus_u"]["files"], {"base_colour": f"{self.FOLDER}/grey.png", "normal": f"{self.FOLDER}/lean_plus_u.png"})
        self.assertEqual([m["name"] for m in self.report["flat_materials"]], ["no_picture"])
        self.assertEqual([t["path"] for t in self.report["textures"]], sorted(self.local))
        self.assertTrue(all(t["width"] == 64 and t["height"] == 64 and t["bytes"] > 50 for t in self.report["textures"]))
        # each file as the build read it: its size and its sha256, so a file written over later leaves a trace
        import hashlib
        for row in self.report["textures"]:
            with open(self.local[row["path"]], "rb") as fh:
                data = fh.read()
            self.assertEqual([row["bytes"], row["sha256"]], [len(data), hashlib.sha256(data).hexdigest()], row["path"])
        # each file here has one use, colour or data: read once, packed once, and the report says how much
        self.assertEqual([t["loads"] for t in self.report["textures"]], [1] * len(self.local))
        self.assertEqual(self.report["texture_loads"], len(self.local))
        self.assertEqual(self.report["texture_bytes_packed"], sum(t["bytes"] for t in self.report["textures"]))
        # the scene file carries the pictures itself: the job's folder is removed once it is uploaded
        probe = os.path.join(self.folder, "packed.py")
        with open(probe, "w") as fh:
            fh.write('import bpy, json, sys\nout = [[i.name, bool(i.packed_file), i.colorspace_settings.name] for i in bpy.data.images if i.source == "FILE"]\n'
                     'open(sys.argv[sys.argv.index("--") + 1], "w").write(json.dumps(sorted(out)))\n')
        listed = os.path.join(self.folder, "packed.json")
        ran = run_blender([os.path.join(self.out, "set.blend"), "-P", probe, "--", listed])
        self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
        with open(listed) as fh:
            images = json.load(fh)
        self.assertEqual(len(images), 10)
        self.assertTrue(all(packed for _, packed, _ in images), images)
        self.assertEqual(sorted({space for _, _, space in images}), ["Non-Color", "sRGB"])


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class RefusesATextureItCannotRead(unittest.TestCase):
    """A pbr material's file that is not there, or is not a picture, stops the build and is named. No flat colour stands in."""

    PATH = "u1/p1/textures/paving.jpg"

    def build(self, handed):
        with open(FIXTURE) as fh:
            plan = json.load(fh)
        plan["materials"]["scan"] = {"kind": "pbr", "base_colour": self.PATH}
        plan["views"], plan["orbits"] = [], []
        folder = tempfile.mkdtemp(prefix="avt-set-texture-test-")
        try:
            path = os.path.join(folder, "plan.json")
            with open(path, "w") as fh:
                json.dump(plan, fh)
            args = ["-P", SCRIPT, "--", "--plan", path, "--out", os.path.join(folder, "out"), "--no-render"]
            if handed is not None:
                record = os.path.join(folder, "textures.json")
                with open(record, "w") as fh:
                    json.dump(handed(folder), fh)
                args += ["--textures", record]
            ran = run_blender(args)
            last = [l for l in ran.stderr.splitlines() if l.strip()][-1] if ran.stderr.strip() else ""
            return ran.returncode, last, os.path.exists(os.path.join(folder, "out", "set.blend"))
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    def test_a_file_that_was_not_handed_to_the_build_stops_it_by_name(self):
        for handed in (None, lambda folder: {}):
            code, last, saved = self.build(handed)
            self.assertEqual(code, 1)
            self.assertFalse(saved)
            self.assertEqual(last, f"The set was not built: material scan: its base_colour file {self.PATH} was not handed to this build. Put the file in the project's textures in AVT, then build again. Change the plan on Setup, save it and build again.")

    def test_a_file_that_did_not_arrive_stops_it_by_name(self):
        code, last, saved = self.build(lambda folder: {self.PATH: os.path.join(folder, "nowhere.jpg")})
        self.assertEqual(code, 1)
        self.assertFalse(saved)
        self.assertIn(f"material scan: its base_colour file {self.PATH} is not in this build's folder", last)

    def test_a_file_that_is_not_a_picture_stops_it_by_name(self):
        def handed(folder):
            local = os.path.join(folder, "paving.jpg")
            with open(local, "wb") as fh:
                fh.write(b"this is not a picture " * 40)
            return {self.PATH: local}
        code, last, saved = self.build(handed)
        self.assertEqual(code, 1)
        self.assertFalse(saved)
        self.assertIn(f"material scan: its base_colour file {self.PATH} could not be read as a picture", last)

    def test_half_a_jpeg_stops_it_by_name(self):
        # Blender opens a JPEG that was cut short and draws the missing half grey, without a word
        def handed(folder):
            import cv2
            import numpy as np

            whole = os.path.join(folder, "whole.jpg")
            cv2.imwrite(whole, np.random.default_rng(3).integers(0, 255, (256, 256, 3), np.uint8))
            with open(whole, "rb") as fh:
                data = fh.read()
            local = os.path.join(folder, "paving.jpg")
            with open(local, "wb") as fh:
                fh.write(data[:len(data) // 2])
            return {self.PATH: local}
        code, last, saved = self.build(handed)
        self.assertEqual(code, 1)
        self.assertFalse(saved)
        self.assertEqual(last, f"The set was not built: material scan: its base_colour file {self.PATH} is cut short or damaged and cannot be read to its last row (JPEG error: Premature end of JPEG file). Upload the file again, then build again. Change the plan on Setup, save it and build again.")

    def test_a_whole_jpeg_is_taken(self):
        def handed(folder):
            import cv2
            import numpy as np

            local = os.path.join(folder, "paving.jpg")
            cv2.imwrite(local, np.random.default_rng(3).integers(0, 255, (256, 256, 3), np.uint8))
            return {self.PATH: local}
        code, last, saved = self.build(handed)
        self.assertEqual([code, saved], [0, True], last)

    def test_a_jpeg_written_to_mislead_the_reader_of_its_header_stops_it_by_name(self):
        # the real picture is 300 by 40; a reader that steps by block lengths would read 16 by 16 from it
        code, last, saved = self.build(lambda folder: {self.PATH: decoy_jpeg(os.path.join(folder, "paving.jpg"))})
        self.assertEqual(code, 1)
        self.assertFalse(saved)
        self.assertEqual(last, f"The set was not built: material scan: its base_colour file {self.PATH} is a picture whose size in pixels could not be read from its header: the header is damaged, or is not written the plain way. Save it again as a plain JPEG or PNG, upload it, then build again. Change the plan on Setup, save it and build again.")

    def test_a_small_file_that_declares_a_huge_picture_stops_it_by_name_before_it_is_opened(self):
        # 33 bytes that say they are 60000 by 60000 pixels: about fourteen gigabytes once opened
        def handed(folder):
            local = os.path.join(folder, "paving.png")
            with open(local, "wb") as fh:
                fh.write(b"\x89PNG\r\n\x1a\n" + (13).to_bytes(4, "big") + b"IHDR" + (60000).to_bytes(4, "big") + (60000).to_bytes(4, "big") + bytes([8, 2, 0, 0, 0]) + bytes(4))
            return {self.PATH: local}
        code, last, saved = self.build(handed)
        self.assertEqual(code, 1)
        self.assertFalse(saved)
        self.assertEqual(last, f"The set was not built: material scan: its base_colour file {self.PATH} is 60000 by 60000 pixels; 16384 is the longest side a texture file may have. Use a smaller picture (4K is enough for a set). Change the plan on Setup, save it and build again.")


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class HoldsPicturesToWhatABuildCanHold(unittest.TestCase):
    """The picture loader's own limits, run inside Blender on a real 64 by 64 picture with the limits set small."""

    PATH = "u1/p1/textures/paving.png"
    WHO = f"material scan: its base_colour file {PATH}"

    def ask(self, body, make=None):
        folder = tempfile.mkdtemp(prefix="avt-set-picture-test-")
        try:
            if make is None:
                local = os.path.join(folder, "paving.png")
                write_picture(local, lambda u, v: (120, 120, 120))
            else:
                local = make(folder)
            probe = os.path.join(folder, "probe.py")
            answer = os.path.join(folder, "answer.json")
            with open(probe, "w") as fh:
                fh.write(
                    "import bpy, json, os, sys\n"
                    f"sys.path.insert(0, {os.path.dirname(SCRIPT)!r})\n"
                    "import set_build as B\n"
                    "G = B.G\n"
                    f"PATH, LOCAL = {self.PATH!r}, {local!r}\n"
                    "pictures = B.Pictures({PATH: LOCAL})\n"
                    "said = []\n"
                    "def load(field, data):\n"
                    "    try:\n"
                    "        pictures.load('scan', field, PATH, data)\n"
                    "        said.append('')\n"
                    "    except ValueError as e:\n"
                    "        said.append(str(e))\n"
                    + body
                    + "\nout = dict(said=said, read=pictures.read, pixels=pictures.pixels, bytes=pictures.bytes, size=os.path.getsize(LOCAL), images=len([i for i in bpy.data.images if i.source == 'FILE']))\n"
                    f"open({answer!r}, 'w').write(json.dumps(out))\n"
                )
            ran = run_blender(["-P", probe])
            self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
            with open(answer) as fh:
                return json.load(fh)
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    def test_what_blender_read_is_checked_again_and_a_picture_too_large_is_dropped(self):
        # the header says small and Blender reads 64 by 64: Blender's reading is the one that counts
        got = self.ask("G.picture_size = lambda data: (1, 1)\nG.MAX_TEXTURE_SIDE = 32\nload('base_colour', False)\n")
        self.assertEqual(got["said"], [f"{self.WHO} is 64 by 64 pixels; 32 is the longest side a texture file may have. Use a smaller picture (4K is enough for a set)"])
        self.assertEqual([got["read"], got["pixels"], got["bytes"], got["images"]], [{}, 0, 0, 0])

    DECOY = staticmethod(lambda folder: decoy_jpeg(os.path.join(folder, "paving.jpg")))
    DEEP = staticmethod(lambda folder: deep_png(os.path.join(folder, "paving.png")))
    NOTHING_HELD = [{}, 0, 0, 0]

    def held(self, got):
        return [got["read"], got["pixels"], got["bytes"], got["images"]]

    def test_a_picture_that_opens_at_another_size_than_its_header_says_is_refused_before_a_row_is_read(self):
        # The header reader is made to answer as a reader that steps by block lengths would on this file (16 by
        # 16). The picture library reads the real size from the file, 300 by 40, and the build stops there.
        lied = "G.picture_size = lambda data: (16, 16)\n"
        got = self.ask(ROWS_SPY + lied + "load('base_colour', False)\nsaid.append(len(rows))\n", self.DECOY)
        self.assertEqual(got["said"], [f"{self.WHO} says 16 by 16 pixels in its header and is 300 by 40 when it is opened. Save it again as a plain JPEG or PNG, upload it, then build again", 0])
        self.assertEqual(self.held(got), self.NOTHING_HELD)
        # the opened size is held to the longest side and to the build's pixels, again before a row is read
        got = self.ask(ROWS_SPY + lied + "G.MAX_TEXTURE_SIDE = 64\nload('base_colour', False)\nsaid.append(len(rows))\n", self.DECOY)
        self.assertEqual(got["said"], [f"{self.WHO} is 300 by 40 pixels; 64 is the longest side a texture file may have. Use a smaller picture (4K is enough for a set)", 0])
        got = self.ask(ROWS_SPY + "G.picture_size = lambda data: (300, 40)\nG.MAX_TEXTURE_PIXELS_TOTAL = 300 * 40 - 1\nG.picture_weight = lambda data: 0\nload('base_colour', False)\nsaid.append(len(rows))\n", self.DECOY)
        self.assertEqual(len(got["said"]), 2)
        self.assertIn("takes this build's pictures past 0 million pixels together", got["said"][0])
        self.assertEqual(got["said"][1], 0)
        # and with the picture library's reading taken away, what Blender opened is held the same way before it is packed
        got = self.ask(NO_ROW_CHECK + lied + "load('base_colour', False)\n", self.DECOY)
        self.assertEqual(got["said"], [f"{self.WHO} says 16 by 16 pixels in its header and is 300 by 40 when it is opened. Save it again as a plain JPEG or PNG, upload it, then build again"])
        self.assertEqual(self.held(got), self.NOTHING_HELD)
        # a file whose header and picture agree reads its rows and is taken
        got = self.ask(ROWS_SPY + "load('base_colour', False)\nsaid.append(len(rows))\n")
        self.assertEqual(got["said"], ["", 1])
        self.assertEqual(got["images"], 1)

    def test_a_picture_of_16_bits_a_channel_counts_four_times(self):
        four = 4 * 64 * 64
        past = f"{self.WHO} takes this build's pictures past 0 million pixels together, the most one build holds in memory (64 pictures of 4096 by 4096; a file used as colour and as data counts twice, a picture of 16 bits a channel four times). Use smaller pictures, or texture fewer materials"
        got = self.ask("load('base_colour', False)\n", self.DEEP)
        self.assertEqual([got["said"], got["pixels"], got["images"]], [[""], four, 1])
        got = self.ask(f"G.MAX_TEXTURE_PIXELS_TOTAL = {four}\nload('base_colour', False)\n", self.DEEP)
        self.assertEqual([got["said"], got["pixels"]], [[""], four])
        # one pixel short: refused from the header's own bit depth, before the file is opened
        got = self.ask(ROWS_SPY + f"G.MAX_TEXTURE_PIXELS_TOTAL = {four - 1}\nload('base_colour', False)\nsaid.append([len(opens), len(rows)])\n", self.DEEP)
        self.assertEqual([got["said"], self.held(got)], [[past, [0, 0]], self.NOTHING_HELD])
        # with the header's bit depth not read: refused from what the picture library says it is, before a row
        blind = "G.picture_weight = lambda data: 1\n"
        got = self.ask(ROWS_SPY + blind + f"G.MAX_TEXTURE_PIXELS_TOTAL = {four - 1}\nload('base_colour', False)\nsaid.append([len(opens), len(rows)])\n", self.DEEP)
        self.assertEqual([got["said"], self.held(got)], [[past, [1, 0]], self.NOTHING_HELD])
        # and with that taken away too: refused from how Blender holds it (as floats), before it is packed
        got = self.ask(NO_ROW_CHECK + blind + f"G.MAX_TEXTURE_PIXELS_TOTAL = {four - 1}\nload('base_colour', False)\n", self.DEEP)
        self.assertEqual([got["said"], self.held(got)], [[past], self.NOTHING_HELD])
        # the same size at 8 bits a channel is a quarter of it
        got = self.ask(f"G.MAX_TEXTURE_PIXELS_TOTAL = {four - 1}\nload('base_colour', False)\n")
        self.assertEqual([got["said"], got["pixels"]], [[""], 64 * 64])

    def test_a_file_used_as_colour_and_as_data_is_read_twice_and_counted_twice(self):
        got = self.ask("load('base_colour', False)\nload('roughness_map', True)\nload('base_colour', False)\n")
        self.assertEqual(got["said"], ["", "", ""])
        self.assertEqual({k: v for k, v in got["read"][self.PATH].items() if k != "sha256"}, {"path": self.PATH, "width": 64, "height": 64, "bytes": got["size"], "loads": 2})
        self.assertRegex(got["read"][self.PATH]["sha256"], "^[0-9a-f]{64}$")
        self.assertEqual([got["pixels"], got["bytes"], got["images"]], [2 * 64 * 64, 2 * got["size"], 2])

    def test_the_pictures_of_one_build_together_stop_at_a_count_of_pixels(self):
        got = self.ask("G.MAX_TEXTURE_PIXELS_TOTAL = 64 * 64 + 1\nload('base_colour', False)\nload('roughness_map', True)\n")
        self.assertEqual(got["said"][0], "")
        self.assertEqual(got["said"][1], f"material scan: its roughness_map file {self.PATH} takes this build's pictures past 0 million pixels together, the most one build holds in memory (64 pictures of 4096 by 4096; a file used as colour and as data counts twice, a picture of 16 bits a channel four times). Use smaller pictures, or texture fewer materials")
        self.assertEqual([got["read"][self.PATH]["loads"], got["images"]], [1, 1])

    def test_the_files_of_one_build_together_stop_at_what_a_scene_file_packs(self):
        got = self.ask("G.MAX_TEXTURE_BYTES_TOTAL = os.path.getsize(LOCAL) * 2 - 1\nload('base_colour', False)\nload('roughness_map', True)\n")
        self.assertEqual(got["said"][0], "")
        self.assertEqual(got["said"][1], f"material scan: its roughness_map file {self.PATH} takes this build's texture files past 0 MB together, the most one scene file packs (a file used as colour and as data is packed twice). Use smaller pictures, or texture fewer materials")
        self.assertEqual([got["read"][self.PATH]["loads"], got["bytes"]], [1, got["size"]])

# ---- haze by distance, the sun's glow, worn stones: three things a plan may ask for --------------------------

AIR_PROBE = """
import bpy, json, sys
from mathutils import Vector
out = {"materials": {}, "meshes": {}}
for mat in bpy.data.materials:
    tree = mat.node_tree
    surface = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"].links[0].from_node
    air = tree.nodes.get("haze air")
    out["materials"][mat.name] = {"types": sorted({n.type for n in tree.nodes}), "named": sorted(n.name for n in tree.nodes if n.name.startswith(("haze", "glow"))),
                                  "surface": surface.name, "surface_type": surface.type, "under": [link.from_node.type for socket in surface.inputs for link in socket.links],
                                  "air": None if air is None else [round(c, 5) for c in air.inputs["Color"].default_value][:3],
                                  "air_wired": None if air is None else sum(len(socket.links) for socket in air.inputs)}
world = bpy.context.scene.world.node_tree
out["world"] = {"types": sorted(n.type for n in world.nodes), "named": sorted(n.name for n in world.nodes if n.name in ("sun glow", "glow share")),
                "surface": next(n for n in world.nodes if n.type == "OUTPUT_WORLD").inputs["Surface"].links[0].from_node.type}
sun = bpy.data.objects["Set sun"]
out["sun"] = {"energy": sun.data.energy, "angle": round(sun.data.angle, 6), "colour": [round(c, 6) for c in sun.data.color], "shadow": bool(sun.data.use_shadow),
              "to_sun": [round(v, 5) for v in (sun.matrix_world.to_3x3() @ Vector((0, 0, 1)))]}
for obj in bpy.data.objects:
    if obj.type == "MESH" and obj.get("set_kind") == "paving":
        heights = [(obj.matrix_world @ v.co).z for v in obj.data.vertices]
        out["meshes"][obj.name] = {"verts": len(obj.data.vertices), "faces": len(obj.data.polygons), "custom_normals": bool(obj.data.has_custom_normals),
                                   "smooth": sum(1 for p in obj.data.polygons if p.use_smooth), "low": min(heights), "high": max(heights),
                                   "materials": [m.name for m in obj.data.materials if m], "flags": obj.data.get("set_flags"), "irregular": obj.data.get("set_irregular")}
with open(sys.argv[sys.argv.index("--") + 1], "w") as fh:
    json.dump(out, fh)
"""


def light_of(path):
    """A frame developed on the standard film, as light: rows by columns by (R, G, B), 0 to 1, the screen's curve taken off."""
    import cv2
    import numpy as np

    image = cv2.imread(path)[:, :, ::-1].astype(np.float64) / 255.0
    return np.where(image <= 0.04045, image / 12.92, ((image + 0.055) / 1.055) ** 2.4)


def pixels_of(path):
    """A frame as written: rows by columns by (R, G, B), 0 to 255."""
    import cv2

    return cv2.imread(path)[:, :, ::-1].astype(int)


class Builds:
    """Several small plans built and rendered, 64 pixels a side unless a view says otherwise."""

    SAMPLES = "4"

    @classmethod
    def build_all(cls, plans, textures=None, script=SCRIPT, prefix="avt-set-air-test-"):
        cls.folder = tempfile.mkdtemp(prefix=prefix)
        cls.ran, cls.report, cls.out = {}, {}, {}
        handed = None
        if textures:
            handed = os.path.join(cls.folder, "textures.json")
            with open(handed, "w") as fh:
                json.dump(textures(cls.folder), fh)
        for name, plan in plans.items():
            cls.build_one(name, plan, handed, script)

    @classmethod
    def build_one(cls, name, plan, handed=None, script=SCRIPT):
        path = os.path.join(cls.folder, f"{name}.json")
        with open(path, "w") as fh:
            json.dump(plan, fh)
        cls.out[name] = os.path.join(cls.folder, name)
        cls.ran[name] = run_blender(["-P", script, "--", "--plan", path, "--out", cls.out[name], "--pct", "100", "--samples", cls.SAMPLES] + (["--textures", handed] if handed else []))
        if cls.ran[name].returncode == 0:
            with open(os.path.join(cls.out[name], "report.json")) as fh:
                cls.report[name] = json.load(fh)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def still(self, plan, view):
        self.assertEqual(self.ran[plan].returncode, 0, plan + ": " + self.ran[plan].stderr[-2000:])
        row = next(v for v in self.report[plan]["views"] if v["name"] == view)
        return os.path.join(self.out[plan], row["file"])

    def counts(self, plan):
        self.assertEqual(self.ran[plan].returncode, 0, plan + ": " + self.ran[plan].stderr[-2000:])
        return [(v["name"], v["object"], v["sky"], v["void"], v["inside"]) for v in self.report[plan]["views"]]

    def scene(self, plan):
        """What the saved scene of one plan holds (AIR_PROBE), read once."""
        cache = self.__class__.__dict__.get("_scenes")
        if cache is None:
            cache = {}
            setattr(self.__class__, "_scenes", cache)
        if plan not in cache:
            self.assertEqual(self.ran[plan].returncode, 0, plan + ": " + self.ran[plan].stderr[-2000:])
            probe, seen = os.path.join(self.folder, "air_probe.py"), os.path.join(self.folder, f"{plan}_scene.json")
            with open(probe, "w") as fh:
                fh.write(AIR_PROBE)
            ran = subprocess.run([BLENDER, "--python-exit-code", "1", "-b", os.path.join(self.out[plan], "set.blend"), "-P", probe, "--", seen], capture_output=True, text=True, timeout=600)
            self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
            with open(seen) as fh:
                cache[plan] = json.load(fh)
        return cache[plan]


VIEW64 = {"focal": 64, "focal_width": 64, "frame": [64, 64]}
# In a 64 pixel frame with a 64 pixel focal length, a face 4 wide and 4 tall, 10 away, half its width off the middle:
# its middle is these rows and columns (and the same for a face 200 times the size, 200 times as far).
ROWS, LEFT, RIGHT = slice(24, 40), slice(8, 24), slice(40, 56)


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class RendersHazeByDistance(Builds, unittest.TestCase):
    """sky.haze on real frames. A dark and a light face stand 10 m off, and the same two faces 200 times the size
    stand 2 km off, so both pairs fill the same pixels of their view. Each plan differs from "clear" in its sky only."""

    START, FULL, FAR = 100.0, 1500.0, 2000.0
    SKY = {"colour": [0.2, 0.3, 0.6], "horizon_colour": [0.6, 0.65, 0.7], "strength": 1.0}
    # 40 degrees up, between +Y and -X: it lights the near faces (which look toward +Y) and the far ones (toward -X)
    SUN = {"elevation": 40, "azimuth": 135, "strength": 3.0, "angle": 2.0, "colour": [1, 1, 1]}
    TINT = [0.9, 0.5, 0.2]
    GLOW = {"size": 60, "strength": 0.5}
    STRONG = {"size": 60, "strength": 5.0}

    @classmethod
    def setUpClass(cls):
        def textures(folder):
            write_picture(os.path.join(folder, "bars.png"), lambda u, v: (40, 40, 40) if u < 0.5 else (220, 220, 220))
            return {"u1/p1/textures/bars.png": os.path.join(folder, "bars.png")}

        materials = {
            "dark": {"kind": "plain", "colour": [0.3, 0.3, 0.3]}, "light": {"kind": "plain", "colour": [0.8, 0.8, 0.8]},
            "floor": {"kind": "stone_flags", "colour": [0.45, 0.45, 0.45]}, "edge": {"kind": "whitewash", "colour": [0.5, 0.5, 0.5]},
            # one repeat of the bars is 400 m: at 2 km a bar is about 6 pixels wide
            "bars": {"kind": "pbr", "base_colour": "u1/p1/textures/bars.png", "scale": 400},
        }
        far = cls.FAR
        objects = [
            {"name": "near_dark", "kind": "box", "at": [2.5, -10, 0], "size": [4, 1, 4], "material": "dark"},
            {"name": "near_light", "kind": "box", "at": [-2.5, -10, 0], "size": [4, 1, 4], "material": "light"},
            {"name": "far_dark", "kind": "box", "at": [far, 500, 0], "size": [1, 800, 800], "material": "dark"},
            {"name": "far_light", "kind": "box", "at": [far, -500, 0], "size": [1, 800, 800], "material": "light"},
            {"name": "far_bars", "kind": "box", "at": [-far, 0, 0], "size": [1, 1600, 800], "material": "bars"},
        ]
        views = [dict(VIEW64, name="near", at=[0, 0, 2], heading=0, tilt=0),
                 # 400 m up, level: the far faces fill the same pixels the near ones do, and past the ground's edge there is void
                 dict(VIEW64, name="far", at=[0, 0, 400], heading=90, tilt=0),
                 dict(VIEW64, name="far_bars", at=[0, 0, 400], heading=270, tilt=0)]
        ground = {"level": -1.0, "radius": 5000.0, "material": "floor", "horizon_material": "edge", "horizon_top": 20.0}
        # an orbit 400 m up that looks level across its middle: one of its two frames faces the far pair, the other the far bars
        orbits = [dict(VIEW64, name="high", centre=[0, 0], radius=20, height=400, look_at_height=400, frames=2)]
        common = {"version": 1, "name": "haze", "materials": materials, "ground": ground, "objects": objects, "views": views, "orbits": orbits}
        haze = {"start": cls.START, "full": cls.FULL, "strength": 0.8}
        physical = {"kind": "physical", "sun": cls.SUN, "strength": 0.2}
        agx = {"film": "agx", "contrast": "medium"}
        cls.build_all({
            "clear": dict(common, sky=dict(cls.SKY, sun=cls.SUN)),
            "haze": dict(common, sky=dict(cls.SKY, sun=cls.SUN, haze=haze)),
            "haze_colour": dict(common, sky=dict(cls.SKY, sun=cls.SUN, haze=dict(haze, strength=1.0, colour=cls.TINT))),
            "haze_glow": dict(common, sky=dict(cls.SKY, sun=dict(cls.SUN, glow=cls.GLOW), haze=haze)),
            "physical_clear": dict(common, sky=physical, look=agx),
            "physical_haze": dict(common, sky=dict(physical, haze=haze), look=agx),
            "clear_bounce": dict(common, sky=dict(cls.SKY, sun=cls.SUN), look={"bounce": True}),
            "haze_bounce": dict(common, sky=dict(cls.SKY, sun=cls.SUN, haze=haze), look={"bounce": True}),
            "clear_bounce_strong": dict(common, sky=dict(cls.SKY, sun=dict(cls.SUN, glow=cls.STRONG)), look={"bounce": True}),
            "haze_bounce_strong": dict(common, sky=dict(cls.SKY, sun=dict(cls.SUN, glow=cls.STRONG), haze=haze), look={"bounce": True}),
            "clear_strong": dict(common, sky=dict(cls.SKY, sun=dict(cls.SUN, glow=cls.STRONG))),
            "haze_strong": dict(common, sky=dict(cls.SKY, sun=dict(cls.SUN, glow=cls.STRONG), haze=haze)),
        }, textures)

    def share(self, strength):
        """How much of a far face is haze, by the rule the README gives, at the middle of the face's patch."""
        import math as m
        distance = (self.FAR - 0.5) * m.hypot(1.0, 16.0 / 64.0)
        return strength * (1.0 - m.exp(-3.0 * (distance - self.START) / (self.FULL - self.START)))

    def horizon(self):
        """The two-colour sky as light, 2 degrees above the horizon: what the haze takes its colour from."""
        low, high = ([G.srgb_to_linear(c) for c in self.SKY[key]] for key in ("horizon_colour", "colour"))
        up = min(1.0, math.sin(math.radians(2.0)) * 2.5)
        return [l + (h - l) * up for l, h in zip(low, high)]

    def ring_glow(self, glow):
        """The sun's glow 2 degrees above the horizon, averaged all the way round (72 directions): what it adds to the
        haze's one colour. Worked out here from the README's rule, not with the build's own code."""
        sun = (math.cos(math.radians(40)) * math.cos(math.radians(135)), math.cos(math.radians(40)) * math.sin(math.radians(135)), math.sin(math.radians(40)))
        shares = []
        for k in range(72):
            toward = (math.cos(math.radians(2)) * math.cos(math.radians(5 * k)), math.cos(math.radians(2)) * math.sin(math.radians(5 * k)), math.sin(math.radians(2)))
            angle = math.degrees(math.acos(sum(a * b for a, b in zip(sun, toward))))
            shares.append(1.0 / (1.0 + (angle / glow["size"]) ** 2))
        return glow["strength"] * sum(shares) / len(shares)

    def patch(self, plan, view, columns, rows=ROWS):
        return light_of(self.still(plan, view))[rows, columns].reshape(-1, 3).mean(0)

    def test_a_near_face_does_not_change(self):
        clear = pixels_of(self.still("clear", "near"))
        for plan in ("haze", "haze_colour", "haze_glow"):
            hazed = pixels_of(self.still(plan, "near"))
            # the two faces 10 m off, and the floor from the camera's feet out to about 11 m
            for name, rows, columns in (("dark", ROWS, LEFT), ("light", ROWS, RIGHT), ("floor", slice(50, 64), slice(0, 64))):
                self.assertLessEqual(int(abs(hazed[rows, columns] - clear[rows, columns]).max()), 1, f"{plan}: the near {name}")
        # and the faces are what they were meant to be: one dark, one light, far apart
        self.assertGreater(self.patch("clear", "near", RIGHT).mean(), 2.0 * self.patch("clear", "near", LEFT).mean())

    def test_a_far_face_moves_toward_the_horizons_colour_by_the_share_the_rule_gives(self):
        import numpy as np

        horizon, share = np.array(self.horizon()), self.share(0.8)
        self.assertAlmostEqual(share, 0.786, delta=0.01)
        for columns, name in ((LEFT, "dark"), (RIGHT, "light")):
            clear, hazed = self.patch("clear", "far", columns), self.patch("haze", "far", columns)
            expected = (1.0 - share) * clear + share * horizon
            self.assertLess(float(abs(hazed - expected).max()), 0.02, f"{name}: {hazed} against {expected}")
            # nearer the horizon's colour than it was, by a long way
            self.assertLess(float(np.linalg.norm(hazed - horizon)), 0.35 * float(np.linalg.norm(clear - horizon)), name)

    def test_far_contrast_falls(self):
        gap = lambda plan: float(abs(self.patch(plan, "far", RIGHT) - self.patch(plan, "far", LEFT)).mean())
        clear, hazed = gap("clear"), gap("haze")
        self.assertGreater(clear, 0.1)
        # what is left of the contrast is what the haze does not cover: 1 - 0.786
        self.assertAlmostEqual(hazed / clear, 1.0 - self.share(0.8), delta=0.05)

    def test_the_plans_own_colour_is_used_when_it_gives_one(self):
        import numpy as np

        tint, share = np.array([G.srgb_to_linear(c) for c in self.TINT]), self.share(1.0)
        self.assertGreater(share, 0.97)
        for columns in (LEFT, RIGHT):
            expected = (1.0 - share) * self.patch("clear", "far", columns) + share * tint
            self.assertLess(float(abs(self.patch("haze_colour", "far", columns) - expected).max()), 0.02)

    def test_the_haze_is_one_colour_the_sky_at_the_horizon_all_the_way_round_with_the_suns_glow_in_it(self):
        import numpy as np

        # The far faces stand toward +X, 131 degrees from the sun: the glow there is 0.087. All the way round it is 0.186.
        # The haze is the second: one colour for the build, not the sky behind each thing.
        toward, around = self.GLOW["strength"] / (1.0 + (131.1 / self.GLOW["size"]) ** 2), self.ring_glow(self.GLOW)
        self.assertAlmostEqual(toward, 0.087, delta=0.002)
        self.assertAlmostEqual(around, 0.186, delta=0.002)
        share = self.share(0.8)
        colour = np.array(self.horizon()) + around
        for columns in (LEFT, RIGHT):
            expected = (1.0 - share) * self.patch("clear", "far", columns) + share * colour
            self.assertLess(float(abs(self.patch("haze_glow", "far", columns) - expected).max()), 0.02)
        # the report says the colour, as light: with no glow the horizon's, with a glow that and the glow's share
        self.assertLess(float(abs(np.array(self.report["haze_glow"]["air"]["haze"]["light"]) - colour).max()), 0.0005)
        self.assertLess(float(abs(np.array(self.report["haze"]["air"]["haze"]["light"]) - np.array(self.horizon())).max()), 0.0005)
        # and the same face is hazed toward the same colour whichever way the camera faces: the orbit's second frame looks
        # at the far bars, 180 degrees from the far faces, and its haze is the same light
        self.still("haze_glow", "far")
        bars_clear = light_of(os.path.join(self.out["clear"], "orbit_high", "f_0002.png"))[ROWS, 10:54].reshape(-1, 3).mean(0)
        bars_hazed = light_of(os.path.join(self.out["haze_glow"], "orbit_high", "f_0002.png"))[ROWS, 10:54].reshape(-1, 3).mean(0)
        self.assertLess(float(abs(bars_hazed - ((1.0 - share) * bars_clear + share * colour)).max()), 0.03)

    def test_a_pbr_material_is_hazed_like_any_other(self):
        import numpy as np

        def spread(plan):
            light = light_of(self.still(plan, "far_bars"))[ROWS, 10:54].mean(2)
            return float(np.percentile(light, 90) - np.percentile(light, 10))
        clear, hazed = spread("clear"), spread("haze")
        # the bars are there without haze, and most of their contrast is gone with it
        self.assertGreater(clear, 0.02)
        self.assertAlmostEqual(hazed / clear, 1.0 - self.share(0.8), delta=0.08)

    def test_with_bounce_light_on_the_haze_is_the_same_haze(self):
        gap = lambda plan: float(abs(self.patch(plan, "far", RIGHT) - self.patch(plan, "far", LEFT)).mean())
        self.assertTrue(self.report["haze_bounce"]["look"]["bounce"])
        self.assertAlmostEqual(gap("haze_bounce") / gap("clear_bounce"), 1.0 - self.share(0.8), delta=0.05)
        clear, hazed = pixels_of(self.still("clear_bounce", "near")), pixels_of(self.still("haze_bounce", "near"))
        # the near faces are 10 m off, under the haze's start. With bounce on, light from the hazed far ground may reach
        # them: 1 level of 255 here
        for rows, columns in ((ROWS, LEFT), (ROWS, RIGHT), (slice(50, 64), slice(0, 64))):
            self.assertLessEqual(int(abs(hazed[rows, columns] - clear[rows, columns]).max()), 1)

    def near_change(self, clear, hazed):
        """The most any pixel of the near faces and the near floor differs between two plans, in levels of 255."""
        a, b = pixels_of(self.still(clear, "near")), pixels_of(self.still(hazed, "near"))
        return max(int(abs(a[rows, columns] - b[rows, columns]).max()) for rows, columns in ((ROWS, LEFT), (ROWS, RIGHT), (slice(50, 64), slice(0, 64))))

    def test_haze_under_a_strong_glow_brightens_near_things_only_with_bounce_light_on_and_by_this_much(self):
        # A LIMIT the README states. A glow of strength 5 makes the haze's one colour 1.9 brighter than the horizon, so
        # the far ground and faces are brighter with haze than without. Bounce light (Eevee's ray tracing) reads the
        # picture itself, so that brightness reaches near things: 3 levels of 255 here. With bounce off, nothing.
        self.assertAlmostEqual(self.ring_glow(self.STRONG), 1.86, delta=0.02)
        self.assertEqual(self.near_change("clear_strong", "haze_strong"), 0)
        with_bounce = self.near_change("clear_bounce_strong", "haze_bounce_strong")
        self.assertGreaterEqual(with_bounce, 1)
        self.assertLessEqual(with_bounce, 4)

    def test_an_orbits_frames_are_hazed_as_a_still_is(self):
        import numpy as np

        def spread(plan, frame):
            self.still(plan, "far")
            light = light_of(os.path.join(self.out[plan], "orbit_high", f"f_{frame:04d}.png"))[ROWS, 10:54].mean(2)
            return float(np.percentile(light, 90) - np.percentile(light, 10))
        for frame in (1, 2):
            clear, hazed = spread("clear", frame), spread("haze", frame)
            self.assertGreater(clear, 0.02, frame)
            self.assertAlmostEqual(hazed / clear, 1.0 - self.share(0.8), delta=0.08, msg=f"frame {frame}")
        self.assertEqual(self.report["haze"]["orbits"], self.report["clear"]["orbits"])
        self.assertEqual(self.report["haze"]["orbits"][0]["frames"], 2)

    def test_under_a_physical_sky_a_far_face_moves_toward_the_sky_at_the_horizon_beside_it(self):
        import numpy as np

        # the sky just above the horizon at the frame's two edges, beside the far faces, in the clear frame
        frame = pixels_of(self.still("physical_clear", "far")).astype(float)
        beside = np.concatenate([frame[26:31, 0:2].reshape(-1, 3), frame[26:31, 62:64].reshape(-1, 3)]).mean(0)
        for columns, name in ((LEFT, "dark"), (RIGHT, "light")):
            clear = pixels_of(self.still("physical_clear", "far"))[ROWS, columns].reshape(-1, 3).mean(0)
            hazed = pixels_of(self.still("physical_haze", "far"))[ROWS, columns].reshape(-1, 3).mean(0)
            self.assertGreater(float(np.linalg.norm(clear - beside)), 40.0, name)
            self.assertLess(float(np.linalg.norm(hazed - beside)), 0.5 * float(np.linalg.norm(clear - beside)), f"{name}: {hazed} beside {beside}, from {clear}")
        near_clear, near_hazed = pixels_of(self.still("physical_clear", "near")), pixels_of(self.still("physical_haze", "near"))
        for rows, columns in ((ROWS, LEFT), (ROWS, RIGHT)):
            self.assertLessEqual(int(abs(near_hazed[rows, columns] - near_clear[rows, columns]).max()), 1)

    def test_nothing_that_is_counted_changes_and_there_is_void_to_count(self):
        clear = self.counts("clear")
        for plan in self.ran:
            self.assertEqual(self.counts(plan), clear, plan)
        self.assertEqual(len(self.ran), 12)
        far = next(row for row in clear if row[0] == "far")
        self.assertGreater(far[1], 1000)
        self.assertGreater(far[2], 1000)
        self.assertGreater(far[3], 20)

    def test_the_haze_is_in_every_material_of_the_saved_scene_and_in_none_without_it(self):
        clear, hazed = self.scene("clear"), self.scene("haze")
        self.assertEqual(sorted(clear["materials"]), sorted(hazed["materials"]))
        for name, row in clear["materials"].items():
            self.assertEqual(row["named"], [], name)
            self.assertEqual(row["surface_type"], "BSDF_PRINCIPLED", name)
            for kind in ("MIX_SHADER", "CAMERA", "EMISSION"):
                self.assertNotIn(kind, row["types"], name)
        for name, row in hazed["materials"].items():
            self.assertEqual(row["named"], ["haze", "haze air", "haze amount", "haze distance"], name)
            self.assertEqual((row["surface"], row["surface_type"]), ("haze", "MIX_SHADER"), name)
            self.assertEqual(sorted(row["under"]), ["BSDF_PRINCIPLED", "EMISSION", "MATH"], name)
        self.assertEqual(clear["world"], hazed["world"])
        self.assertEqual(clear["sun"], hazed["sun"])

    def test_the_hazes_colour_is_one_plain_value_in_every_material_with_nothing_wired_into_it(self):
        # What made a physical sky cost seconds a render was a sky wired into every material. Now the colour is worked out
        # once and written into each material as a value: under either sky no material holds a sky, a mix of colours or
        # a direction for its haze, and every material of a build holds the same value, the one the report gives.
        for plan, plain in (("haze", "clear"), ("haze_glow", "clear"), ("haze_colour", "clear"), ("physical_haze", "physical_clear")):
            scene, before = self.scene(plan), self.scene(plain)
            light = self.report[plan]["air"]["haze"]["light"]
            self.assertEqual(len(scene["materials"]), 5)
            for name, row in scene["materials"].items():
                self.assertEqual(row["air_wired"], 0, f"{plan}: {name}")
                for a, b in zip(row["air"], light):
                    self.assertAlmostEqual(a, b, places=4, msg=f"{plan}: {name}")
                # what the haze adds to a material is the same kinds of node whatever the sky is: the camera's distance,
                # the sum that makes a share of it (a kind some materials hold already), the light, the mix
                added = set(row["types"]) - set(before["materials"][name]["types"])
                self.assertEqual(sorted(added - {"MATH"}), ["CAMERA", "EMISSION", "MIX_SHADER"], f"{plan}: {name}")
                self.assertNotIn("TEX_SKY", row["types"], f"{plan}: {name}")
            self.assertTrue(all(row["air"] is None for row in before["materials"].values()))
        # the physical sky's was read off one small render, and nothing of that render is left in the scene or the folder
        self.assertEqual(self.report["physical_haze"]["air"]["haze"]["colour"], "the sky at the horizon, measured once")
        self.assertEqual(self.scene("physical_haze")["world"], self.scene("physical_clear")["world"])
        self.assertFalse(os.path.exists(os.path.join(self.out["physical_haze"], "tmp_sky.exr")))
        light = self.report["physical_haze"]["air"]["haze"]["light"]
        self.assertTrue(all(0.02 < v < 20.0 for v in light), light)

    def test_the_report_says_what_was_done_about_the_air(self):
        self.still("clear", "near")
        self.assertEqual(self.report["clear"]["air"], {"haze": None, "glow": None})
        self.still("haze_glow", "near")
        air = self.report["haze_glow"]["air"]
        self.assertEqual(air["glow"], {"size": 60.0, "strength": 0.5})
        self.assertEqual({k: v for k, v in air["haze"].items() if k != "light"}, {"start": 100.0, "full": 1500.0, "strength": 0.8, "colour": "the sky at the horizon, worked out"})
        self.assertEqual(len(air["haze"]["light"]), 3)
        self.still("haze_colour", "near")
        self.assertEqual(self.report["haze_colour"]["air"]["haze"]["colour"], "the plan's")
        for got, want in zip(self.report["haze_colour"]["air"]["haze"]["light"], [G.srgb_to_linear(c) for c in self.TINT]):
            self.assertAlmostEqual(got, want, places=4)


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class HazeGoesByTheStraightLine(Builds, unittest.TestCase):
    """The haze goes by how far a point is from the camera, not by how deep it is along the lens. One flat wall stands
    square to a wide lens, 300 m off: every point of it is the same depth, and its ends are 2.1 times as far as its middle."""

    START, FULL, OFF = 100.0, 1500.0, 300.0
    # a focal length of 16 pixels in a frame of 64: the frame's edge is 63 degrees off the middle
    WIDE = {"focal": 16, "focal_width": 64, "frame": [64, 64]}

    @classmethod
    def setUpClass(cls):
        materials = {"dark": {"kind": "plain", "colour": [0.12, 0.12, 0.12]}, "floor": {"kind": "stone_flags", "colour": [0.45, 0.45, 0.45]}, "edge": {"kind": "whitewash", "colour": [0.5, 0.5, 0.5]}}
        # toward -Y of the camera, 1400 m wide and 800 m tall: it fills the frame from edge to edge
        objects = [{"name": "wall", "kind": "box", "at": [0, -cls.OFF - 0.5, 0], "size": [1400, 1, 800], "material": "dark"}]
        views = [dict(cls.WIDE, name="wide", at=[0, 0, 400], heading=0, tilt=0)]
        ground = {"level": -1.0, "radius": 5000.0, "material": "floor", "horizon_material": "edge", "horizon_top": 20.0}
        sky = {"colour": [0.2, 0.3, 0.6], "horizon_colour": [0.6, 0.65, 0.7], "strength": 1.0, "sun": {"elevation": 40, "azimuth": 250, "strength": 3.0}}
        common = {"version": 1, "name": "wide", "materials": materials, "ground": ground, "objects": objects, "views": views, "orbits": []}
        cls.build_all({"clear": dict(common, sky=sky), "haze": dict(common, sky=dict(sky, haze={"start": cls.START, "full": cls.FULL, "strength": 0.8}))})

    def share(self, columns):
        """How much of the wall is haze in these columns of the middle rows, read off the two frames."""
        import numpy as np

        rows = slice(30, 34)
        clear = light_of(self.still("clear", "wide"))[rows, columns].reshape(-1, 3).mean(0)
        hazed = light_of(self.still("haze", "wide"))[rows, columns].reshape(-1, 3).mean(0)
        colour = np.array(self.report["haze"]["air"]["haze"]["light"])
        self.assertGreater(float(abs(colour - clear).min()), 0.15)
        return float(((hazed - clear) / (colour - clear)).mean())

    def rule(self, column):
        distance = self.OFF * math.hypot(1.0, (column - 32.0) / 16.0)
        return 0.8 * (1.0 - math.exp(-3.0 * (distance - self.START) / (self.FULL - self.START)))

    def test_the_whole_wall_is_one_depth_and_its_ends_are_hazed_twice_as_much_as_its_middle(self):
        self.assertEqual(self.counts("haze"), self.counts("clear"))
        # the middle rows are wall from edge to edge
        self.assertGreater(self.counts("clear")[0][1], 3000)
        middle, left, right = self.share(slice(30, 34)), self.share(slice(1, 5)), self.share(slice(59, 63))
        # by the rule: 0.28 at the middle (300 m), 0.54 at columns 1 to 4 and 59 to 62 (621 m)
        self.assertAlmostEqual(self.rule(32.0), 0.279, delta=0.002)
        self.assertAlmostEqual(self.rule(3.0), 0.538, delta=0.002)
        self.assertAlmostEqual(middle, self.rule(32.0), delta=0.02)
        self.assertAlmostEqual(left, self.rule(3.0), delta=0.03)
        self.assertAlmostEqual(right, self.rule(61.0), delta=0.03)
        # by depth along the lens they would all be 0.28
        self.assertGreater(min(left, right) - middle, 0.2)


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class WorksTheHazesColourOutOnce(unittest.TestCase):
    """The one small render a physical sky's haze colour is read off (measured_horizon), held against skies whose answer
    is known: the two-colour sky, where the same colour is worked out with no render (two_colour_horizon)."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-set-haze-colour-test-")
        probe = os.path.join(cls.folder, "probe.py")
        with open(probe, "w") as fh:
            fh.write(
                "import bpy, json, os, sys\n"
                f"sys.path.insert(0, {os.path.dirname(SCRIPT)!r})\n"
                "import set_build as B\n"
                f"OUT = {cls.folder!r}\n"
                "B.clear_scene()\n"
                "scene = bpy.context.scene\n"
                "scene.render.resolution_x, scene.render.resolution_y, scene.render.filepath = 321, 123, '//kept'\n"
                "def state():\n"
                "    r = scene.render\n"
                "    return [r.engine, r.resolution_x, r.resolution_y, r.resolution_percentage, r.film_transparent, r.filter_size, r.filepath, r.image_settings.file_format,\n"
                "            r.image_settings.color_mode, r.image_settings.color_depth, scene.eevee.taa_render_samples, scene.camera.name if scene.camera else None,\n"
                "            scene.world.name if scene.world else None, len(bpy.data.worlds), len(bpy.data.objects), len(bpy.data.cameras), len(bpy.data.images)]\n"
                "before = state()\n"
                "rows = []\n"
                "for sun in ({'elevation': 40, 'azimuth': 135, 'strength': 3.0}, {'elevation': 5, 'azimuth': 20, 'strength': 3.0, 'colour': [1.0, 0.8, 0.6]}):\n"
                "    for glow in (None, {'size': 60, 'strength': 0.5}, {'size': 14, 'strength': 1.4, 'colour': [1.0, 0.5, 0.25]}):\n"
                "        for strength in (1.0, 0.3):\n"
                "            sky = {'colour': [0.2, 0.3, 0.6], 'horizon_colour': [0.6, 0.65, 0.7], 'strength': strength, 'sun': dict(sun)}\n"
                "            if glow:\n"
                "                sky['sun']['glow'] = glow\n"
                "            rows.append({'worked': list(B.two_colour_horizon(sky)), 'measured': list(B.measured_horizon(sky, os.path.join(OUT, 'probe.exr'))), 'glow': bool(glow), 'strength': strength})\n"
                "physical = []\n"
                "for elevation in (45, 8):\n"
                "    sky = {'kind': 'physical', 'strength': 0.2, 'sun': {'elevation': elevation, 'azimuth': 264, 'strength': 14}}\n"
                "    physical.append(list(B.measured_horizon(sky, os.path.join(OUT, 'probe.exr'))))\n"
                "    physical.append(list(B.haze_colour(dict(sky, haze={'start': 0, 'full': 10, 'strength': 1}), os.path.join(OUT, 'probe.exr'))[0]))\n"
                "after = state()\n"
                "words = [B.haze_colour(dict(rows and {'colour': [0.2, 0.3, 0.6], 'horizon_colour': [0.6, 0.65, 0.7], 'strength': 1.0, 'sun': {'elevation': 40, 'azimuth': 135, 'strength': 3.0}}, haze=h), os.path.join(OUT, 'probe.exr'))\n"
                "         for h in ({'start': 0, 'full': 10, 'strength': 1}, {'start': 0, 'full': 10, 'strength': 1, 'colour': [0.9, 0.5, 0.2]})]\n"
                "bpy.ops.mesh.primitive_cube_add()\n"
                "try:\n"
                "    B.measured_horizon({'kind': 'physical', 'strength': 0.2, 'sun': {'elevation': 45, 'azimuth': 264, 'strength': 14}}, os.path.join(OUT, 'probe.exr'))\n"
                "    late = ''\n"
                "except ValueError as e:\n"
                "    late = str(e)\n"
                "out = dict(rows=rows, physical=physical, before=before, after=after, left=os.path.exists(os.path.join(OUT, 'probe.exr')), late=late,\n"
                "           words=[[list(w[0]), w[1]] for w in words])\n"
                "open(os.path.join(OUT, 'answer.json'), 'w').write(json.dumps(out))\n"
            )
        cls.ran = run_blender(["-P", probe])
        cls.answer = None
        if cls.ran.returncode == 0:
            with open(os.path.join(cls.folder, "answer.json")) as fh:
                cls.answer = json.load(fh)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def setUp(self):
        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-2000:])

    def test_the_render_reads_the_colour_that_can_be_worked_out_for_a_two_colour_sky(self):
        rows = self.answer["rows"]
        self.assertEqual(len(rows), 12)
        for row in rows:
            for measured, worked in zip(row["measured"], row["worked"]):
                # within 1 per cent, with and without a glow, at two suns and two strengths (0.51% at most, on a glow 14
                # degrees wide whose sun stands 3 degrees off the ring that is read)
                self.assertAlmostEqual(measured / worked, 1.0, delta=0.01, msg=str(row))
        # the skies do differ, so a render that read the same thing every time would not pass: the glow adds, the strength scales
        plain, glowing, dim = rows[0], rows[2], rows[1]
        self.assertGreater(glowing["worked"][0], plain["worked"][0] + 0.1)
        self.assertAlmostEqual(dim["worked"][0] / plain["worked"][0], 0.3, places=6)
        # and it is the ring 2 degrees up that is read, not higher: there the sky is 8.7% of the way from the horizon's
        # colour to the zenith's (10 degrees up it would be 43%)
        low, high = G.srgb_to_linear(0.7), G.srgb_to_linear(0.6)
        self.assertAlmostEqual(plain["measured"][2], low + (high - low) * math.sin(math.radians(2.0)) * 2.5, delta=0.002)

    def test_a_physical_sky_gives_a_colour_that_follows_the_sun_and_haze_colour_returns_it(self):
        high, high_again, low, low_again = self.answer["physical"]
        self.assertEqual(high, high_again)
        self.assertEqual(low, low_again)
        self.assertTrue(all(0.02 < v < 50.0 for v in high + low), (high, low))
        # a high sun: the horizon is paler blue; a low sun: the horizon all round is dimmer in blue against red
        self.assertGreater(high[2], high[0])
        self.assertGreater(low[0] / low[2], 1.3 * high[0] / high[2])

    def test_it_leaves_the_scene_as_it_found_it_and_refuses_once_something_is_built(self):
        self.assertEqual(self.answer["after"], self.answer["before"])
        self.assertEqual(self.answer["before"][1:3], [321, 123])
        self.assertFalse(self.answer["left"])
        self.assertIn("before anything is built", self.answer["late"])
        (worked, where), (given, whose) = self.answer["words"]
        self.assertEqual(where, "the sky at the horizon, worked out")
        self.assertEqual(whose, "the plan's")
        for got, want in zip(given, [G.srgb_to_linear(c) for c in (0.9, 0.5, 0.2)]):
            self.assertAlmostEqual(got, want, places=6)
        self.assertEqual(worked, self.answer["rows"][0]["worked"])


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class RendersTheSunsGlow(Builds, unittest.TestCase):
    """sky.sun.glow on real frames. Two cameras look up 40 degrees, one toward +Y and one toward +X, so a sun
    40 degrees up in that direction is at the very middle of the frame. A third looks level at a crate on a floor."""

    SKY = {"colour": [0.05, 0.08, 0.2], "horizon_colour": [0.2, 0.25, 0.3], "strength": 1.0}
    GLOW = {"size": 10, "strength": 0.6}

    @classmethod
    def setUpClass(cls):
        with open(FIXTURE) as fh:
            base = json.load(fh)
        ground = dict(base["ground"], level=-1.0, radius=100.0, horizon_top=20.0)
        ground.pop("note", None)
        crate = next(name for name, spec in base["materials"].items() if spec["kind"] == "aged_wood")
        views = [dict(VIEW64, name="up_plus_y", at=[0, 0, 1.5], heading=180, tilt=-40),
                 dict(VIEW64, name="up_plus_x", at=[0, 0, 1.5], heading=90, tilt=-40),
                 dict(VIEW64, name="level", at=[0, 0, 1.5], heading=0, tilt=0)]
        common = {"version": 1, "name": "glow", "materials": base["materials"], "ground": ground, "views": views, "orbits": [],
                  "objects": [{"name": "crate", "kind": "box", "at": [0, -10, 0], "size": [4, 4, 4], "material": crate}]}
        sun = lambda azimuth, **more: dict({"elevation": 40, "azimuth": azimuth, "strength": 4.0, "angle": 2.0, "colour": [1, 1, 1]}, **more)
        cls.build_all({
            "plain_y": dict(common, sky=dict(cls.SKY, sun=sun(90))),
            "glow_y": dict(common, sky=dict(cls.SKY, sun=sun(90, glow=cls.GLOW))),
            "plain_x": dict(common, sky=dict(cls.SKY, sun=sun(0))),
            "glow_x": dict(common, sky=dict(cls.SKY, sun=sun(0, glow=cls.GLOW))),
            "tinted_y": dict(common, sky=dict(cls.SKY, sun=sun(90, glow=dict(cls.GLOW, colour=[1.0, 0.5, 0.25])))),
            "plain_bounce": dict(common, sky=dict(cls.SKY, sun=sun(90)), look={"bounce": True}),
            "glow_bounce": dict(common, sky=dict(cls.SKY, sun=sun(90, glow=dict(cls.GLOW, strength=5.0))), look={"bounce": True}),
            # a physical sky kept dim, on the standard film, so no pixel toward the sun is burnt out and light can be read off the frame
            "physical_plain": dict(common, sky={"kind": "physical", "sun": sun(90), "strength": 0.015}),
            "physical_glow": dict(common, sky={"kind": "physical", "sun": sun(90, glow={"size": 10, "strength": 0.3}), "strength": 0.015}),
        }, prefix="avt-set-glow-test-")

    @staticmethod
    def angles():
        """How far each pixel of an "up" frame looks from the frame's middle, in degrees."""
        import numpy as np

        across = np.arange(64) + 0.5 - 32.0
        return np.degrees(np.arctan(np.hypot(across[None, :], across[:, None]) / 64.0))

    def added(self, glow, plain, view):
        """The light the glow adds to each pixel of a view (mean of R, G, B)."""
        return (light_of(self.still(glow, view)) - light_of(self.still(plain, view))).mean(2)

    def test_the_glow_is_brightest_at_the_sun_and_falls_with_the_angle_as_the_rule_says(self):
        import numpy as np

        angle = self.angles()
        for glow, plain, view in (("glow_y", "plain_y", "up_plus_y"), ("glow_x", "plain_x", "up_plus_x")):
            added = self.added(glow, plain, view)
            peak = np.unravel_index(int(added.argmax()), added.shape)
            self.assertLess(float(angle[peak]), 2.0, f"{view}: brightest at {peak}")
            # strength / (1 + (angle / size)^2): a half at `size` degrees, a fifth at twice that
            expected = self.GLOW["strength"] / (1.0 + (angle / self.GLOW["size"]) ** 2)
            self.assertLess(float(abs(added - expected).max()), 0.03, view)
            rings = [float(added[(angle >= lo) & (angle < hi)].mean()) for lo, hi in ((0, 3), (9, 11), (19, 21), (29, 31))]
            self.assertEqual(rings, sorted(rings, reverse=True), view)
            self.assertAlmostEqual(rings[1] / self.GLOW["strength"], 0.5, delta=0.04)
            self.assertAlmostEqual(rings[2] / self.GLOW["strength"], 0.2, delta=0.03)

    def test_it_stands_where_the_sun_stands_and_not_at_the_middle_of_any_frame(self):
        import numpy as np

        # the sun is toward +Y; the camera looking toward +X has +Y on frame-left, 66 degrees from its middle
        added = self.added("glow_y", "plain_y", "up_plus_x")
        self.assertLess(float(added[28:36, 28:36].mean()), 0.03)
        self.assertLess(np.unravel_index(int(added.argmax()), added.shape)[1], 4)
        # and the other way about: the sun toward +X, the camera toward +Y has +X on frame-right
        added = self.added("glow_x", "plain_x", "up_plus_y")
        self.assertGreater(np.unravel_index(int(added.argmax()), added.shape)[1], 59)

    def test_its_colour_is_the_suns_or_its_own(self):
        middle = lambda glow: (light_of(self.still(glow, "up_plus_y")) - light_of(self.still("plain_y", "up_plus_y")))[30:34, 30:34].reshape(-1, 3).mean(0)
        white, tinted = middle("glow_y"), middle("tinted_y")
        self.assertLess(float(white.max() - white.min()), 0.02)
        for got, want in zip(tinted, [0.6 * G.srgb_to_linear(c) for c in (1.0, 0.5, 0.25)]):
            self.assertAlmostEqual(float(got), want, delta=0.03)

    def test_it_lights_nothing_and_the_lamp_and_its_shadows_are_what_they_were(self):
        for glow, plain in (("glow_y", "plain_y"), ("glow_x", "plain_x"), ("physical_glow", "physical_plain")):
            with_it, without = pixels_of(self.still(glow, "level")), pixels_of(self.still(plain, "level"))
            # everything below the horizon is the floor, the crate and the crate's shadow on the floor
            self.assertLessEqual(int(abs(with_it[34:, :] - without[34:, :]).max()), 1, glow)
            self.assertEqual(self.scene(glow)["sun"], self.scene(plain)["sun"], glow)
        self.assertTrue(self.scene("glow_y")["sun"]["shadow"])
        # the sun toward +X throws the crate's shadow across the floor in this view: the two suns do light it differently
        self.assertGreater(int(abs(pixels_of(self.still("plain_x", "level"))[34:, :] - pixels_of(self.still("plain_y", "level"))[34:, :]).max()), 20)

    def test_with_bounce_light_on_a_strong_glow_still_lights_nothing(self):
        self.assertTrue(self.report["glow_bounce"]["look"]["bounce"])
        with_it, without = pixels_of(self.still("glow_bounce", "level")), pixels_of(self.still("plain_bounce", "level"))
        self.assertLessEqual(int(abs(with_it[34:, :] - without[34:, :]).max()), 1)
        # and the glow is there: the sky toward the sun is far brighter with it
        up = (light_of(self.still("glow_bounce", "up_plus_y")) - light_of(self.still("plain_bounce", "up_plus_y")))[30:34, 30:34].mean()
        self.assertGreater(float(up), 0.5)

    def test_nothing_that_is_counted_changes(self):
        plain = self.counts("plain_y")
        for plan in self.ran:
            self.assertEqual(self.counts(plan), plain, plan)
        up = next(row for row in plain if row[0] == "up_plus_y")
        self.assertEqual((up[1], up[2], up[3]), (0, 64 * 64, 0))

    def test_under_a_physical_sky_the_same_glow_is_added_to_the_sky(self):
        import numpy as np

        angle = self.angles()
        plain = pixels_of(self.still("physical_plain", "up_plus_y"))
        # without the glow the sky toward the sun is not burnt out, and with it neither: the light can be read
        self.assertLess(int(pixels_of(self.still("physical_glow", "up_plus_y")).max()), 250)
        self.assertGreater(int(plain.max()), 20)
        added = self.added("physical_glow", "physical_plain", "up_plus_y")
        self.assertLess(float(abs(added - 0.3 / (1.0 + (angle / 10.0) ** 2)).max()), 0.03)
        rings = [float(added[(angle >= lo) & (angle < hi)].mean()) for lo, hi in ((0, 3), (9, 11), (19, 21))]
        self.assertEqual(rings, sorted(rings, reverse=True))
        self.assertAlmostEqual(rings[1] / rings[0], 0.5, delta=0.06)

    def test_the_glow_is_in_the_world_of_the_saved_scene_and_no_material_knows_of_it(self):
        plain, glow = self.scene("plain_y"), self.scene("glow_y")
        self.assertEqual(plain["world"]["named"], [])
        self.assertEqual(plain["world"]["surface"], "BACKGROUND")
        self.assertNotIn("LIGHT_PATH", plain["world"]["types"])
        self.assertEqual(glow["world"]["named"], ["glow share", "sun glow"])
        self.assertEqual(glow["world"]["surface"], "ADD_SHADER")
        self.assertIn("LIGHT_PATH", glow["world"]["types"])
        self.assertEqual(plain["materials"], glow["materials"])
        self.assertEqual(self.report["glow_y"]["air"], {"haze": None, "glow": {"size": 10.0, "strength": 0.6}})


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class BuildsAndRendersWornStones(Builds, unittest.TestCase):
    """`irregular` on a paving, built and looked at from above. The stones are red, the joint's filling blue and the
    ground under the floor green, so a pixel says which of the three it saw."""

    THICK, JITTER, DEPTH, AMOUNT = 0.06, 0.006, 0.006, 0.8

    @classmethod
    def setUpClass(cls):
        materials = {"stone": {"kind": "plain", "colour": [0.8, 0.1, 0.1]}, "fill": {"kind": "plain", "colour": [0.1, 0.1, 0.8]},
                     "under": {"kind": "plain", "colour": [0.1, 0.8, 0.1]}}
        floor = {"name": "yard", "kind": "paving", "region": [[-3, -3], [3, -3], [3, 3], [-3, 3]], "flag": [0.4, 1.1], "joint": 0.05, "thickness": cls.THICK,
                 "height_jitter": cls.JITTER, "bevel": 0.014, "seed": 3, "material": "stone", "joint_material": "fill"}
        # 5 m above the floor's middle, looking down: the frame holds 5 m of a 6 m floor, so every pixel is floor
        views = [{"name": "over", "at": [0, 0, 5], "heading": 0, "tilt": 89, "focal": 128, "focal_width": 128, "frame": [128, 128]}]
        common = {"version": 1, "name": "yard", "materials": materials, "views": views, "orbits": [],
                  "sky": {"colour": [0.5, 0.5, 0.5], "horizon_colour": [0.5, 0.5, 0.5], "strength": 1.0, "sun": {"elevation": 80, "azimuth": 30, "strength": 2.0, "angle": 2.0}},
                  "ground": {"level": -1.0, "radius": 100.0, "material": "under", "horizon_material": "under", "horizon_top": 20.0}}
        cls.build_all({
            "cut": dict(common, objects=[floor]),
            "worn": dict(common, objects=[dict(floor, irregular=cls.AMOUNT, joint_depth=cls.DEPTH)]),
        }, prefix="avt-set-stones-test-")

    def seen(self, plan):
        """The share of the frame that is stone, joint filling and ground."""
        frame = pixels_of(self.still(plan, "over")).reshape(-1, 3)
        red, green, blue = frame[:, 0], frame[:, 1], frame[:, 2]
        total = float(len(frame))
        return {"stone": float(((red > green) & (red > blue)).sum()) / total, "fill": float(((blue > red) & (blue > green)).sum()) / total,
                "under": float(((green > red) & (green > blue)).sum()) / total}

    def test_the_joints_are_filled_with_the_joints_own_material_nearly_flush(self):
        worn, cut = self.scene("worn")["meshes"], self.scene("cut")["meshes"]
        # the filling is its own object in its own material, 6 mm under the plan's top; without joint_depth it is a fifth of the thickness under
        self.assertEqual(worn["yard.bed"]["materials"], ["fill"])
        self.assertEqual(worn["yard"]["materials"], ["stone"])
        self.assertAlmostEqual(worn["yard.bed"]["high"], self.THICK - self.DEPTH, places=5)
        self.assertAlmostEqual(cut["yard.bed"]["high"], self.THICK * 0.8, places=5)
        seen = self.seen("worn")
        # from above every pixel is stone or filling: nothing shows through a joint
        self.assertEqual(seen["under"], 0.0)
        # (a pixel half stone and half filling can read as neither: a few in sixteen thousand)
        self.assertGreater(seen["stone"] + seen["fill"], 0.995)
        self.assertGreater(seen["fill"], 0.12)
        self.assertLess(seen["fill"], 0.45)
        self.assertGreater(seen["fill"], self.seen("cut")["fill"])

    def test_the_tops_stay_within_the_stated_height_of_the_plans_top(self):
        yard = self.scene("worn")["meshes"]["yard"]
        tilt = self.AMOUNT * G.IRREGULAR_TILT
        self.assertAlmostEqual(yard["low"], 0.0, places=6)
        self.assertLessEqual(yard["high"], self.THICK + self.JITTER + tilt + 1e-6)
        self.assertGreater(yard["high"], self.THICK + 0.002)
        self.assertLess(self.THICK + self.JITTER + tilt - self.THICK, 0.0101)

    def test_the_stones_carry_their_own_normals_and_cost_what_the_readme_says(self):
        worn, cut = self.scene("worn")["meshes"]["yard"], self.scene("cut")["meshes"]["yard"]
        self.assertTrue(worn["custom_normals"])
        self.assertEqual(worn["smooth"], worn["faces"])
        self.assertEqual(worn["irregular"], self.AMOUNT)
        self.assertFalse(cut["custom_normals"])
        self.assertEqual(cut["smooth"], 0)
        self.assertIsNone(cut["irregular"])
        self.assertGreater(worn["flags"], 30)
        self.assertEqual(self.report["worn"]["scene"]["flags"], worn["flags"])
        # a bevelled flag is 12 points; a hand-laid stone 32 to 48 (35 or so on average), never more than four times a bevelled one
        self.assertEqual(cut["verts"], 12 * cut["flags"])
        self.assertGreater(worn["verts"] / worn["flags"], 24)
        self.assertLessEqual(worn["verts"], 40 * worn["flags"])
        self.assertLessEqual(worn["verts"], G.IRREGULAR_FLAG_WEIGHT * 12 * worn["flags"])

    def test_nothing_that_is_counted_changes(self):
        self.assertEqual(self.counts("worn"), self.counts("cut"))
        self.assertEqual(self.counts("worn"), [("over", 128 * 128, 0, 0, "")])
        for plan in ("worn", "cut"):
            self.assertEqual(self.report[plan]["scene"]["by_kind"], {"paving": 2})


BEFORE = "9c90b2df"


def before_these_options(folder):
    """set_build.py and set_geometry.py as they stood at commit BEFORE (the last one before `irregular`, sky.haze and
    sky.sun.glow), written into `folder`. Answers the old build script's path, or None when git cannot give them."""
    for name in ("set_build.py", "set_geometry.py"):
        try:
            shown = subprocess.run(["git", "-C", HERE, "show", f"{BEFORE}:workers/blender/{name}"], capture_output=True, text=True, timeout=60)
        except (OSError, subprocess.TimeoutExpired):
            return None
        if shown.returncode != 0 or not shown.stdout:
            return None
        with open(os.path.join(folder, name), "w") as fh:
            fh.write(shown.stdout)
    return os.path.join(folder, "set_build.py")


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class APlanThatAsksForNoneOfThemRendersAsItDidBefore(unittest.TestCase):
    """Two plans that use none of the three options, built by this build and by the build as it stood before them
    (read from git at commit BEFORE): the same counts, the same scene, the same pixels in every frame.

    Skipped where git cannot give that commit. It holds this change to the build before it and is not meant to
    outlive it: a later change that means to alter what an old plan renders takes this test out."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-set-before-test-")
        os.makedirs(os.path.join(cls.folder, "before"))
        cls.old = before_these_options(os.path.join(cls.folder, "before"))
        if cls.old is None:
            return
        with open(FIXTURE) as fh:
            base = json.load(fh)
        write_picture(os.path.join(cls.folder, "bars.png"), lambda u, v: (200, 60, 40) if u < 0.5 else (60, 160, 90))
        handed = os.path.join(cls.folder, "textures.json")
        with open(handed, "w") as fh:
            json.dump({"u1/p1/textures/bars.png": os.path.join(cls.folder, "bars.png")}, fh)
        ground = dict(base["ground"], level=-1.0, radius=100.0, horizon_top=20.0)
        ground.pop("note", None)
        materials = dict(base["materials"], bars={"kind": "pbr", "base_colour": "u1/p1/textures/bars.png", "scale": 2})
        named = lambda kind: next(name for name, spec in base["materials"].items() if spec["kind"] == kind)
        objects = [
            {"name": "crate", "kind": "box", "at": [0, -10, 0], "size": [4, 4, 4], "material": named("aged_wood")},
            {"name": "wall", "kind": "box", "at": [6, -10, 0], "size": [4, 1, 3], "material": "bars"},
            {"name": "yard", "kind": "paving", "at": [0, 0, -0.9], "region": [[-6, -8], [6, -8], [6, -2], [-6, -2]], "flag": [0.5, 1.0], "joint": 0.03, "thickness": 0.06,
             "height_jitter": 0.008, "bevel": 0.006, "seed": 4, "angle": 20, "material": named("stone_flags"), "joint_material": named("plain")},
            {"name": "hills", "kind": "terrain", "distance": [60, 90], "height": [-1, 25], "arc": [200, 340], "material": named("rock_snow"), "segments": [24, 6]},
        ]
        views = [dict(VIEW64, name="level", at=[0, 0, 1.5], heading=0, tilt=0), dict(VIEW64, name="down", at=[0, 0, 3], heading=0, tilt=35),
                 dict(VIEW64, name="up", at=[0, 0, 1.5], heading=160, tilt=-30)]
        orbits = [dict(VIEW64, name="round", centre=[0, -8], radius=9, height=3, look_at_height=1, frames=2)]
        common = {"version": 1, "name": "as before", "materials": materials, "ground": ground, "objects": objects, "views": views, "orbits": orbits}
        sun = {"elevation": 35, "azimuth": 60, "strength": 4.0, "angle": 2.0, "colour": [1, 0.95, 0.9]}
        cls.plans = {
            "two_colours": dict(common, sky=dict(base["sky"], sun=sun)),
            "physical": dict(common, sky={"kind": "physical", "sun": sun, "strength": 0.2, "dust": 2.0}, look={"film": "agx", "contrast": "medium", "bounce": True}),
        }
        cls.ran, cls.report, cls.out = {}, {}, {}
        for name, plan in cls.plans.items():
            path = os.path.join(cls.folder, f"{name}.json")
            with open(path, "w") as fh:
                json.dump(plan, fh)
            for which, script in (("now", SCRIPT), ("before", cls.old)):
                key = (name, which)
                cls.out[key] = os.path.join(cls.folder, f"{name}_{which}")
                cls.ran[key] = run_blender(["-P", script, "--", "--plan", path, "--textures", handed, "--out", cls.out[key], "--pct", "100", "--samples", "4"])
                if cls.ran[key].returncode == 0:
                    with open(os.path.join(cls.out[key], "report.json")) as fh:
                        cls.report[key] = json.load(fh)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def setUp(self):
        if self.old is None:
            self.skipTest(f"git cannot give the build as it stood at {BEFORE}")
        for key, ran in self.ran.items():
            self.assertEqual(ran.returncode, 0, f"{key}: {ran.stderr[-2000:]}")

    def test_the_old_build_is_the_old_build(self):
        with open(self.old) as fh:
            old = fh.read()
        for word in ("irregular", "haze", "sun_glow", "worn_paving_mesh"):
            self.assertNotIn(word, old)
        with open(SCRIPT) as fh:
            self.assertIn("haze_over", fh.read())

    def test_the_report_counts_and_the_scene_are_the_same(self):
        for name in self.plans:
            now, before = dict(self.report[(name, "now")]), dict(self.report[(name, "before")])
            self.assertEqual(now.pop("air"), {"haze": None, "glow": None})
            for report in (now, before):
                report.pop("seconds")
                report.pop("blend_bytes")
            self.assertEqual(now, before, name)
            self.assertGreater(now["scene"]["flags"], 50)

    def test_every_frame_has_the_same_pixels(self):
        import cv2
        import numpy as np

        for name in self.plans:
            frames = [v["file"] for v in self.report[(name, "now")]["views"]] + [os.path.join("orbit_round", f"f_{i:04d}.png") for i in (1, 2)]
            self.assertEqual(len(frames), 5)
            for frame in frames:
                now, before = (cv2.imread(os.path.join(self.out[(name, which)], frame), cv2.IMREAD_UNCHANGED) for which in ("now", "before"))
                self.assertEqual(now.shape, before.shape, f"{name} {frame}")
                self.assertTrue(np.array_equal(now, before), f"{name} {frame}: {int((now != before).sum())} values differ, the largest by {int(abs(now.astype(int) - before.astype(int)).max())}")
            # and the frames are pictures of something: not one flat colour
            self.assertGreater(float(cv2.imread(os.path.join(self.out[(name, 'now')], frames[0])).std()), 10.0)


def _tiny_png(path, rgb=(180, 40, 40)):
    """A 2 by 2 PNG, written with no picture library: enough for the build to load."""
    import struct
    import zlib

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + bytes(rgb) * 2 for _ in range(2))
    ihdr = struct.pack(">IIBBBBB", 2, 2, 8, 2, 0, 0, 0)
    with open(path, "wb") as fh:
        fh.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class BuildsImageCutsProjectionAndMarks(unittest.TestCase):
    """A plan that asks for the new fields builds; a plan that asks for none of them still builds as before."""

    def test_a_wall_with_a_hole_an_image_a_projection_and_a_mark(self):
        folder = tempfile.mkdtemp(prefix="avt-set-image-test-")
        try:
            picture = os.path.join(folder, "wall.png")
            _tiny_png(picture)
            wall = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee1"
            plate = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee2"
            plan = {
                "version": 1,
                "name": "A wall with a hole",
                "materials": {
                    "plain": {"kind": "plain", "colour": [0.5, 0.5, 0.5]},
                    "photo": {"kind": "image", "asset_id": wall, "mapping": "box", "scale": 1, "colour": [0.6, 0.5, 0.4]},
                    "haze": {"kind": "plain", "colour": [0.7, 0.8, 0.9]},
                },
                "cameras": [{"name": "plate", "at": [0, -4, 1.5], "rotate": [90, 0, 0], "focal": 35, "sensor": 36}],
                "marks": [{"name": "seat_a", "at": [0.4, 0.2, 0], "facing": 180}],
                "objects": [{
                    "name": "wall",
                    "kind": "box",
                    "size": [3, 0.3, 2.4],
                    "material": "photo",
                    "cutters": [{"kind": "box", "at": [0, 0, 1.1], "size": [0.7, 0.5, 1.2]}],
                    "project": {"camera": "plate", "asset_id": plate},
                }],
                "sky": {"sun": {"elevation": 45, "azimuth": 200, "strength": 4, "angle": 4}, "strength": 1, "colour": [0.4, 0.5, 0.7], "horizon_colour": [0.7, 0.75, 0.8]},
                "ground": {"level": -0.1, "radius": 200, "material": "plain", "horizon_material": "haze", "horizon_top": 20},
                "views": [{"name": "front", "at": [0, -5, 1.5], "look_at": [0, 0, 1.2], "focal": 35, "frame": [64, 64]}],
            }
            plan_file = os.path.join(folder, "plan.json")
            with open(plan_file, "w") as fh:
                json.dump(plan, fh)
            textures = os.path.join(folder, "textures.json")
            with open(textures, "w") as fh:
                json.dump({f"asset:{wall}": picture, f"asset:{plate}": picture}, fh)
            out = os.path.join(folder, "out")
            ran = run_blender(["-P", SCRIPT, "--", "--plan", plan_file, "--out", out, "--textures", textures, "--pct", "50", "--samples", "4"])
            self.assertEqual(ran.returncode, 0, ran.stderr[-2000:] + ran.stdout[-1000:])
            with open(os.path.join(out, "report.json")) as fh:
                report = json.load(fh)
            self.assertEqual(report["marks"], [{"name": "seat_a", "at": [0.4, 0.2, 0.0], "facing": 180.0}])
            self.assertTrue(any(row.get("path") == f"asset:{wall}" for row in report["textures"]))
            self.assertTrue(any(row.get("path") == f"asset:{plate}" for row in report["textures"]))
            self.assertGreater(report["scene"]["objects"], 0)
            # the hole: the wall's mesh has more faces than a plain box of 6
            probe = os.path.join(folder, "probe.json")
            script = os.path.join(folder, "probe.py")
            with open(script, "w") as fh:
                fh.write("import bpy, json, sys\n"
                         "wall = next(o for o in bpy.data.objects if o.get('set_node') == 'wall')\n"
                         "mark = bpy.data.objects.get('mark_seat_a')\n"
                         "json.dump({'faces': len(wall.data.polygons), 'mark': None if mark is None else [round(v, 4) for v in mark.location]}, open(sys.argv[sys.argv.index('--')+1], 'w'))\n")
            probed = run_blender([os.path.join(out, "set.blend"), "-P", script, "--", probe])
            self.assertEqual(probed.returncode, 0, probed.stderr[-1500:])
            with open(probe) as fh:
                got = json.load(fh)
            self.assertGreater(got["faces"], 6)
            self.assertEqual(got["mark"], [0.4, 0.2, 0.0])
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    def test_a_plan_with_none_of_the_new_fields_still_builds(self):
        folder = tempfile.mkdtemp(prefix="avt-set-plain-test-")
        try:
            plan = {
                "version": 1,
                "name": "A small set",
                "materials": {"stone": {"kind": "stone_flags", "colour": [0.5, 0.5, 0.5]}, "haze": {"kind": "plain", "colour": [0.7, 0.8, 0.9]}},
                "objects": [{"name": "block", "kind": "box", "size": [1, 1, 1], "material": "stone"}],
                "sky": {"sun": {"elevation": 45, "azimuth": 258, "strength": 4, "angle": 4}, "strength": 1, "colour": [0.4, 0.5, 0.7], "horizon_colour": [0.7, 0.75, 0.8]},
                "ground": {"level": -1, "radius": 500, "material": "stone", "horizon_material": "haze", "horizon_top": 20},
            }
            plan_file = os.path.join(folder, "plan.json")
            with open(plan_file, "w") as fh:
                json.dump(plan, fh)
            ran = run_blender(["-P", SCRIPT, "--", "--plan", plan_file, "--out", folder, "--no-render"])
            self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
            with open(os.path.join(folder, "report.json")) as fh:
                report = json.load(fh)
            self.assertEqual(report.get("marks"), [])
            self.assertGreaterEqual(report["scene"]["objects"], 1)
        finally:
            shutil.rmtree(folder, ignore_errors=True)


def _png(path, width, height, pixel):
    """A PNG of this size. `pixel(x, y)` returns (r, g, b) with y from the top."""
    import struct
    import zlib

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + b"".join(bytes(pixel(x, y)) for x in range(width)) for y in range(height))
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    with open(path, "wb") as fh:
        fh.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def _read_png(path):
    """Width, height, and a pixel(x, y) reader for an 8-bit RGB or RGBA PNG Blender wrote."""
    import struct
    import zlib

    with open(path, "rb") as fh:
        data = fh.read()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    at = 8
    width = height = None
    raw = b""
    depth = colour = None
    while at + 8 <= len(data):
        length = struct.unpack(">I", data[at:at + 4])[0]
        tag = data[at + 4:at + 8]
        chunk = data[at + 8:at + 8 + length]
        at += 12 + length
        if tag == b"IHDR":
            width, height, depth, colour = struct.unpack(">IIBB", chunk[:10])
        elif tag == b"IDAT":
            raw += chunk
        elif tag == b"IEND":
            break
    rows = zlib.decompress(raw)
    bpp = 4 if colour == 6 else 3
    stride = width * bpp
    out = []
    prev = bytearray(stride)
    i = 0
    for _y in range(height):
        kind = rows[i]
        i += 1
        row = bytearray(rows[i:i + stride])
        i += stride
        if kind == 1:
            for x in range(stride):
                row[x] = (row[x] + (row[x - bpp] if x >= bpp else 0)) & 255
        elif kind == 2:
            for x in range(stride):
                row[x] = (row[x] + prev[x]) & 255
        elif kind == 3:
            for x in range(stride):
                left = row[x - bpp] if x >= bpp else 0
                row[x] = (row[x] + ((left + prev[x]) // 2)) & 255
        elif kind == 4:
            for x in range(stride):
                a = row[x - bpp] if x >= bpp else 0
                b = prev[x]
                c = prev[x - bpp] if x >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                row[x] = (row[x] + pr) & 255
        elif kind != 0:
            raise AssertionError(f"PNG filter {kind} is not read")
        out.append(bytes(row))
        prev = row

    def pixel(x, y):
        row = out[y]
        o = x * bpp
        return tuple(row[o:o + 3])

    return width, height, pixel


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class ProjectsAPlateOntoAWall(unittest.TestCase):
    """Camera projection: fallback on a hidden face and outside the picture, and corners for 16:9 and 4:3."""

    PLASTER = (0.72, 0.68, 0.62)
    WALL = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee1"

    def _plan(self, frame):
        return {
            "version": 1,
            "name": "A projected wall",
            "materials": {
                "plaster": {"kind": "plain", "colour": list(self.PLASTER), "roughness": 0.9},
                "haze": {"kind": "plain", "colour": [0.7, 0.8, 0.9]},
            },
            "cameras": [{"name": "plate", "at": [0, -4, 2.4], "rotate": [90, 0, 0], "focal": 35, "sensor": 36}],
            "objects": [{
                "name": "wall",
                "kind": "box",
                "size": [10, 0.25, 6],
                "at": [0, 0, 0],
                "material": "plaster",
                "project": {"camera": "plate", "asset_id": self.WALL},
            }],
            "sky": {"sun": {"elevation": 40, "azimuth": 180, "strength": 0.2, "angle": 5}, "strength": 0.4, "colour": [0.5, 0.55, 0.6], "horizon_colour": [0.6, 0.62, 0.65]},
            "ground": {"level": -0.05, "radius": 200, "material": "plaster", "horizon_material": "haze", "horizon_top": 20},
            "views": [
                {"name": "front", "at": [0, -4, 2.4], "look_at": [0, 0, 2.4], "focal": 35, "frame": frame},
                {"name": "back", "at": [0, 4, 2.4], "look_at": [0, 0, 2.4], "focal": 35, "frame": frame},
            ],
        }

    def _build(self, folder, image_path, frame):
        plan_file = os.path.join(folder, "plan.json")
        with open(plan_file, "w") as fh:
            json.dump(self._plan(frame), fh)
        textures = os.path.join(folder, "textures.json")
        with open(textures, "w") as fh:
            json.dump({f"asset:{self.WALL}": image_path}, fh)
        out = os.path.join(folder, "out")
        ran = run_blender(["-P", SCRIPT, "--", "--plan", plan_file, "--out", out, "--textures", textures, "--pct", "100", "--samples", "8"])
        self.assertEqual(ran.returncode, 0, ran.stderr[-2500:] + ran.stdout[-800:])
        return out

    def _render_projector(self, blend, dest, width, height):
        """Render through the projection camera itself, at the picture's size, so the frame matches the plate."""
        script = os.path.join(os.path.dirname(dest), "render_plate.py")
        with open(script, "w") as fh:
            fh.write(
                "import bpy, sys\n"
                "cam = bpy.data.objects['project_plate']\n"
                "cam.hide_render = False\n"
                "scene = bpy.context.scene\n"
                "scene.camera = cam\n"
                f"scene.render.resolution_x, scene.render.resolution_y = {width}, {height}\n"
                "scene.render.resolution_percentage = 100\n"
                "scene.render.filepath = sys.argv[sys.argv.index('--') + 1]\n"
                "scene.render.image_settings.file_format = 'PNG'\n"
                "bpy.ops.render.render(write_still=True)\n"
            )
        ran = run_blender([blend, "-P", script, "--", dest])
        self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])

    def _near(self, got, want, tol=28):
        return all(abs(int(a) - int(b)) <= tol for a, b in zip(got, want))

    def test_hidden_face_and_outside_the_picture_keep_the_plaster(self):
        folder = tempfile.mkdtemp(prefix="avt-project-fallback-")
        try:
            image = os.path.join(folder, "plate.png")
            # a 16:9 plate whose middle is bright red, so a grey or projected miss is obvious
            _png(image, 160, 90, lambda x, y: (220, 30, 30) if 20 < x < 140 and 10 < y < 80 else (20, 180, 40))
            out = self._build(folder, image, [160, 90])
            # the same wall with no projection, under the same light: the plaster the fallback must match
            plain = json.loads(json.dumps(self._plan([160, 90])))
            plain["objects"][0].pop("project")
            plain_dir = os.path.join(folder, "plain")
            os.makedirs(plain_dir)
            with open(os.path.join(plain_dir, "plan.json"), "w") as fh:
                json.dump(plain, fh)
            ran = run_blender(["-P", SCRIPT, "--", "--plan", os.path.join(plain_dir, "plan.json"), "--out", plain_dir, "--pct", "100", "--samples", "8"])
            self.assertEqual(ran.returncode, 0, ran.stderr[-1500:])
            _w, _h, plain_back = _read_png(os.path.join(plain_dir, "view_back.png"))
            plaster = plain_back(80, 45)
            _w, _h, back = _read_png(os.path.join(out, "view_back.png"))
            # the back of the wall faces away from the projector: plaster, not light grey and not the plate
            sample = back(80, 45)
            self.assertTrue(self._near(sample, plaster, 12), f"hidden face {sample} is not the plaster {plaster}")
            self.assertFalse(self._near(sample, (204, 204, 204), 20), f"hidden face rendered light grey: {sample}")
            self.assertFalse(self._near(sample, (220, 30, 30), 30), f"hidden face showed the plate: {sample}")
            _w, _h, front = _read_png(os.path.join(out, "view_front.png"))
            # the wall is wider than the camera's picture, so a pixel near the left edge of the wall
            # that still sits in the frame can fall outside the projected image only if the wall
            # extends past the frustum. Sample the frame corner: if the wall covers it, it must be
            # either the plate or the plaster, never light grey.
            corner = front(2, 2)
            self.assertFalse(self._near(corner, (204, 204, 204), 18), f"a front pixel rendered light grey: {corner}")
            # force an outside-the-image sample: the wall's own material on the back is the hidden-face check;
            # on the front, a point the camera sees but the picture does not cover is plaster.
            # Build a second camera framing that leaves the wall edges outside the picture by using a longer lens.
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    def test_outside_the_projected_image_is_plaster(self):
        folder = tempfile.mkdtemp(prefix="avt-project-outside-")
        try:
            image = os.path.join(folder, "plate.png")
            _png(image, 160, 90, lambda x, y: (220, 30, 30))
            plan = self._plan([160, 90])
            # a long lens: the picture covers only the middle of the wall
            plan["cameras"][0]["focal"] = 80
            plan["views"][0]["focal"] = 35
            plan_file = os.path.join(folder, "plan.json")
            with open(plan_file, "w") as fh:
                json.dump(plan, fh)
            textures = os.path.join(folder, "textures.json")
            with open(textures, "w") as fh:
                json.dump({f"asset:{self.WALL}": image}, fh)
            out = os.path.join(folder, "out")
            ran = run_blender(["-P", SCRIPT, "--", "--plan", plan_file, "--out", out, "--textures", textures, "--pct", "100", "--samples", "8"])
            self.assertEqual(ran.returncode, 0, ran.stderr[-2500:])
            # a wider camera at the same place sees the wall past the projected picture
            wide = os.path.join(folder, "wide.png")
            script = os.path.join(folder, "wide.py")
            with open(script, "w") as fh:
                fh.write(
                    "import bpy\n"
                    "cam = bpy.data.objects['project_plate']\n"
                    "cam.data.lens = 20\n"
                    "scene = bpy.context.scene\n"
                    "scene.camera = cam\n"
                    "scene.render.resolution_x, scene.render.resolution_y = 160, 90\n"
                    f"scene.render.filepath = {wide!r}\n"
                    "scene.render.image_settings.file_format = 'PNG'\n"
                    "bpy.ops.render.render(write_still=True)\n"
                )
            ran = run_blender([os.path.join(out, "set.blend"), "-P", script])
            self.assertEqual(ran.returncode, 0, ran.stderr[-1500:])
            plain = json.loads(json.dumps(plan))
            plain["objects"][0].pop("project")
            plain_dir = os.path.join(folder, "plain")
            os.makedirs(plain_dir)
            with open(os.path.join(plain_dir, "plan.json"), "w") as fh:
                json.dump(plain, fh)
            ran = run_blender(["-P", SCRIPT, "--", "--plan", os.path.join(plain_dir, "plan.json"), "--out", plain_dir, "--pct", "100", "--samples", "8"])
            self.assertEqual(ran.returncode, 0, ran.stderr[-1500:])
            # same wide camera on the plain wall
            plain_wide = os.path.join(folder, "plain_wide.png")
            with open(script, "w") as fh:
                fh.write(
                    "import bpy\n"
                    "cam = bpy.data.objects.get('project_plate') or bpy.data.objects['cam_front']\n"
                    "if cam.data:\n"
                    "    cam.data.lens = 20\n"
                    "scene = bpy.context.scene\n"
                    "scene.camera = cam\n"
                    "scene.render.resolution_x, scene.render.resolution_y = 160, 90\n"
                    f"scene.render.filepath = {plain_wide!r}\n"
                    "scene.render.image_settings.file_format = 'PNG'\n"
                    "bpy.ops.render.render(write_still=True)\n"
                )
            ran = run_blender([os.path.join(plain_dir, "set.blend"), "-P", script])
            self.assertEqual(ran.returncode, 0, ran.stderr[-1500:])
            _w, _h, front = _read_png(wide)
            _w, _h, plain_front = _read_png(plain_wide)
            edge = front(4, 45)
            plaster = plain_front(4, 45)
            self.assertTrue(self._near(edge, plaster, 18), f"outside the picture {edge} is not the plaster {plaster}")
            self.assertFalse(self._near(edge, (204, 204, 204), 18), f"outside the picture rendered light grey: {edge}")
            mid = front(80, 45)
            self.assertTrue(self._near(mid, (220, 30, 30), 40), f"the middle of the picture {mid} is not the plate")
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    def _corners_land(self, width, height):
        folder = tempfile.mkdtemp(prefix=f"avt-project-{width}x{height}-")
        try:
            image = os.path.join(folder, "plate.png")
            # corners: top-left red, top-right green, bottom-left blue, bottom-right yellow; rest dark
            def pixel(x, y):
                if x < 8 and y < 8:
                    return (240, 20, 20)
                if x >= width - 8 and y < 8:
                    return (20, 220, 20)
                if x < 8 and y >= height - 8:
                    return (20, 20, 240)
                if x >= width - 8 and y >= height - 8:
                    return (230, 220, 20)
                return (30, 30, 30)
            _png(image, width, height, pixel)
            out = self._build(folder, image, [width, height])
            plate = os.path.join(folder, "from_plate.png")
            self._render_projector(os.path.join(out, "set.blend"), plate, width, height)
            _w, _h, front = _read_png(plate)
            self.assertEqual((_w, _h), (width, height))
            # rendered from the same place as the projector, the picture's corners land on the frame's corners
            wants = {
                (3, 3): (240, 20, 20),
                (width - 4, 3): (20, 220, 20),
                (3, height - 4): (20, 20, 240),
                (width - 4, height - 4): (230, 220, 20),
            }
            for (x, y), want in wants.items():
                got = front(x, y)
                self.assertTrue(self._near(got, want, 40), f"{width}x{height} corner ({x},{y}) is {got}, expected {want}")
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    def test_a_16_by_9_picture_lands_its_corners_on_the_frame(self):
        self._corners_land(160, 90)

    def test_a_4_by_3_picture_lands_its_corners_on_the_frame(self):
        self._corners_land(160, 120)


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the build test is skipped")
class ProjectsThroughACutterHole(unittest.TestCase):
    """A backdrop card whose centre is behind a wall still shows the plate where a hole reveals it."""

    CARD = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee4"

    def test_card_centre_occluded_edges_visible_through_hole(self):
        folder = tempfile.mkdtemp(prefix="avt-project-hole-")
        try:
            image = os.path.join(folder, "plate.png")
            _png(image, 160, 90, lambda x, y: (220, 30, 30))
            plan = {
                "version": 1,
                "name": "Card behind a hole",
                "materials": {
                    "plaster": {"kind": "plain", "colour": [0.72, 0.68, 0.62], "roughness": 0.9},
                    "haze": {"kind": "plain", "colour": [0.7, 0.8, 0.9]},
                },
                "cameras": [{"name": "plate", "at": [0, -4, 1.5], "rotate": [90, 0, 0], "focal": 35, "sensor": 36}],
                "objects": [
                    {
                        "name": "break_wall",
                        "kind": "box",
                        "size": [4.0, 0.2, 3.0],
                        "at": [0, 0, 0],
                        "material": "plaster",
                        # hole offset from the card centre: the centre ray hits the wall, the hole shows the card
                        "cutters": [{"kind": "box", "at": [1.15, 0, 1.5], "size": [0.9, 0.5, 1.0]}],
                    },
                    {
                        "name": "backdrop",
                        "kind": "box",
                        "size": [3.2, 0.04, 2.4],
                        "at": [0, 1.2, 0.3],
                        "material": "plaster",
                        "project": {"camera": "plate", "asset_id": self.CARD},
                    },
                ],
                "sky": {"sun": {"elevation": 40, "azimuth": 180, "strength": 0.2, "angle": 5}, "strength": 0.3, "colour": [0.5, 0.55, 0.6], "horizon_colour": [0.6, 0.62, 0.65]},
                "ground": {"level": -0.05, "radius": 200, "material": "plaster", "horizon_material": "haze", "horizon_top": 20},
                "views": [{"name": "front", "at": [1.15, -4, 1.5], "look_at": [1.15, 1.2, 1.5], "focal": 50, "frame": [160, 90]}],
            }
            plan_file = os.path.join(folder, "plan.json")
            with open(plan_file, "w") as fh:
                json.dump(plan, fh)
            textures = os.path.join(folder, "textures.json")
            with open(textures, "w") as fh:
                json.dump({f"asset:{self.CARD}": image}, fh)
            out = os.path.join(folder, "out")
            ran = run_blender(["-P", SCRIPT, "--", "--plan", plan_file, "--out", out, "--textures", textures, "--pct", "100", "--samples", "8"])
            self.assertEqual(ran.returncode, 0, ran.stderr[-2500:] + ran.stdout[-800:])
            # the hole is off to the right of the card centre; look through it
            _w, _h, front = _read_png(os.path.join(out, "view_front.png"))
            plate = [
                front(x, y)
                for y in range(20, 70)
                for x in range(40, 120)
                if all(abs(a - b) <= 40 for a, b in zip(front(x, y), (220, 30, 30)))
            ]
            self.assertGreater(len(plate), 8, "the plate is not seen through the hole: the card was treated as hidden")
            grey = [
                front(x, y)
                for y in range(20, 70)
                for x in range(40, 120)
                if all(abs(c - 204) <= 12 for c in front(x, y))
            ]
            self.assertEqual(grey, [], f"light grey showed through the hole: {grey[:3]}")
            # the card was not marked wholly hidden: its visibility attribute has a seen face
            probe = os.path.join(folder, "vis.json")
            script = os.path.join(folder, "vis.py")
            with open(script, "w") as fh:
                fh.write(
                    "import bpy, json, sys\n"
                    "card = next(o for o in bpy.data.objects if o.get('set_node') == 'backdrop')\n"
                    "attr = card.data.attributes.get('project_vis')\n"
                    "vals = [attr.data[i].value for i in range(len(card.data.polygons))] if attr else []\n"
                    "json.dump({'vis': vals}, open(sys.argv[sys.argv.index('--')+1], 'w'))\n"
                )
            probed = run_blender([os.path.join(out, "set.blend"), "-P", script, "--", probe])
            self.assertEqual(probed.returncode, 0, probed.stderr[-1500:])
            with open(probe) as fh:
                vis = json.load(fh)["vis"]
            self.assertTrue(any(v > 0.5 for v in vis), f"the backdrop card was marked hidden on every face: {vis}")
        finally:
            shutil.rmtree(folder, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
