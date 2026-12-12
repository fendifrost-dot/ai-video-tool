"""The maths of a built set, proven without Blender. Plain unittest.

Run: cd workers/blender && python -m unittest set_geometry_test
"""
import json
import math
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import set_geometry as G  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
FIXTURE = os.path.join(HERE, "__fixtures__", "meditate_terrace_plan.json")


def volume(verts, faces):
    """The volume a closed mesh holds. Positive only when every face is wound to point out."""
    total = 0.0
    for face in faces:
        a = verts[face[0]]
        for i in range(1, len(face) - 1):
            b, c = verts[face[i]], verts[face[i + 1]]
            total += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6.0
    return total


def closed(faces):
    """Every edge is used by exactly two faces, once each way."""
    seen = {}
    for face in faces:
        for i in range(len(face)):
            edge = (face[i], face[(i + 1) % len(face)])
            seen[edge] = seen.get(edge, 0) + 1
    return all(n == 1 and seen.get((b, a)) == 1 for (a, b), n in seen.items())


class Primitives(unittest.TestCase):
    def test_a_lathe_is_closed_and_holds_the_volume_of_what_it_turns(self):
        verts, faces = G.lathe_mesh([(0.5, 0.0), (0.5, 2.0)], 64)
        self.assertTrue(closed(faces))
        self.assertAlmostEqual(volume(verts, faces), math.pi * 0.25 * 2.0, delta=0.01)
        # a baluster: narrow, wide, narrow, and closed at both ends without being told to
        verts, faces = G.lathe_mesh([(0.02, 0.0), (0.035, 0.2), (0.02, 0.4), (0.03, 0.6)], 12)
        self.assertTrue(closed(faces))
        self.assertGreater(volume(verts, faces), 0)
        self.assertEqual(min(v[2] for v in verts), 0.0)
        self.assertAlmostEqual(max(v[2] for v in verts), 0.6)
        self.assertAlmostEqual(max(math.hypot(v[0], v[1]) for v in verts), 0.035)

    def test_a_lathe_refuses_a_profile_it_cannot_turn(self):
        with self.assertRaisesRegex(ValueError, "at least two points"):
            G.lathe_mesh([(1, 0)])
        with self.assertRaisesRegex(ValueError, "below 0"):
            G.lathe_mesh([(-1, 0), (1, 1)])
        with self.assertRaisesRegex(ValueError, "above 0 somewhere"):
            G.lathe_mesh([(0, 0), (0, 1)])
        with self.assertRaisesRegex(ValueError, "3 segments"):
            G.lathe_mesh([(1, 0), (1, 1)], 2)

    def test_a_cone_a_ball_and_a_box_hold_their_volume(self):
        verts, faces = G.cylinder_mesh(1.0, 3.0, 64, radius_top=0.0)
        self.assertTrue(closed(faces))
        self.assertAlmostEqual(volume(verts, faces), math.pi * 3.0 / 3.0, delta=0.01)
        verts, faces = G.sphere_mesh(0.085, 48)
        self.assertTrue(closed(faces))
        self.assertAlmostEqual(volume(verts, faces), 4.0 / 3.0 * math.pi * 0.085 ** 3, delta=3e-5)
        self.assertAlmostEqual(min(v[2] for v in verts), -0.085)
        verts, faces = G.box_mesh((0.12, 0.12, 0.95))
        self.assertTrue(closed(faces))
        self.assertAlmostEqual(volume(verts, faces), 0.12 * 0.12 * 0.95)
        self.assertEqual((min(v[2] for v in verts), max(v[2] for v in verts)), (0.0, 0.95))
        with self.assertRaisesRegex(ValueError, "above 0 on every side"):
            G.box_mesh((1, 0, 1))

    def test_a_bevel_cuts_the_top_edge_back_and_a_bevel_too_large_is_dropped(self):
        square = [(0, 0), (1, 0), (1, 1), (0, 1)]
        plain_v, plain_f = G.slab_mesh(square, 0.0, 0.1)
        cut_v, cut_f = G.slab_mesh(square, 0.0, 0.1, 0.02)
        self.assertEqual(len(plain_v), 8)
        self.assertEqual(len(cut_v), 12)
        self.assertTrue(closed(cut_f))
        self.assertLess(volume(cut_v, cut_f), volume(plain_v, plain_f))
        top = [v for v in cut_v if abs(v[2] - 0.1) < 1e-9]
        self.assertAlmostEqual(min(v[0] for v in top), 0.02)
        self.assertAlmostEqual(max(v[0] for v in top), 0.98)
        # a bevel wider than half the slab leaves nothing of the top face: the slab keeps a square edge
        self.assertEqual(len(G.slab_mesh(square, 0.0, 2.0, 0.6)[0]), 8)
        # and one taller than the slab is dropped too
        self.assertEqual(len(G.slab_mesh(square, 0.0, 0.01, 0.02)[0]), 8)
        # the outline may be given clockwise: the slab still points out
        self.assertGreater(volume(*G.slab_mesh(square[::-1], 0.0, 0.1, 0.02)), 0)

    def test_an_extrude_takes_a_concave_footprint_and_holds_its_area(self):
        ell = [(0, 0), (4, 0), (4, 1), (1, 1), (1, 3), (0, 3)]
        verts, faces = G.extrude_mesh(ell, 2.0)
        self.assertTrue(closed(faces))
        self.assertAlmostEqual(volume(verts, faces), 6.0 * 2.0)
        self.assertAlmostEqual(volume(*G.extrude_mesh(ell[::-1], 2.0)), 12.0)
        with self.assertRaisesRegex(ValueError, "no area"):
            G.extrude_mesh([(0, 0), (1, 1), (2, 2)], 1.0)
        with self.assertRaisesRegex(ValueError, "height above 0"):
            G.extrude_mesh(ell, 0)


class Paving(unittest.TestCase):
    REGION = [(1.08, -5.34), (1.08, 6.5), (0.076, 6.5), (-2.23, -5.34)]

    def test_flags_fill_the_floor_stay_inside_it_and_never_touch(self):
        flags = G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=11)
        self.assertGreater(len(flags), 60)
        region = G.anticlockwise(self.REGION)
        area = sum(G.polygon_area(f) for f in flags)
        whole = G.polygon_area(region)
        # the flags cover most of the floor; the rest is joint, and slivers left out at the edge
        self.assertGreater(area / whole, 0.85)
        self.assertLess(area / whole, 1.0)
        for flag in flags:
            self.assertTrue(G.is_convex(flag))
            for x, y in flag:
                for i in range(len(region)):
                    ax, ay = region[i]
                    bx, by = region[(i + 1) % len(region)]
                    self.assertGreaterEqual((bx - ax) * (y - ay) - (by - ay) * (x - ax), -1e-6)
        # no two flags overlap: the piece they share is nothing
        for i in range(0, len(flags), 7):
            for j in range(i + 1, min(len(flags), i + 40)):
                shared = G.clip_convex(flags[i], flags[j])
                self.assertTrue(not shared or G.polygon_area(shared) < 1e-9)

    def test_the_flags_are_irregular_and_a_seed_repeats_them(self):
        a = G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=11)
        b = G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=11)
        c = G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=12)
        self.assertEqual(a, b)
        self.assertNotEqual(a, c)
        areas = sorted(G.polygon_area(f) for f in a)
        self.assertGreater(areas[-1] / areas[len(areas) // 4], 1.5)

    def test_a_paving_refuses_what_it_cannot_lay(self):
        with self.assertRaisesRegex(ValueError, "convex outline"):
            G.flagstone_layout([(0, 0), (4, 0), (4, 1), (1, 1), (1, 3), (0, 3)], 0.3, 0.6, 0.01)
        with self.assertRaisesRegex(ValueError, "narrower than the smallest flag"):
            G.flagstone_layout(self.REGION, 0.3, 0.6, 0.3)
        with self.assertRaisesRegex(ValueError, "smallest side above 0"):
            G.flagstone_layout(self.REGION, 0.6, 0.3, 0.01)
        with self.assertRaisesRegex(ValueError, "more than"):
            G.flagstone_layout([(0, 0), (60, 0), (60, 60), (0, 60)], 0.2, 0.25, 0.01)

    def test_every_flag_is_its_own_slab_with_its_own_tone_and_lift(self):
        flags = G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=11)
        verts, faces, tones = G.paving_mesh(flags, 0.06, height_jitter=0.008, bevel=0.006, seed=11)
        self.assertEqual(len(faces), len(tones))
        self.assertTrue(closed(faces))
        self.assertGreater(volume(verts, faces), 0)
        self.assertEqual(min(v[2] for v in verts), 0.0)
        top = max(v[2] for v in verts)
        self.assertGreater(top, 0.06)
        self.assertLessEqual(top, 0.068 + 1e-9)
        self.assertGreater(len(set(tones)), len(flags) * 0.9)


def gap_between(a, b):
    """The least distance between two convex outlines that do not overlap."""
    def to_side(p, q, r):
        dx, dy = r[0] - q[0], r[1] - q[1]
        t = max(0.0, min(1.0, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / (dx * dx + dy * dy)))
        return math.hypot(p[0] - (q[0] + dx * t), p[1] - (q[1] + dy * t))
    return min(min(to_side(p, y[i], y[(i + 1) % len(y)]) for p in x for i in range(len(y))) for x, y in ((a, b), (b, a)))


def turns_of(outline):
    """How far the outline turns at each of its points, in degrees: 0 on a straight line, 90 at a square corner."""
    out = []
    for i in range(len(outline)):
        (ax, ay), _ = G._unit2(outline[i - 1], outline[i])
        (bx, by), _ = G._unit2(outline[i], outline[(i + 1) % len(outline)])
        out.append(math.degrees(math.atan2(ax * by - ay * bx, ax * bx + ay * by)))
    return out


def corner_cuts(outline, turning=10.0, chord=0.02):
    """How a four-cornered stone's corners are made: (corners cut off by one straight line, sharp corners,
    round corners, the lengths of the cuts).

    A point is a corner point when the outline turns more than `turning` degrees at it. A stone whose four
    corners are each cut off by one straight line has 8 of them, and a sharp corner is one point in place
    of two, so 8 less the count is the sharp corners. A round corner is three or more corner points in a
    row joined by lines all shorter than `chord`: an arc drawn in short lines. The cuts are every other
    line between corner points: the set that is shorter in all."""
    n = len(outline)
    turns = turns_of(outline)
    points = [i for i in range(n) if abs(turns[i]) > turning]
    lines = [G._unit2(outline[points[k]], outline[points[(k + 1) % len(points)]])[1] for k in range(len(points))]
    joined = [(points[(k + 1) % len(points)] - points[k]) % n == 1 for k in range(len(points))]
    round_ones = sum(1 for k in range(len(points)) if joined[k] and joined[k - 1] and lines[k] < chord and lines[k - 1] < chord)
    if round_ones or len(points) > 8 or len(points) < 4:
        return 0, 0, max(1, round_ones), []
    if len(points) < 8:
        return len(points) - 4, 8 - len(points), 0, []
    even, odd = lines[0::2], lines[1::2]
    return 4, 0, 0, (even if sum(even) < sum(odd) else odd)


def sides_of(outline, turning=10.0, least=0.06):
    """The long sides of a stone: its outline cut at every point that turns more than `turning` degrees, each
    piece as (first point, last point). A kink of less than that stays inside its side. Pieces shorter than
    `least` (a corner's cut) are left out."""
    n = len(outline)
    turns = turns_of(outline)
    cuts = [i for i in range(n) if abs(turns[i]) > turning]
    out = []
    for k in range(len(cuts)):
        a, b = cuts[k], cuts[(k + 1) % len(cuts)]
        if G._unit2(outline[a], outline[b])[1] >= least:
            out.append((outline[a], outline[b]))
    return out


def on_edge(p, q, edge, within):
    """Does the line from p to q lie along one side of the outline `edge`, within `within` of it?"""
    for (ax, ay), (bx, by) in zip(edge, edge[1:] + edge[:1]):
        length = math.hypot(bx - ax, by - ay)
        if all(abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / length < within for x, y in (p, q)):
            return True
    return False


def point_to_outline(p, outline):
    """The distance from a point outside a convex outline to it."""
    best = None
    for i in range(len(outline)):
        q, r = outline[i], outline[(i + 1) % len(outline)]
        dx, dy = r[0] - q[0], r[1] - q[1]
        t = max(0.0, min(1.0, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / (dx * dx + dy * dy)))
        d = math.hypot(p[0] - (q[0] + dx * t), p[1] - (q[1] + dy * t))
        best = d if best is None else min(best, d)
    return best


def straight_runs(flags, floor, joint, along=0.09, aside=0.015, bend=6.0):
    """The longest straight joint of a paving, as (stones along it, metres). `floor` is the paving's region:
    a side a stone has along the floor's own edge is not a joint and is left out.

    Every long side of every stone is a piece of joint. A side of another stone carries it on when it
    starts within `along` of where this one ends, lies within `aside` of this one's line there, points the
    same way within `bend` degrees, and its stone is on the same side of the line. A run is sides carried
    on one after another; its count is the stones on that side of the joint."""
    sides, edge = [], G.anticlockwise(floor)
    for index, flag in enumerate(flags):
        for p, q in sides_of(flag):
            if not on_edge(p, q, edge, joint / 2.0 + 0.002):
                sides.append((p, q, index))
    cell = 0.25
    grid = {}
    for k, (p, q, index) in enumerate(sides):
        grid.setdefault((int(math.floor(p[0] / cell)), int(math.floor(p[1] / cell))), []).append(k)
    follows = {}
    for k, (p, q, index) in enumerate(sides):
        (dx, dy), length = G._unit2(p, q)
        gx, gy = int(math.floor(q[0] / cell)), int(math.floor(q[1] / cell))
        best = None
        for ix in range(gx - 1, gx + 2):
            for iy in range(gy - 1, gy + 2):
                for other in grid.get((ix, iy), []):
                    p2, q2, index2 = sides[other]
                    if index2 == index:
                        continue
                    ahead = (p2[0] - q[0]) * dx + (p2[1] - q[1]) * dy
                    off = abs(-(p2[0] - q[0]) * dy + (p2[1] - q[1]) * dx)
                    (ex, ey), _ = G._unit2(p2, q2)
                    turn = math.degrees(math.acos(max(-1.0, min(1.0, dx * ex + dy * ey))))
                    if -0.01 <= ahead <= along and off <= aside and turn <= bend and (best is None or ahead < best[0]):
                        best = (ahead, other)
        if best:
            follows[k] = best[1]
    longest = (1, 0.0)
    for k in range(len(sides)):
        count, metres, at, seen = 1, G._unit2(sides[k][0], sides[k][1])[1], k, {k}
        first = sides[k][0]
        while at in follows and follows[at] not in seen:
            at = follows[at]
            seen.add(at)
            count += 1
            metres = G._unit2(first, sides[at][1])[1]
        if count > longest[0] or (count == longest[0] and metres > longest[1]):
            longest = (count, metres)
    return longest


def joint_widths(flags, floor, joint, reach=0.12, at=(0.15, 0.3, 0.5, 0.7, 0.85)):
    """How wide the joints are: from five points along every long side of every stone, the distance to the
    nearest other stone. A side along the floor's own edge is not a joint and is left out, as is a point with
    no stone within `reach`."""
    edge = G.anticlockwise(floor)
    boxes = [(min(p[0] for p in f), min(p[1] for p in f), max(p[0] for p in f), max(p[1] for p in f)) for f in flags]
    out = []
    for i, flag in enumerate(flags):
        near = [j for j in range(len(flags)) if j != i and boxes[j][0] < boxes[i][2] + reach and boxes[j][2] > boxes[i][0] - reach and boxes[j][1] < boxes[i][3] + reach and boxes[j][3] > boxes[i][1] - reach]
        for p, q in sides_of(flag):
            if on_edge(p, q, edge, joint / 2.0 + 0.002):
                continue
            for share in at:
                point = (p[0] + (q[0] - p[0]) * share, p[1] + (q[1] - p[1]) * share)
                best = min((point_to_outline(point, flags[j]) for j in near), default=None)
                if best is not None and best <= reach:
                    out.append(best)
    return sorted(out)


class IrregularPaving(unittest.TestCase):
    """`irregular` on a paving: hand-laid stones in a pattern of their own. Off, the paving is the one always laid."""
    REGION = Paving.REGION
    JOINT = 0.012
    FLAG = (0.28, 0.75)
    SEEDS = (11, 12, 13, 14, 15, 16)

    def laid(self, amount=1.0, seed=11, region=None, angle=0.0, flag=None, joint=None):
        lo, hi = flag or self.FLAG
        return G.flagstone_layout(region or self.REGION, lo, hi, self.JOINT if joint is None else joint, seed=seed, angle=angle, irregular=amount)

    def whole(self, flags, region=None, joint=None):
        """The stones the floor's edge did not cut."""
        edge = G.anticlockwise(region or self.REGION)
        clear = (self.JOINT if joint is None else joint) / 2.0 + 0.001

        def inside(x, y):
            return all(((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / math.hypot(bx - ax, by - ay) > clear for (ax, ay), (bx, by) in zip(edge, edge[1:] + edge[:1]))
        return [f for f in flags if all(inside(x, y) for x, y in f)]

    def test_at_0_the_flags_and_the_mesh_are_the_ones_always_laid(self):
        # The two digests were taken from this module as it stood before `irregular` (commit 9c90b2df), for these
        # very arguments. Courses along X (angle 0), so no sine or cosine is in them and they hold on any machine.
        import hashlib
        digest = lambda value: hashlib.sha256(repr(value).encode()).hexdigest()
        flags = G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=11)
        self.assertEqual(len(flags), 99)
        self.assertEqual(digest(flags), "179c6bdab748df7ae1569d96d0e97b79d2e9134b04e3d44be55c1e497e626472")
        self.assertEqual(digest(G.paving_mesh(flags, 0.06, height_jitter=0.008, bevel=0.006, seed=11)), "cdf655c9cf38075507138809cadbc086d5293ffa6975d6eef4375fac8f07c5d2")
        self.assertEqual(G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=11, irregular=0.0), flags)
        self.assertEqual(G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=5, angle=30.0, irregular=0), G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=5, angle=30.0))

    def test_no_two_stones_overlap_and_no_joint_is_narrower_than_the_plans(self):
        square = [(0, 0), (7, 0), (7, 5), (0, 5)]
        cases = [dict(seed=s) for s in self.SEEDS] + [dict(seed=3, angle=30.0), dict(seed=4, angle=-71.0, region=square), dict(seed=5, amount=0.4),
                                                      dict(seed=6, flag=(0.3, 0.3), region=square), dict(seed=7, joint=0.04, region=square), dict(seed=8, joint=0.0, region=square)]
        for case in cases:
            flags = self.laid(**case)
            joint = case.get("joint", self.JOINT)
            region = G.anticlockwise(case.get("region", self.REGION))
            self.assertGreater(len(flags), 30, case)
            boxes = [(min(p[0] for p in f), min(p[1] for p in f), max(p[0] for p in f), max(p[1] for p in f)) for f in flags]
            least = None
            for i in range(len(flags)):
                self.assertTrue(G.is_convex(flags[i]), case)
                for x, y in flags[i]:
                    for k in range(len(region)):
                        (ax, ay), (bx, by) = region[k], region[(k + 1) % len(region)]
                        self.assertGreaterEqual(((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / math.hypot(bx - ax, by - ay), joint / 2.0 - 1e-6, case)
                for j in range(i + 1, len(flags)):
                    if boxes[j][0] > boxes[i][2] + 0.1 or boxes[j][2] < boxes[i][0] - 0.1 or boxes[j][1] > boxes[i][3] + 0.1 or boxes[j][3] < boxes[i][1] - 0.1:
                        continue
                    shared = G.clip_convex(flags[i], flags[j])
                    self.assertTrue(not shared or G.polygon_area(shared) < 1e-12, (case, i, j))
                    gap = gap_between(flags[i], flags[j])
                    least = gap if least is None else min(least, gap)
            # the plan's joint is the narrowest any joint gets, and somewhere the joint is that narrow, give or take a millimetre
            self.assertGreaterEqual(least, joint - 1e-9, case)
            self.assertLess(least, joint + 0.002, case)
            # the stones cover most of the floor: the rest is joint, filled by the bed
            self.assertGreater(sum(G.polygon_area(f) for f in flags) / G.polygon_area(region), 0.84 if joint <= 0.012 else 0.7, case)

    def test_most_joints_are_tight_and_a_few_open_wide(self):
        # the measure, on the cut flags: every joint is the plan's 12 mm, give or take nothing
        cut = joint_widths(G.flagstone_layout(self.REGION, 0.28, 0.75, self.JOINT, seed=11), self.REGION, self.JOINT)
        self.assertGreater(len(cut), 1000)
        self.assertAlmostEqual(cut[0], self.JOINT, places=6)
        self.assertAlmostEqual(cut[int(len(cut) * 0.95)], self.JOINT, places=6)
        widths = []
        for seed in self.SEEDS:
            widths += joint_widths(self.laid(seed=seed), self.REGION, self.JOINT)
        widths.sort()
        self.assertGreater(len(widths), 10000)
        at = lambda share: widths[int(len(widths) * share)]
        # Measured over six floors, 18,003 places: never under the plan's 12 mm; a quarter under 17.1 mm, half under 19.9,
        # three quarters under 29.3, nine tenths under 41.7; one place in four over 30 mm (beside a cut corner, or a wide
        # patch); the widest 119 mm.
        self.assertGreaterEqual(widths[0], self.JOINT - 1e-9)
        self.assertLess(widths[0], self.JOINT + 0.001)
        self.assertLess(at(0.25), 0.018)
        self.assertLess(at(0.5), 0.022)
        self.assertGreater(at(0.5), 0.015)
        self.assertLess(at(0.75), 0.033)
        self.assertLess(at(0.9), 0.047)
        wide = sum(1 for w in widths if w > 0.03) / len(widths)
        self.assertGreater(wide, 0.16)
        self.assertLess(wide, 0.32)
        self.assertGreater(at(0.99), 0.05)
        self.assertGreater(widths[-1], 0.09)

    def test_no_joint_runs_straight_past_more_than_four_stones(self):
        self.assertEqual(G.IRREGULAR_RUN, 4)
        # the measure sees a straight course when there is one: a cut floor's courses run its whole length (25 stones, 11.8 m)
        cut = straight_runs(G.flagstone_layout(self.REGION, 0.28, 0.75, self.JOINT, seed=11, angle=90.0), self.REGION, self.JOINT)
        self.assertGreaterEqual(cut[0], 20)
        self.assertGreater(cut[1], 11.0)
        big = [(0, 0), (14, 0), (14, 9), (0, 9)]
        longest = (0, 0.0)
        for case in [dict(seed=s) for s in self.SEEDS] + [dict(seed=s, angle=90.0) for s in self.SEEDS] + [dict(seed=21, region=big)]:
            run = straight_runs(self.laid(**case), case.get("region", self.REGION), self.JOINT)
            self.assertLessEqual(run[0], G.IRREGULAR_RUN, case)
            longest = max(longest, run)
        # and it is reached: some joint does run past four stones (2.50 m at most here), never 3 m of it (four of the largest)
        self.assertEqual(longest[0], 4)
        self.assertLess(longest[1], 3.0)
        # A stone two courses deep interrupts a course line. Let a run carry on across such a stone (a gap of up to 0.85 m)
        # when the line beyond lies on the same line within 15 mm: a cut floor's course is still 25 stones, and here the
        # longest is 5 (2.2 m), because past the stone the line is at least half a step (28 mm) higher or lower
        self.assertGreaterEqual(straight_runs(G.flagstone_layout(self.REGION, 0.28, 0.75, self.JOINT, seed=11, angle=90.0), self.REGION, self.JOINT, along=0.85)[0], 20)
        across = max(straight_runs(self.laid(**case), case.get("region", self.REGION), self.JOINT, along=0.85) for case in [dict(seed=s) for s in self.SEEDS] + [dict(seed=21, region=big)])
        self.assertLessEqual(across[0], 5)
        self.assertLess(across[1], 3.0)

    def test_every_corner_is_cut_by_one_straight_line_of_its_own_length_and_nothing_is_round(self):
        # the measure, on what it must tell apart: a square (4 sharp), a square with its corners cut (4 cut), and one
        # with its corners drawn as arcs of 30 mm radius in five short lines (round)
        self.assertEqual(corner_cuts([(0, 0), (1, 0), (1, 1), (0, 1)])[:3], (0, 4, 0))
        self.assertEqual(corner_cuts([(0.05, 0), (0.9, 0), (1, 0.1), (1, 0.95), (0.95, 1), (0.1, 1), (0, 0.9), (0, 0.05)])[:3], (4, 0, 0))
        arcs = []
        for cx, cy, start in ((0.97, 0.03, -90), (0.97, 0.97, 0), (0.03, 0.97, 90), (0.03, 0.03, 180)):
            arcs += [(cx + 0.03 * math.cos(math.radians(start + 22.5 * k)), cy + 0.03 * math.sin(math.radians(start + 22.5 * k))) for k in range(5)]
        self.assertGreater(corner_cuts(arcs)[2], 0)
        counts = [0, 0, 0]
        cuts, turns_at_cuts, kinks, kinked, stones = [], [], [], 0, 0
        for seed in self.SEEDS:
            for stone in self.whole(self.laid(seed=seed)):
                stones += 1
                turns = turns_of(stone)
                # every point turns the same way: a kink bends out, never in
                self.assertGreater(min(turns), -1e-6)
                slight = [t for t in turns if 0.05 < t <= 10.0]
                kinks += slight
                kinked += 1 if slight else 0
                turns_at_cuts += [t for t in turns if t > 10.0]
                made = corner_cuts(stone)
                for k in range(3):
                    counts[k] += made[k]
                cuts += made[3]
                self.assertLessEqual(len(stone), 12)
        # Measured over six floors, 523 whole stones: all 2,092 corners cut by one straight line, none sharp, none round.
        self.assertGreater(stones, 400)
        self.assertEqual(counts, [4 * stones, 0, 0])
        self.assertEqual(len(cuts), 4 * stones)
        cuts.sort()
        # The cuts are of very different lengths: from 8.9 mm, half under 23 mm, three quarters under 29 mm, and about one
        # in five (21 in 100) a broken corner of 50 mm or more, up to 218 mm.
        self.assertGreater(cuts[0], 0.004)
        self.assertLess(cuts[len(cuts) // 2], 0.026)
        self.assertLess(cuts[int(len(cuts) * 0.75)], 0.032)
        broken = sum(1 for c in cuts if c > 0.05) / len(cuts)
        self.assertGreater(broken, 0.15)
        self.assertLess(broken, 0.28)
        self.assertGreater(cuts[-1], 0.15)
        # and they are not all at 45 degrees: the two legs of a cut are each their own length (a cut turns the outline by
        # 15 to 82 degrees at each of its ends; 47 in 100 of those are more than 10 degrees off 45)
        self.assertGreater(sum(1 for a in turns_at_cuts if abs(a - 45.0) > 10.0) / len(turns_at_cuts), 0.4)
        # nine stones in ten have a side that is two straight lines meeting at a slight kink: half of them under 2.4
        # degrees, none over 7
        self.assertGreater(kinked / stones, 0.85)
        self.assertLess(max(kinks), 10.0)
        self.assertGreater(min(turns_at_cuts), 10.0)
        # at a lower setting there is less of it: at 0.3 most cuts would be under 4 mm and are not made, so more than
        # half the corners stay sharp, and still none is round
        fewer = [0, 0, 0]
        for seed in self.SEEDS:
            for stone in self.whole(self.laid(amount=0.3, seed=seed)):
                made = corner_cuts(stone)
                for k in range(3):
                    fewer[k] += made[k]
        self.assertGreater(fewer[1], fewer[0])
        self.assertGreater(fewer[0], 200)
        self.assertEqual(fewer[2], 0)

    def test_the_stones_are_of_very_different_sizes_and_some_are_two_courses_deep(self):
        areas, depths, lengths = [], [], []
        for seed in self.SEEDS:
            for stone in self.whole(self.laid(seed=seed, angle=90.0)):
                areas.append(G.polygon_area(stone))
                # courses run along Y at 90 degrees: a stone's depth is its extent in X, its length its extent in Y
                depths.append(max(p[0] for p in stone) - min(p[0] for p in stone))
                lengths.append(max(p[1] for p in stone) - min(p[1] for p in stone))
        areas.sort()
        depths.sort()
        lengths.sort()
        at = lambda values, share: values[int(len(values) * share)]
        # Measured over six floors, 450 whole stones, flags of 0.28 to 0.75 m: areas from 0.064 to 0.587 m2 (9 times),
        # a tenth under 0.102 and a tenth over 0.346 (3.4 times).
        self.assertGreater(len(areas), 400)
        self.assertGreater(areas[-1] / areas[0], 6.0)
        self.assertGreater(at(areas, 0.9) / at(areas, 0.1), 2.6)
        self.assertLess(at(areas, 0.1), 0.12)
        self.assertGreater(at(areas, 0.9), 0.28)
        # lengths along the course are the plan's, give or take a lean: 0.25 to 0.78 m
        self.assertGreater(lengths[0], 0.28 - 0.012 - 0.05)
        self.assertLess(lengths[-1], 0.75 + 0.06)
        self.assertGreater(lengths[-1] / lengths[0], 2.4)
        # A course is 0.28 to 0.45 m deep (the smallest flag to six tenths of the largest), and its line steps by up to
        # 34 mm either way. 23 stones in 100 are deeper than any one course can be: they are two courses deep, up to 0.89 m.
        deep = sum(1 for d in depths if d > 0.56) / len(depths)
        self.assertGreater(deep, 0.15)
        self.assertLess(deep, 0.32)
        self.assertGreater(depths[-1], 0.75)
        self.assertLess(depths[-1], 2 * 0.45 + 2 * 0.034)
        self.assertGreater(depths[0], 0.28 - 2 * 0.034 - 0.012 - 0.02)
        # the cut flags have none: every one is one course deep
        cut = [max(p[0] for p in f) - min(p[0] for p in f) for f in self.whole(G.flagstone_layout(self.REGION, 0.28, 0.75, self.JOINT, seed=11, angle=90.0))]
        self.assertLess(max(cut), 0.75 + 1e-6)

    def test_a_seed_repeats_the_floor_and_there_are_never_more_stones_than_places_counted(self):
        self.assertEqual(self.laid(), self.laid())
        self.assertNotEqual(self.laid(), self.laid(seed=12))
        self.assertNotEqual(self.laid(1.0), self.laid(0.3))
        regions = [self.REGION, [(0, 0), (7, 0), (7, 5), (0, 5)], [(0, 0), (0.5, 0), (0.5, 0.4), (0, 0.4)], [(0, 0), (30, 0), (30, 0.6), (0, 0.6)], [(0, 0), (0.9, 0), (0.9, 12), (0, 12)]]
        most, tried = 0.0, 0
        for region in regions:
            for lo, hi in ((0.28, 0.75), (0.3, 0.3), (0.2, 1.2)):
                for angle in (0.0, 33.0, 90.0):
                    for seed in range(8):
                        for joint in (0.0, 0.012):
                            places = G.paving_cells(region, lo, hi, angle)
                            if places * G.IRREGULAR_FLAG_WEIGHT > G.MAX_FLAGS:
                                continue
                            flags = G.flagstone_layout(region, lo, hi, joint, seed=seed, angle=angle, irregular=1.0, min_area=0.0)
                            self.assertLessEqual(len(flags), places, (region, lo, hi, angle, seed))
                            most = max(most, len(flags) / places)
                            tried += 1
        # the count of places is the most a cut floor can lay; an irregular one lays at most 0.77 of it here
        self.assertGreater(tried, 500)
        self.assertGreater(most, 0.3)
        self.assertLess(most, 0.85)

    def test_every_top_stays_within_the_stated_height_and_each_stone_has_its_own_lift_and_tilt(self):
        amount, thick, jitter = 0.8, 0.06, 0.006
        flags = self.laid(amount)
        verts, faces, tones, normals = G.worn_paving_mesh(flags, thick, height_jitter=jitter, radius=0.004, seed=11, irregular=amount)
        self.assertEqual(len(faces), len(tones))
        self.assertEqual(len(verts), len(normals))
        self.assertTrue(closed(faces))
        self.assertGreater(volume(verts, faces), 0)
        self.assertEqual(min(v[2] for v in verts), 0.0)
        bound = amount * G.IRREGULAR_TILT
        self.assertEqual(G.IRREGULAR_TILT, 0.004)
        self.assertLessEqual(max(v[2] for v in verts), thick + jitter + bound + 1e-9)
        middles, leans = [], set()
        # walk the mesh stone by stone: the last face of each stone is its top
        for index in range(len(faces)):
            last = index == len(faces) - 1 or min(faces[index + 1]) > max(faces[index])
            if not last:
                continue
            top = faces[index]
            zs = [verts[i][2] for i in top]
            # the walkable top: never under the plan's top by more than the tilt, never over it by more than lift and tilt
            self.assertGreaterEqual(min(zs), thick - bound - 1e-9)
            self.assertLessEqual(max(zs), thick + jitter + bound + 1e-9)
            middles.append(sum(zs) / len(zs))
            # a top is one flat face: all its points share one normal, a unit one, and they lie in its plane
            normal = normals[top[0]]
            self.assertAlmostEqual(sum(c * c for c in normal), 1.0, places=9)
            for i in top:
                self.assertEqual(normals[i], normal)
                self.assertAlmostEqual(sum(normal[k] * (verts[i][k] - verts[top[0]][k]) for k in range(3)), 0.0, places=9)
            leans.add(normal)
        self.assertEqual(len(middles), len(flags))
        # the tops sit at different heights (millimetres apart, not all at one level) and lean different ways
        self.assertGreater(max(middles) - min(middles), 0.003)
        self.assertGreater(len(leans), len(flags) * 0.9)
        self.assertTrue(all(n[2] > 0.99 for n in leans))
        with self.assertRaisesRegex(ValueError, "at most 0.02"):
            G.worn_paving_mesh(flags, thick, height_jitter=0.05, radius=0.004, seed=11, irregular=amount)

    def test_the_edge_is_rolled_not_cut(self):
        square = [(0, 0), (1, 0), (1, 0.8), (0, 0.8)]
        verts, faces, normals = G.worn_slab_mesh(square, 0.0, 0.06, radius=0.012)
        # four rings of four points: the base, the wall's top, the ring half way round, the top
        self.assertEqual((len(verts), len(faces)), (16, 14))
        self.assertTrue(closed(faces))
        self.assertAlmostEqual(verts[4][2], 0.048)
        self.assertAlmostEqual(verts[12][2], 0.06)
        self.assertAlmostEqual(verts[8][2], 0.06 - 0.366 * 0.012)
        # the wall looks out, the top looks up, the ring between looks half way: no hard line anywhere
        self.assertAlmostEqual(normals[4][2], 0.0)
        self.assertAlmostEqual(normals[8][2], math.sqrt(0.5), places=6)
        self.assertEqual(normals[12], (0.0, 0.0, 1.0))
        # each band turns 30 degrees from the last: the wall stands at 0, the bands lean 30 and 60, the top lies at 90.
        # Read on the side that runs along X: how far a band goes in (Y) against how far it goes up (Z).
        lean = lambda a, b: math.degrees(math.atan2(verts[b][1] - verts[a][1], verts[b][2] - verts[a][2]))
        self.assertAlmostEqual(lean(4, 8), 30.0, delta=0.05)
        self.assertAlmostEqual(lean(8, 12), 60.0, delta=0.05)
        # a top that tilts: the top face leans and its normal with it
        verts, faces, normals = G.worn_slab_mesh(square, 0.0, 0.06, radius=0.012, slope=(0.01, 0.0))
        self.assertGreater(verts[13][2], verts[12][2])
        self.assertLess(normals[12][0], 0.0)
        # a radius the stone cannot take is halved until it can, and a stone too thin for any keeps a square edge
        self.assertEqual(len(G.worn_slab_mesh(square, 0.0, 0.06, radius=0.3)[0]), 16)
        self.assertEqual(len(G.worn_slab_mesh(square, 0.0, 0.00005, radius=0.3)[0]), 8)
        with self.assertRaisesRegex(ValueError, "above its base"):
            G.worn_slab_mesh(square, 0.0, 0.0)

    def test_a_stones_edge_is_its_own_and_never_rolls_more_than_four_tenths_of_the_thickness(self):
        squares = [[(x, 0.0), (x + 0.9, 0.0), (x + 0.9, 0.8), (x, 0.8)] for x in range(12)]

        def rolls(thick, radius):
            # no lift and no tilt (irregular 0), so a stone's roll is its top less the height its wall stops at
            verts, _faces, _tones, _normals = G.worn_paving_mesh(squares, thick, 0.0, radius, 5, 0.0)
            self.assertEqual(len(verts), 16 * len(squares))
            return [thick - verts[16 * i + 4][2] for i in range(len(squares))]
        # a roll the slab can take: each stone's is its own, between 0.6 and 1.4 of the plan's
        free = rolls(0.06, 0.004)
        self.assertGreaterEqual(min(free), 0.6 * 0.004 - 1e-12)
        self.assertLessEqual(max(free), 1.4 * 0.004 + 1e-12)
        self.assertGreater(max(free) - min(free), 0.001)
        self.assertEqual(len({round(r, 9) for r in free}), len(squares))
        # a roll far past what a thin slab can take: every stone's is held to exactly 0.4 of the thickness
        for roll in rolls(0.03, 0.05):
            self.assertAlmostEqual(roll, 0.4 * 0.03, places=12)
        # on the line: 0.6 to 1.4 of 0.02 is 0.012 to 0.028, and 0.4 of 0.05 is 0.02, so some are held and some are not
        mixed = rolls(0.05, 0.02)
        self.assertAlmostEqual(max(mixed), 0.02, places=12)
        self.assertLess(min(mixed), 0.0199)
        self.assertGreater(sum(1 for r in mixed if abs(r - 0.02) < 1e-12), 1)

    def test_an_irregular_flag_costs_four_and_is_counted_so(self):
        flags = self.laid(1.0)
        verts, faces, _tones, _normals = G.worn_paving_mesh(flags, 0.06, 0.006, 0.004, 11, 1.0)
        # what it costs: about 40 points a stone against 12 for a bevelled flag, with fewer stones than places
        self.assertEqual(G.IRREGULAR_FLAG_WEIGHT, 4)
        places = G.paving_cells(self.REGION, *self.FLAG)
        self.assertLessEqual(len(verts), G.IRREGULAR_FLAG_WEIGHT * 12 * places)
        self.assertGreater(len(verts) / len(flags), 30)
        self.assertLess(len(verts) / len(flags), 48)
        self.assertLessEqual(max(len(f) for f in flags), 12)
        # so a floor a plain paving may lay can be too large for an irregular one
        big = [[0, 0], [60, 0], [60, 60], [0, 60]]
        self.assertGreater(len(G.flagstone_layout(big, 0.5, 0.6, 0.01)), 10000)
        with self.assertRaisesRegex(ValueError, "more than 10000 flags over the box its region fills .an irregular flag counts as 4."):
            G.flagstone_layout(big, 0.5, 0.6, 0.01, irregular=0.5)
        floor = {"name": "f", "kind": "paving", "region": big, "flag": [0.5, 0.6]}
        self.assertEqual(G.count_nodes([floor]), (1, 1))
        with self.assertRaisesRegex(ValueError, "an irregular paving could lay more than 10000 flags"):
            G.count_nodes([dict(floor, irregular=0.5)])
        # and the plan's total is reached four times sooner
        small = {"name": "s", "kind": "paving", "region": [[0, 0], [30, 0], [30, 30], [0, 30]], "flag": [0.5, 0.6]}
        five = {"name": "r", "kind": "repeat", "from": [0, 0, 0], "to": [120, 0, 0], "count": 5, "child": small}
        self.assertEqual(G.count_nodes([five]), (2, 5))
        with self.assertRaisesRegex(ValueError, "more than 60000 flags in all"):
            G.count_nodes([dict(five, child=dict(small, irregular=1))])
        with self.assertRaisesRegex(ValueError, "between 0 and 1"):
            G.count_nodes([dict(small, irregular=2)])
        with self.assertRaisesRegex(ValueError, "between 0 and 1"):
            G.flagstone_layout(self.REGION, 0.32, 1.05, 0.03, irregular=1.5)

    def test_an_irregular_paving_no_thicker_than_its_tilt_is_refused_before_anything_is_built(self):
        floor = {"name": "f", "kind": "paving", "region": [[0, 0], [6, 0], [6, 6], [0, 6]], "flag": [0.4, 1.1]}
        # a stone's top tilts by up to irregular x 4 mm from its middle: no thicker than that, its low side would be
        # under its base, and the mesh refuses it. The plan is refused first, in words that name the cause.
        for thick, wear in ((0.004, 1), (0.002, 1), (0.0032, 0.8), (0.001, 0.5)):
            with self.assertRaisesRegex(ValueError, "thicker than irregular x 0.004 m"):
                G.count_nodes([dict(floor, irregular=wear, thickness=thick)])
        with self.assertRaisesRegex(ValueError, r"\(0\.0032 here\)"):
            G.count_nodes([dict(floor, irregular=0.8, thickness=0.003)])
        # just thicker passes, and so does a cut paving however thin
        for thick, wear in ((0.0041, 1), (0.0033, 0.8), (0.0021, 0.5), (0.001, 0), (0.001, None)):
            node = dict(floor, thickness=thick) if wear is None else dict(floor, irregular=wear, thickness=thick)
            self.assertEqual(G.count_nodes([node]), (1, 1))
        # what the refusal keeps out: the mesh's own, deep in the build
        flags = G.flagstone_layout(floor["region"], 0.4, 1.1, 0.02, seed=3, irregular=1.0)
        with self.assertRaisesRegex(ValueError, "above its base"):
            G.worn_paving_mesh(flags, 0.002, 0.0, 0.0, 3, 1.0)
        # and every paving it lets through builds, at any seed: the tilt is always under irregular x 4 mm
        for seed in range(40):
            verts = G.worn_paving_mesh(flags, 0.0041, 0.0, 0.004, seed, 1.0)[0]
            self.assertGreater(min(v[2] for i, v in enumerate(verts) if v[2] > 0.0), 0.0)
            self.assertEqual(min(v[2] for v in verts), 0.0)


class Lines(unittest.TestCase):
    def test_posts_by_spacing_land_on_both_ends_and_never_stand_further_apart_than_asked(self):
        posts = G.repeat_positions((1.08, -5.34, 0), (1.08, 6.5, 0), spacing=0.6)
        self.assertEqual(posts[0], (1.08, -5.34, 0.0))
        self.assertAlmostEqual(posts[-1][1], 6.5)
        gaps = [b[1] - a[1] for a, b in zip(posts, posts[1:])]
        self.assertLessEqual(max(gaps), 0.6 + 1e-9)
        self.assertAlmostEqual(max(gaps), min(gaps))
        self.assertEqual(len(posts), 21)

    def test_balusters_sit_between_two_posts_and_not_on_them(self):
        between = G.repeat_positions((0, 0, 0), (0.6, 0, 0), count=3, ends="none")
        self.assertEqual([round(p[0], 6) for p in between], [0.15, 0.3, 0.45])
        self.assertEqual([round(p[0], 6) for p in G.repeat_positions((0, 0, 0), (0.6, 0, 0), count=3)], [0.0, 0.3, 0.6])
        self.assertEqual([round(p[0], 6) for p in G.repeat_positions((0, 0, 0), (0.6, 0, 0), count=2, ends="start")], [0.0, 0.3])
        self.assertEqual(G.repeat_positions((0, 0, 0), (0.1, 0, 0), spacing=0.6, ends="none"), [])
        self.assertEqual(G.repeat_positions((0, 0, 0), (1, 0, 0), count=1), [(0.0, 0.0, 0.0)])

    def test_a_repeat_refuses_a_layout_it_cannot_read(self):
        with self.assertRaisesRegex(ValueError, "one of the two"):
            G.repeat_positions((0, 0, 0), (1, 0, 0))
        with self.assertRaisesRegex(ValueError, "one of the two"):
            G.repeat_positions((0, 0, 0), (1, 0, 0), count=2, spacing=0.5)
        with self.assertRaisesRegex(ValueError, "above 0"):
            G.repeat_positions((0, 0, 0), (1, 0, 0), spacing=0)
        with self.assertRaisesRegex(ValueError, "ends must be"):
            G.repeat_positions((0, 0, 0), (1, 0, 0), count=2, ends="middle")

    def test_a_hanging_line_meets_both_ends_and_hangs_by_its_sag_in_the_middle(self):
        line = G.catenary_points((0, 0, 2.0), (4, 0, 2.0), 0.3, 24)
        self.assertEqual(len(line), 25)
        self.assertAlmostEqual(line[0][2], 2.0, places=6)
        self.assertAlmostEqual(line[-1][2], 2.0, places=6)
        self.assertAlmostEqual(line[12][2], 1.7, places=6)
        self.assertAlmostEqual(min(p[2] for p in line), 1.7, places=6)
        # a true catenary, not a parabola: a deep one hangs lower at the quarter point than a parabola would
        deep = G.catenary_points((0, 0, 5.0), (4, 0, 5.0), 3.0, 24)
        parabola = 5.0 - 3.0 * (1 - (2 * 0.25 - 1) ** 2)
        self.assertLess(deep[6][2], parabola - 0.05)
        # the two ends at different heights: the sag is below the straight line between them
        slope = G.catenary_points((0, 0, 1.0), (4, 0, 3.0), 0.3, 24)
        self.assertAlmostEqual(slope[0][2], 1.0, places=6)
        self.assertAlmostEqual(slope[-1][2], 3.0, places=6)
        self.assertAlmostEqual(slope[12][2], 2.0 - 0.3, places=6)
        # no sag is a straight line
        self.assertAlmostEqual(G.catenary_points((0, 0, 1), (4, 0, 1), 0, 4)[2][2], 1.0)
        with self.assertRaisesRegex(ValueError, "below 0"):
            G.catenary_points((0, 0, 1), (4, 0, 1), -0.1)

    def test_pennants_hang_evenly_along_the_line_and_none_at_its_ends(self):
        line = G.catenary_points((0, 0, 2.0), (4, 0, 2.0), 0.3, 48)
        hung = G.pennants_along(line, 7)
        self.assertEqual(len(hung), 7)
        xs = [p[0][0] for p in hung]
        self.assertGreater(xs[0], 0.3)
        self.assertLess(xs[-1], 3.7)
        self.assertAlmostEqual(xs[3], 2.0, places=3)
        self.assertEqual(sorted(xs), xs)
        # the line runs along +X, so every pennant is turned to it
        for _, heading in hung:
            self.assertAlmostEqual(heading, 0.0, places=6)
        self.assertEqual(G.pennants_along(line, 0), [])
        verts, _faces = G.pennant_mesh(0.18, 0.22)
        self.assertEqual((max(v[2] for v in verts), min(v[2] for v in verts)), (0.0, -0.22))
        _tube_v, tube_f = G.tube_mesh(line, 0.004)
        self.assertTrue(closed(tube_f))


class Terrain(unittest.TestCase):
    def test_mountains_cover_their_arc_meet_the_ground_at_their_edges_and_stay_under_the_peak(self):
        verts, faces = G.terrain_mesh((2500, 9000), (-420, 1800), (135, 405), seed=3, around=96, outward=24)
        self.assertEqual(len(verts), 97 * 25)
        self.assertEqual(len(faces), 96 * 24)
        zs = [v[2] for v in verts]
        self.assertAlmostEqual(min(zs), -420.0, places=6)
        self.assertLessEqual(max(zs), 1800.0)
        self.assertGreater(max(zs), 400.0)
        for x, y, z in verts:
            d = math.hypot(x, y)
            self.assertGreaterEqual(d, 2500 - 1e-6)
            self.assertLessEqual(d, 9000 + 1e-6)
            if abs(d - 2500) < 1e-6 or abs(d - 9000) < 1e-6:
                self.assertAlmostEqual(z, -420.0, places=6)
        # the open side: nothing stands between 45 and 135 degrees, which is toward +Y
        for x, y, _ in verts:
            ang = math.degrees(math.atan2(y, x)) % 360
            self.assertFalse(45.001 < ang < 134.999)
        # every face points up
        for face in faces[::37]:
            a, b, c = verts[face[0]], verts[face[1]], verts[face[2]]
            nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            self.assertGreater(nz, 0)

    def test_a_full_ring_closes_on_itself_and_a_seed_repeats_it(self):
        verts, _faces = G.terrain_mesh((1000, 2000), (0, 500), (0, 360), seed=1, around=24, outward=4)
        self.assertEqual(len(verts), 24 * 5)
        self.assertEqual(G.terrain_mesh((1000, 2000), (0, 500), (0, 360), seed=1, around=24, outward=4)[0], verts)
        self.assertNotEqual(G.terrain_mesh((1000, 2000), (0, 500), (0, 360), seed=2, around=24, outward=4)[0], verts)

    def test_a_terrain_refuses_what_it_cannot_build(self):
        with self.assertRaisesRegex(ValueError, "near edge above 0"):
            G.terrain_mesh((0, 100), (0, 10), (0, 90))
        with self.assertRaisesRegex(ValueError, "above its base"):
            G.terrain_mesh((10, 100), (10, 10), (0, 90))
        with self.assertRaisesRegex(ValueError, "full turn"):
            G.terrain_mesh((10, 100), (0, 10), (0, 400))
        with self.assertRaisesRegex(ValueError, "at most"):
            G.terrain_mesh((10, 100), (0, 10), (0, 90), around=1000, outward=1000)


class Cameras(unittest.TestCase):
    def test_heading_0_looks_toward_minus_y_with_plus_x_on_frame_left(self):
        right, up, back = G.camera_rotation(heading=0, tilt=0)
        self.assertEqual([round(v, 9) + 0.0 for v in right], [-1.0, 0.0, 0.0])
        self.assertEqual([round(v, 9) + 0.0 for v in up], [0.0, 0.0, 1.0])
        self.assertEqual([round(v, 9) + 0.0 for v in back], [0.0, 1.0, 0.0])
        # a positive heading turns the view toward +X; a positive tilt looks down
        fwd = [-v for v in G.camera_rotation(heading=40.53, tilt=1.689)[2]]
        self.assertGreater(fwd[0], 0)
        self.assertLess(fwd[1], 0)
        self.assertLess(fwd[2], 0)
        heading, tilt = G.heading_tilt_of(G.camera_rotation(heading=-29.47, tilt=-0.681))
        self.assertAlmostEqual(heading, -29.47, places=6)
        self.assertAlmostEqual(tilt, -0.681, places=6)

    def test_a_camera_that_looks_at_a_point_faces_it_and_is_not_rolled(self):
        rot = G.camera_rotation(position=(2.2, 0.38, 0.9), look_at=(0.0, 0.38, 0.8))
        fwd = [-v for v in rot[2]]
        self.assertAlmostEqual(fwd[0], -2.2 / math.hypot(2.2, 0.1), places=9)
        self.assertAlmostEqual(rot[0][2], 0.0, places=9)
        with self.assertRaisesRegex(ValueError, "straight up or straight down"):
            G.camera_rotation(position=(0, 0, 5), look_at=(0, 0, 0))
        with self.assertRaisesRegex(ValueError, "needs a position"):
            G.camera_rotation(look_at=(0, 0, 0))

    def test_an_orbit_goes_once_round_at_one_height_and_does_not_repeat_its_first_place(self):
        places = G.orbit_positions((0.0, 0.38), 2.2, 0.9, 96)
        self.assertEqual(len(places), 96)
        for x, y, z in places:
            self.assertAlmostEqual(math.hypot(x, y - 0.38), 2.2, places=9)
            self.assertEqual(z, 0.9)
        self.assertEqual((round(places[0][0], 9), round(places[0][1], 9)), (2.2, 0.38))
        self.assertAlmostEqual(places[24][0], 0.0, places=9)
        self.assertAlmostEqual(places[24][1], 2.58, places=9)
        self.assertGreater(math.dist(places[0], places[-1]), 0.1)
        # a part turn ends where it says
        half = G.orbit_positions((0, 0), 1.0, 0.0, 5, start=0, arc=180)
        self.assertAlmostEqual(half[-1][0], -1.0, places=9)
        with self.assertRaisesRegex(ValueError, "radius above 0"):
            G.orbit_positions((0, 0), 0, 1, 4)

    def test_the_lens_and_the_horizon_row_are_set_the_way_the_terrace_set_sets_them(self):
        # terrace_set2.py: lens = F * 36 / 1920, shift_y = (prow - 960) / 1920
        self.assertAlmostEqual(G.lens_of(G.focal_pixels(1564.45, 1080, 1080), 1920), 1564.45 * 36.0 / 1920.0)
        self.assertAlmostEqual(G.shift_y_of(926, 1920), (926 - 960) / 1920)
        self.assertEqual(G.shift_y_of(None, 1920), 0.0)
        # a focal given for a 1080 frame, on a preview half the size
        self.assertAlmostEqual(G.focal_pixels(1564.45, 1080, 540), 782.225)


class Void(unittest.TestCase):
    def test_a_level_camera_that_saw_nothing_counts_every_pixel_below_its_horizon_row_as_void(self):
        import numpy as np

        rot = G.camera_rotation(heading=0, tilt=0)
        alpha = np.zeros((1920, 1080), np.float32)
        got = G.void_stats(alpha, rot, 1564.45, horizon_row=926)
        self.assertEqual(got["pixels"], 1920 * 1080)
        self.assertEqual(got["void"], (1920 - 926) * 1080)
        self.assertEqual(got["sky"], 926 * 1080)
        self.assertEqual(got["object"], 0)
        self.assertAlmostEqual(got["void_share"], (1920 - 926) / 1920)
        # with no horizon row the lens axis is the middle row
        self.assertEqual(G.void_stats(alpha, rot, 1564.45)["void"], 960 * 1080)

    def test_a_frame_the_set_fills_has_no_void_and_one_hole_below_the_horizon_is_counted_exactly(self):
        import numpy as np

        rot = G.camera_rotation(heading=0, tilt=0)
        alpha = np.ones((960, 540), np.float32)
        self.assertEqual(G.void_stats(alpha, rot, 782.2, horizon_row=463)["void"], 0)
        alpha[700:703, 100:110] = 0.0          # 30 pixels the camera saw nothing in, below the horizon
        alpha[10:12, 0:5] = 0.0                # 10 pixels of sky
        got = G.void_stats(alpha, rot, 782.2, horizon_row=463)
        self.assertEqual((got["void"], got["sky"], got["object"]), (30, 10, 960 * 540 - 40))
        self.assertEqual(got["void"] + got["sky"] + got["object"], got["pixels"])

    def test_a_camera_tilted_down_sees_more_void_and_the_single_pixel_rule_agrees_with_the_count(self):
        import numpy as np

        alpha = np.zeros((96, 54), np.float32)
        level = G.void_stats(alpha, G.camera_rotation(heading=79.2, tilt=0), 78.0)
        down = G.void_stats(alpha, G.camera_rotation(heading=79.2, tilt=13.905), 78.0)
        self.assertEqual(level["void"], 48 * 54)
        self.assertGreater(down["void"], level["void"])
        rot = G.camera_rotation(heading=79.2, tilt=13.905)
        by_hand = sum(1 for r in range(96) for c in range(54) if G.ray_world_z(rot, 78.0, 54, 96, None, c, r) < 0)
        self.assertEqual(down["void"], by_hand)
        with self.assertRaisesRegex(ValueError, "rows and columns"):
            G.void_stats(np.zeros((2, 2, 4)), rot, 78.0)

    def test_frames_are_said_as_the_stretches_they_make(self):
        self.assertEqual(G.frame_ranges([5, 3, 4, 9, 9]), [(3, 5), (9, 9)])
        self.assertEqual(G.frame_ranges([]), [])


class Plan(unittest.TestCase):
    def test_the_meditate_plan_is_inside_the_limits_and_its_repeats_are_counted(self):
        with open(FIXTURE) as fh:
            plan = json.load(fh)
        nodes, instances = G.check_plan(plan)
        self.assertGreater(nodes, 40)
        self.assertLessEqual(nodes, G.MAX_OBJECTS)
        self.assertGreater(instances, 200)
        self.assertLessEqual(instances, G.MAX_INSTANCES)

    def test_a_plan_that_asks_for_too_much_is_refused_in_words(self):
        box = {"name": "b", "kind": "box", "size": [1, 1, 1]}
        many = {"name": "r", "kind": "repeat", "child": box, "from": [0, 0, 0], "to": [100000, 0, 0], "spacing": 0.01}
        with self.assertRaisesRegex(ValueError, "lays out more than"):
            G.count_nodes([many])
        with self.assertRaisesRegex(ValueError, "writes more than"):
            G.count_nodes([dict(box, name=f"b{i}") for i in range(G.MAX_OBJECTS + 1)])
        deep = box
        for i in range(G.MAX_DEPTH + 1):
            deep = {"name": f"g{i}", "kind": "group", "children": [deep]}
        with self.assertRaisesRegex(ValueError, "deep"):
            G.count_nodes([deep])
        with self.assertRaisesRegex(ValueError, "does not know"):
            G.count_nodes([{"name": "x", "kind": "teapot"}])
        with self.assertRaisesRegex(ValueError, "version"):
            G.check_plan({"version": 2, "objects": [box], "materials": {}, "ground": {}})
        with self.assertRaisesRegex(ValueError, "no ground"):
            G.check_plan({"version": 1, "objects": [box], "materials": {}})

    def test_the_objects_a_build_draws_for_a_node_are_counted_from_the_plan_alone(self):
        box = {"name": "b", "kind": "box", "size": [1, 1, 1]}
        self.assertEqual(G.drawn_objects(box), 1)
        for kind in ("cylinder", "sphere", "lathe", "extrude", "terrain"):
            self.assertEqual(G.drawn_objects({"name": "x", "kind": kind}), 1, kind)
        # a paving is its flags, and with a joint_material the bed that shows in its joints as well
        self.assertEqual(G.drawn_objects({"name": "floor", "kind": "paving"}), 1)
        self.assertEqual(G.drawn_objects({"name": "floor", "kind": "paving", "joint_material": "mortar"}), 2)
        # a flagline is its line and each pennant; a mesh is not loaded by the build yet, so it draws nothing
        self.assertEqual(G.drawn_objects({"name": "flags", "kind": "flagline", "pennants": 25}), 26)
        self.assertEqual(G.drawn_objects({"name": "flags", "kind": "flagline"}), 1)
        self.assertEqual(G.drawn_objects({"name": "rock", "kind": "mesh", "path": "u/p/rock.glb"}), 0)
        # a group is its children, and a repeat its child at every place
        group = {"name": "cushion", "kind": "group", "children": [box, dict(box, name="c"), {"name": "rock", "kind": "mesh"}]}
        self.assertEqual(G.drawn_objects(group), 2)
        self.assertEqual(G.drawn_objects({"name": "empty", "kind": "group", "children": []}), 0)
        row = {"name": "row", "kind": "repeat", "from": [0, 0, 0], "to": [6, 0, 0], "spacing": 0.6, "child": group}
        self.assertEqual(G.drawn_objects(row), 11 * 2)
        self.assertEqual(G.drawn_objects(dict(row, ends="none")), 9 * 2)
        self.assertEqual(G.drawn_objects({"name": "outer", "kind": "repeat", "from": [0, 0, 0], "to": [0, 2, 0], "count": 3, "child": row}), 3 * 11 * 2)

    def test_the_meditate_plan_draws_the_count_its_build_reads_back_from_the_scene(self):
        # set_build_test (in Blender) holds the scene's own count of this plan to the planned instances plus one,
        # the floor's bed. The same number comes from the plan alone, and the cushion is two of them.
        with open(FIXTURE) as fh:
            plan = json.load(fh)
        _nodes, instances = G.check_plan(plan)
        self.assertEqual(sum(G.drawn_objects(node) for node in plan["objects"]), instances + 1)
        cushion = next(node for node in plan["objects"] if node["name"] == "cushion")
        self.assertEqual((cushion["kind"], G.drawn_objects(cushion)), ("group", 2))

    def test_a_repeat_is_counted_by_arithmetic_and_refused_before_any_list_is_built(self):
        # found in review, 10 Dec 2026: the count used to be the length of a list of every place
        with self.assertRaisesRegex(ValueError, "more than 6000 places"):
            G.repeat_positions([0, 0, 0], [100000, 0, 0], spacing=1e-9)
        with self.assertRaisesRegex(ValueError, "more than 6000 places"):
            G.repeat_positions([0, 0, 0], [1, 0, 0], spacing=5e-324)
        self.assertEqual(G.repeat_layout([0, 0, 0], [1, 0, 0], spacing=10, ends="none")[0], 0)
        self.assertEqual(G.repeat_layout([0, 0, 0], [6, 0, 0], spacing=0.6), (11, 10))
        box = {"name": "b", "kind": "box"}
        empty = {"name": "inner", "kind": "repeat", "from": [0, 0, 0], "to": [1, 0, 0], "spacing": 10, "ends": "none", "child": box}
        with self.assertRaisesRegex(ValueError, "more than 6000 places"):
            G.count_nodes([{"name": "outer", "kind": "repeat", "from": [0, 0, 0], "to": [100000, 0, 0], "spacing": 1e-9, "child": empty}])
        with self.assertRaisesRegex(ValueError, "lays out nothing"):
            G.count_nodes([empty])

    def test_a_paving_is_held_by_the_box_its_layout_walks_and_the_plan_by_its_totals(self):
        sliver = [[0, 0], [0.001, 0], [100000.001, 100000], [100000, 100000]]
        with self.assertRaisesRegex(ValueError, "more than 40000 flags over the box"):
            G.flagstone_layout(sliver, 0.2, 0.3, 0.01)
        with self.assertRaisesRegex(ValueError, "more than 40000 flags over the box"):
            G.count_nodes([{"name": "s", "kind": "paving", "region": sliver, "flag": [0.2, 0.3]}])
        # a floor the count lets through is a floor the layout lays: the two hold the same number
        self.assertLessEqual(len(G.flagstone_layout([[0, 0], [77.4, 0], [77.4, 77.4], [0, 77.4]], 1.0, 1.0, 0.0)), G.MAX_FLAGS)
        floor = {"name": "f", "kind": "paving", "region": [[0, 0], [30, 0], [30, 30], [0, 30]], "flag": [0.5, 0.6]}
        self.assertEqual(G.count_nodes([floor]), (1, 1))
        with self.assertRaisesRegex(ValueError, "more than 60000 flags in all"):
            G.count_nodes([{"name": "r", "kind": "repeat", "from": [0, 0, 0], "to": [6000, 0, 0], "count": 600, "child": floor}])
        with self.assertRaisesRegex(ValueError, "more than 200000 terrain cells in all"):
            G.count_nodes([{"name": f"t{i}", "kind": "terrain", "segments": [200, 200]} for i in range(6)])

    def test_a_coverage_picture_that_is_not_a_measurement_is_refused(self):
        import numpy as np
        good = np.zeros((4, 6)); good[2:, :] = 1.0
        G.check_coverage(good, "v")
        with self.assertRaisesRegex(ValueError, "not numbers"):
            G.check_coverage(np.full((4, 6), np.nan), "v")
        with self.assertRaisesRegex(ValueError, "neither covered nor empty"):
            G.check_coverage(np.full((4, 6), 0.5), "v")

    def test_colours_go_from_the_screen_to_light(self):
        self.assertEqual(G.srgb_to_linear(0), 0.0)
        self.assertAlmostEqual(G.srgb_to_linear(1), 1.0)
        self.assertAlmostEqual(G.srgb_to_linear(0.5), 0.21404, places=4)



def png_header(width, height, rest=b"", depth=8):
    """A PNG's first bytes: the signature and a first chunk (IHDR) that declares this size. Not a whole picture."""
    return G.PNG_MAGIC + (13).to_bytes(4, "big") + b"IHDR" + width.to_bytes(4, "big") + height.to_bytes(4, "big") + bytes([depth, 2, 0, 0, 0]) + rest


JPEG_START = b"\xff\xd8"
JPEG_APP0 = b"\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"


def jpeg_frame(width, height):
    """A JPEG frame header (SOF0) that declares this size."""
    return bytes([0xFF, 0xC0, 0x00, 0x0B, 0x08]) + height.to_bytes(2, "big") + width.to_bytes(2, "big") + bytes([1, 1, 0x11, 0])


def jpeg_header(width, height, frame=0xC0):
    """A JPEG's first bytes: an application block, then a frame header that declares this size."""
    return (b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00" + bytes([0xFF, frame, 0x00, 0x0B, 0x08])
            + height.to_bytes(2, "big") + width.to_bytes(2, "big") + bytes([1, 1, 0x11, 0]))


class AnObjectsPictureStartsAtItsOwnPlace(unittest.TestCase):
    """Where an object's texture starts in the repeat: from its name, the same every build, never alike by distance."""

    def test_it_is_a_part_of_one_repeat_on_each_axis_and_the_same_every_time(self):
        for name in ("post", "post.002", "wall_north", "terrace_floor", ""):
            shift = G.picture_shift(name)
            self.assertEqual(len(shift), 3)
            self.assertTrue(all(0.0 <= v < 1.0 for v in shift), shift)
            self.assertEqual(shift, G.picture_shift(name))
        # worked out once by hand from sha256("post"): a build on another day and another machine gives the same
        self.assertEqual(G.picture_shift("post"), tuple(int.from_bytes(__import__("hashlib").sha256(b"post").digest()[4 * i:4 * i + 4], "big") / 2 ** 32 for i in range(3)))

    def test_two_objects_do_not_start_alike(self):
        names = [f"post.{i:03d}" for i in range(2, 202)] + ["post"]
        shifts = [G.picture_shift(name) for name in names]
        self.assertEqual(len(set(shifts)), len(names))
        # and not nearly alike on every axis at once: the closest pair of 201 is still apart
        closest = min(max(abs(a[k] - b[k]) for k in range(3)) for i, a in enumerate(shifts) for b in shifts[i + 1:])
        self.assertGreater(closest, 0.005)


class APictureSizeIsReadFromItsHeader(unittest.TestCase):
    """What a texture file declares, with nothing decoded: the same reading as setBuild.mjs pictureSize."""

    def test_a_png_and_a_jpeg_say_their_size(self):
        self.assertEqual(G.picture_size(png_header(4096, 2048)), (4096, 2048))
        self.assertEqual(G.picture_size(png_header(60000, 60000)), (60000, 60000))
        self.assertEqual(G.picture_size(jpeg_header(8192, 4096)), (8192, 4096))
        self.assertEqual(G.picture_size(jpeg_header(200, 300, frame=0xC2)), (200, 300))
        # fill bytes and a comment before the frame header
        self.assertEqual(G.picture_size(b"\xff\xd8\xff\xfe\x00\x04hi\xff\xff\xff\xc2\x00\x0b\x08" + (300).to_bytes(2, "big") + (200).to_bytes(2, "big") + bytes(4)), (200, 300))
        # a table of the frame-header range (DHT, C4) is not a frame header
        self.assertEqual(G.picture_size(b"\xff\xd8\xff\xc4\x00\x09" + b"\x7f" * 7 + b"\xff\xc0\x00\x0b\x08" + (16).to_bytes(2, "big") + (32).to_bytes(2, "big") + bytes(4)), (32, 16))

    def test_bytes_with_no_readable_header_say_nothing(self):
        for data in (b"", b"<html>", G.PNG_MAGIC, G.PNG_MAGIC + b"no first chunk here at all", b"\xff\xd8\xff\xd9", b"\xff\xd8\xff\xda\x00\x08123456", b"\xff\xd8\xff\xe0\x00\x01", jpeg_header(64, 64)[:24]):
            self.assertIsNone(G.picture_size(data), data)

    def test_a_jpeg_is_not_read_from_behind_a_marker_two_readers_read_differently(self):
        # FF 00 after the application block, written as if it were a block that reaches over the real frame
        # header (17000 by 64) to a decoy (16 by 16). A reader that steps by lengths lands on the decoy; Blender's
        # hunts for the next marker and finds the real one.
        real = jpeg_frame(17000, 64)
        crafted = JPEG_START + JPEG_APP0 + b"\xff\x00" + (2 + len(real)).to_bytes(2, "big") + real + jpeg_frame(16, 16) + b"scan"
        self.assertIsNone(G.picture_size(crafted))
        self.assertEqual(G.picture_size(JPEG_START + JPEG_APP0 + real), (17000, 64))
        # every other place where the walk is not a plain run of blocks
        for code in (0x02, 0x4F, 0xBF, 0xC8, 0xD0, 0xD7, 0x01, 0xD8, 0xDC, 0xDE, 0xF0, 0xFD):
            over = JPEG_START + JPEG_APP0 + bytes([0xFF, code]) + (2 + len(real)).to_bytes(2, "big") + real + jpeg_frame(16, 16)
            self.assertIsNone(G.picture_size(over), hex(code))
        for data in (
            JPEG_START + JPEG_APP0 + b"\xff\xff\x00" + (2 + len(real)).to_bytes(2, "big") + real + jpeg_frame(16, 16),  # behind a fill byte
            JPEG_START + JPEG_APP0 + b"\x00" + jpeg_frame(16, 16),  # a byte that is not FF between two blocks
            JPEG_START + b"\xff\xe0\xff\xff" + jpeg_frame(16, 16),  # a block longer than the file
            JPEG_START + JPEG_APP0 + b"\xff\xc0\x00\x07\x08" + (16).to_bytes(2, "big") * 2 + bytes(8),  # a frame header too short
            JPEG_START + JPEG_APP0 + jpeg_frame(16, 16)[:9],
        ):
            self.assertIsNone(G.picture_size(data), data)
        # tables, a restart interval and a comment may stand before the frame header
        blocks = b"".join(bytes([0xFF, code, 0x00, 0x04, 0x01, 0x02]) for code in (0xDB, 0xC4, 0xCC, 0xDD, 0xE1, 0xEF, 0xFE))
        self.assertEqual(G.picture_size(JPEG_START + JPEG_APP0 + blocks + jpeg_frame(640, 480)), (640, 480))

    def test_a_picture_of_16_bits_a_channel_counts_four_times(self):
        self.assertEqual(G.picture_header(png_header(64, 32, depth=16)), (64, 32, 16))
        self.assertEqual(G.picture_header(png_header(64, 32)), (64, 32, 8))
        self.assertEqual(G.picture_header(jpeg_header(64, 32)), (64, 32, 8))
        self.assertEqual([G.picture_weight(png_header(64, 32, depth=d)) for d in (1, 2, 4, 8, 16)], [1, 1, 1, 1, 4])
        self.assertEqual(G.picture_weight(jpeg_header(64, 32)), 1)
        self.assertEqual([G.pixel_weight(False), G.pixel_weight(True)], [1, 4])
        # a bit depth no PNG has is a header that cannot be read
        for depth in (0, 3, 32):
            self.assertIsNone(G.picture_size(png_header(64, 32, depth=depth)), depth)
        self.assertIsNone(G.picture_size(png_header(64, 32)[:28]))

    def test_a_whole_file_ends_the_way_its_kind_ends(self):
        end = b"\x00\x00\x00\x00IEND\xaeB`\x82"
        self.assertTrue(G.picture_ends_whole(png_header(8, 8, b"data" + end)))
        self.assertFalse(G.picture_ends_whole(png_header(8, 8, b"data")))
        self.assertTrue(G.picture_ends_whole(jpeg_header(8, 8) + b"scan\xff\xd9"))
        self.assertTrue(G.picture_ends_whole(jpeg_header(8, 8) + b"scan\xff\xd9\x00\x00"))
        self.assertFalse(G.picture_ends_whole(jpeg_header(8, 8) + b"scan"))
        self.assertFalse(G.picture_ends_whole(b"<html>"))

    def test_the_limits_are_the_ones_a_scene_file_and_memory_can_hold(self):
        self.assertEqual(G.MAX_TEXTURE_SIDE, 16384)
        self.assertEqual(G.MAX_TEXTURE_PIXELS_TOTAL, 64 * 4096 * 4096)
        self.assertEqual(G.MAX_TEXTURE_BYTES_TOTAL, 768 * 1024 * 1024)


if __name__ == "__main__":
    unittest.main()
