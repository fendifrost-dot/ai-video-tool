"""The soft outline keeps the cut where it was, leaves the inside opaque, and gives the band a distance."""
import unittest

import numpy as np

import soft_edge as S


def stairs(h=80, w=120):
    """A diagonal cut: the worst staircase an on/off mask makes."""
    yy, xx = np.mgrid[0:h, 0:w]
    return yy > 20 + xx * 0.37


class SoftEdgeTest(unittest.TestCase):
    def test_the_outline_does_not_move(self):
        mask = stairs()
        alpha = S.blur(mask, 1.0)
        # as much alpha is added outside the cut as is taken away inside it
        self.assertAlmostEqual(float(alpha.sum()), float(mask.sum()), delta=mask.shape[1] * 0.6)
        self.assertTrue(((alpha > 0.5) == mask).mean() > 0.995)

    def test_the_staircase_becomes_a_slope(self):
        mask = stairs()
        alpha = S.blur(mask, 1.0)
        hard = np.abs(np.diff(mask.astype(np.float32), axis=0)).max()
        soft = np.abs(np.diff(alpha, axis=0)).max()
        self.assertEqual(hard, 1.0)
        self.assertLess(soft, 0.5)

    def test_a_mask_that_runs_off_the_picture_stays_solid_at_the_frame(self):
        mask = np.zeros((40, 40), bool)
        mask[20:, :] = True
        alpha = S.blur(mask, 1.5)
        self.assertTrue((alpha[-1, :] == 1.0).all())
        self.assertTrue((alpha[30:, 0] > 0.999).all())

    def test_solid_is_inside_the_mask_and_reach_covers_every_soft_pixel(self):
        mask = stairs()
        depth = np.where(mask, 5.0, 400.0).astype(np.float32)
        for step in (1, 2):
            alpha, solid, reach, _ = S.plan(mask, depth, 1.0, step)
            self.assertTrue((solid <= mask).all())
            self.assertTrue((alpha[solid] >= S.SOLID).all())
            self.assertTrue(reach[alpha > S.CLEAR].all())
            self.assertTrue(reach[solid].all())
            # every pixel with any alpha is inside a mesh cell: all four corners of its cell are in reach
            ys = np.arange(0, mask.shape[0], step)
            xs = np.arange(0, mask.shape[1], step)
            corner = reach[np.ix_(ys, xs)]
            cell = corner[:-1, :-1] & corner[1:, :-1] & corner[1:, 1:] & corner[:-1, 1:]
            covered = np.zeros_like(mask)
            for j in range(cell.shape[0]):
                for i in range(cell.shape[1]):
                    if cell[j, i]:
                        covered[ys[j]:ys[j + 1] + 1, xs[i]:xs[i + 1] + 1] = True
            inner = np.zeros_like(mask)
            inner[:ys[-1] + 1, :xs[-1] + 1] = True
            self.assertTrue(covered[(alpha > S.CLEAR) & inner].all(), f"step {step}")

    def test_the_band_stands_at_the_nearest_thing_inside(self):
        mask = np.zeros((30, 30), bool)
        mask[15:, :] = True
        depth = np.full((30, 30), 400.0, np.float32)
        depth[15:, :15] = 4.0
        depth[15:, 15:] = 9.0
        _, _, reach, out = S.plan(mask, depth, 1.0, 1)
        self.assertTrue(np.array_equal(out[mask], depth[mask]))
        self.assertEqual(float(out[12, 3]), 4.0)
        self.assertEqual(float(out[12, 26]), 9.0)
        self.assertEqual(float(out[13, 15]), 4.0)  # where two things meet, the nearer one wins
        self.assertTrue((out[reach] < 400.0).all())
        self.assertEqual(float(out[0, 0]), 400.0)  # far outside the band nothing changes

    def test_no_cell_is_dropped_or_drawn_twice(self):
        # the set's rule (terrace_set2.py grid_mesh): a cell is drawn when all four corners are in its mask; the band
        # leaves out the cells whose four corners are all in `solid`
        mask = stairs() | (np.mgrid[0:80, 0:120][1] % 17 == 3)  # with thin uprights, as flag poles are
        depth = np.where(mask, 5.0, 400.0).astype(np.float32)
        for sigma, step in ((0.5, 1), (1.0, 1), (1.0, 2), (6.0, 2), (2.0, 3)):
            _, solid, reach, _ = S.plan(mask, depth, sigma, step)
            ys = np.arange(0, mask.shape[0], step)
            xs = np.arange(0, mask.shape[1], step)
            four = lambda m: (lambda c: c[:-1, :-1] & c[1:, :-1] & c[1:, 1:] & c[:-1, 1:])(m[np.ix_(ys, xs)])
            opaque, band, old = four(solid), four(reach) & ~four(solid), four(mask)
            self.assertFalse((opaque & band).any())
            self.assertTrue((opaque | band)[old].all(), f"a hard-cut cell is drawn by neither mesh at {sigma}, {step}")

    def test_thin_things_fade_and_the_readme_says_by_how_much(self):
        line = np.zeros((21, 21), bool)
        line[:, 10] = True
        self.assertAlmostEqual(float(S.blur(line, 1.0)[10, 10]), 0.40, delta=0.02)
        bar = np.zeros((21, 21), bool)
        bar[:, 9:12] = True
        self.assertAlmostEqual(float(S.blur(bar, 1.0)[10, 10]), 0.87, delta=0.02)

    def test_grow(self):
        m = np.zeros((9, 9), bool)
        m[4, 4] = True
        self.assertEqual(int(S.grow(m, 0).sum()), 1)
        self.assertEqual(int(S.grow(m, 2).sum()), 25)


if __name__ == "__main__":
    unittest.main()
