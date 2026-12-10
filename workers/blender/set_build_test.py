"""The Meditate terrace plan, built in Blender with rendering off, and the scene read back.

Run: cd workers/blender && python -m unittest set_build_test

Blender is found the way the worker finds it: AVT_BLENDER when it is set, otherwise the highest
versioned Blender app under /Applications. With no Blender on the machine every test here is
skipped. The terrace is built with --no-render. One tiny set (a crate on a floor, 64 pixels a side)
is rendered, to run the measuring code on real frames. No video is made.
"""
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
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
            plan["materials"]["scan"] = {"kind": "pbr", "base_colour": "u/p/sets/scan.jpg"}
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
            self.assertNotIn("rock", report["scene"]["by_node"])
        finally:
            shutil.rmtree(folder, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
