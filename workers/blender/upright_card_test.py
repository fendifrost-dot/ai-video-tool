"""An upright card keeps his picture on its own rays, on a level camera and on one that tilts."""
import math
import unittest

from upright_card import TILTED_GRID, card_points, depth_at, point_at

W, H = 1080.0, 1920.0
CAM_6547 = dict(F=1564.45, CY=926.0, tilt=0.0)
CAM_6550 = dict(F=782.225, CY=960.0, tilt=-0.681)
CAM_STEEP = dict(F=1564.45, CY=960.0, tilt=13.9)          # the tilt in terrace_set2.py's own usage line
S = 2.2461


def trig(cam):
    t = math.radians(cam["tilt"])
    return math.cos(t), math.sin(t)


def flat(p, cT, sT):
    """A card point as (across, up) on the card's own plane."""
    return (p[0], p[1] * cT + p[2] * sT)


def weights(tri, q):
    (ax, ay), (bx, by), (cx, cy) = tri
    den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if abs(den) < 1e-18:
        return None
    wa = ((by - cy) * (q[0] - cx) + (cx - bx) * (q[1] - cy)) / den
    wb = ((cy - ay) * (q[0] - cx) + (ax - cx) * (q[1] - cy)) / den
    return wa, wb, 1.0 - wa - wb


def worst_bend(cam, rows, cols, samples=7):
    """How far, in picture pixels of the 1080x1920 frame, the picture Blender lays across the card's faces sits from
    its own ray. Each face is drawn as two triangles with the picture laid evenly across each; both ways of
    splitting a face are measured and the worse one is kept."""
    cT, sT = trig(cam)
    F, CY = cam["F"], cam["CY"]
    verts, faces, uvs = card_points(F, W / 2, CY, cT, sT, S, W, H, rows, cols)
    worst = 0.0
    for a in range(rows):
        row_bottom, row_top = H - H * a / rows, H - H * (a + 1) / rows
        for b in range(cols):
            face = faces[a * cols + b]
            col_left, col_right = W * b / cols, W * (b + 1) / cols
            for split in (((0, 1, 2), (0, 2, 3)), ((0, 1, 3), (1, 2, 3))):
                for i in range(samples):
                    for j in range(samples):
                        col = col_left + (col_right - col_left) * (i + 0.5) / samples
                        row = row_top + (row_bottom - row_top) * (j + 0.5) / samples
                        q = flat(point_at(col, row, F, W / 2, CY, cT, sT, S), cT, sT)
                        for tri in split:
                            w = weights([flat(verts[face[k]], cT, sT) for k in tri], q)
                            if w is None or min(w) < -1e-9:
                                continue
                            u = sum(w[n] * uvs[face[tri[n]]][0] for n in range(3))
                            v = sum(w[n] * uvs[face[tri[n]]][1] for n in range(3))
                            worst = max(worst, math.hypot(u * W - col, (1.0 - v) * H - row))
    return worst


class UprightCardTest(unittest.TestCase):
    def test_four_corners_are_exact_on_a_level_camera(self):
        self.assertLess(worst_bend(CAM_6547, 1, 1, samples=25), 1e-9)

    def test_four_corners_bend_the_picture_on_a_camera_that_tilts(self):
        # why the grid exists: under one degree of tilt already moves his middle by more than ten rows
        self.assertGreater(worst_bend(CAM_6550, 1, 1, samples=25), 10.0)
        self.assertGreater(worst_bend(CAM_STEEP, 1, 1, samples=25), 100.0)

    def test_the_grid_keeps_the_picture_on_its_rays_when_the_camera_tilts(self):
        rows, cols = TILTED_GRID
        self.assertLess(worst_bend(CAM_6550, rows, cols, samples=5), 0.002)
        self.assertLess(worst_bend(CAM_STEEP, rows, cols, samples=5), 0.02)
        self.assertLess(worst_bend(dict(F=782.225, CY=960.0, tilt=-30.0), rows, cols, samples=5), 0.2)

    def test_every_point_is_on_its_own_ray_and_the_card_stands_upright_at_its_distance(self):
        for cam in (CAM_6547, CAM_6550, CAM_STEEP):
            cT, sT = trig(cam)
            verts, _faces, uvs = card_points(cam["F"], W / 2, cam["CY"], cT, sT, S, W, H, 12, 4)
            for (x, y, z), (u, v) in zip(verts, uvs):
                col, row = u * W, (1.0 - v) * H
                d = -z
                self.assertAlmostEqual(x / d, (col - W / 2) / cam["F"], places=9)
                self.assertAlmostEqual(-y / d, (row - cam["CY"]) / cam["F"], places=9)
                # the horizontal distance from the lens: the same for every point of an upright card
                self.assertAlmostEqual(y * sT + d * cT, S, places=9)

    def test_one_face_is_the_four_corners_terrace_set2_builds(self):
        cam = CAM_6550
        cT, sT = trig(cam)
        F, CX, CY = cam["F"], W / 2, cam["CY"]
        xl, xr, yt, yb = (0 - CX) / F, (W - CX) / F, (0 - CY) / F, (H - CY) / F
        dt, db = S / max(cT - yt * sT, 0.05), S / max(cT - yb * sT, 0.05)
        script = [(xl * db, -yb * db, -db), (xr * db, -yb * db, -db), (xr * dt, -yt * dt, -dt), (xl * dt, -yt * dt, -dt)]
        verts, faces, uvs = card_points(F, CX, CY, cT, sT, S, W, H, 1, 1)
        self.assertEqual(len(faces), 1)
        for got, want in zip([verts[i] for i in faces[0]], script):
            for g, w_ in zip(got, want):
                self.assertAlmostEqual(g, w_, places=12)
        self.assertEqual([uvs[i] for i in faces[0]], [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)])
        self.assertAlmostEqual(depth_at(CY, F, CY, cT, sT, S), S / cT, places=12)


if __name__ == "__main__":
    unittest.main()
