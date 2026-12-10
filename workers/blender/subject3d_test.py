"""The relief maths on drawn shapes. numpy and OpenCV only; no model, no footage.

Run: cd workers/blender && python -m unittest subject3d_test
(pytest collects the same functions; neither CI nor the Studio's venv has pytest, so nothing here needs it.)
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import subject3d as S  # noqa: E402


def seated_front(h=640, w=360):
    """A head on a body on wide legs, seen from the front."""
    m = np.zeros((h, w), bool)
    yy, xx = np.mgrid[0:h, 0:w]
    m |= (xx - 180) ** 2 + (yy - 330) ** 2 < 22 ** 2          # head
    m |= (abs(xx - 180) < 50) & (yy > 345) & (yy < 470)        # body
    m |= (abs(xx - 180) < 95) & (yy >= 470) & (yy < 520)       # crossed legs
    return m


def seated_side(h=640, w=360, left=True):
    """The same man from his side: the legs reach forward of the body."""
    m = np.zeros((h, w), bool)
    yy, xx = np.mgrid[0:h, 0:w]
    m |= (xx - 200) ** 2 + (yy - 330) ** 2 < 24 ** 2
    m |= (abs(xx - 210) < 30) & (yy > 345) & (yy < 470)
    m |= (xx > 110) & (xx < 240) & (yy >= 470) & (yy < 520)    # legs forward (to the left)
    return m if left else m[:, ::-1]


def test_side_profile_reads_the_legs_forward_whichever_way_he_faces():
    for left in (True, False):
        p = S.side_profile(seated_side(left=left))
        assert p["faces_left"] is left
        chest, legs = p["front"][int(0.4 * 95)], p["front"][int(0.9 * 95)]
        assert legs == 0.0                      # the shins are the zero
        assert -0.6 < chest < -0.3              # the chest is well behind them, in fractions of his height
        assert np.all(p["front"] >= p["back"])


def test_the_front_edge_holds_below_the_shins():
    m = seated_side()
    m[520:560, 250:262] = True                  # a scrap of hem hanging low at the back
    p = S.side_profile(m)
    assert p["front"][-1] == 0.0 and p["front"][-1] >= p["front"][int(0.5 * 95)]


def test_relief_is_behind_the_card_round_and_nearest_at_the_legs():
    front = seated_front()
    z = S.relief(front, front, S.side_profile(seated_side()), person_height_m=0.9, setback_m=0.08)
    assert z.shape == front.shape and np.isfinite(z).all()
    assert z[front].max() <= 0.0                # nothing in front of the card
    assert z[500, 180] > z[400, 180] + 0.15     # his legs are nearer than his chest
    assert z[400, 180] > z[400, 135] + 0.02     # the middle of his chest is nearer than its edge
    assert abs(z[500, 180] + 0.08) < 0.05       # the shins sit about the setback behind the card


def test_what_he_sits_on_comes_forward_to_the_card():
    person = seated_front()
    outline = person.copy()
    outline[520:560, 70:290] = True             # a cushion under him
    z = S.relief(outline, person, S.side_profile(seated_side()), 0.9)
    assert z[555, 180] > z[515, 180] and abs(z[555, 180]) < 0.03


def test_a_view_short_of_side_on_has_his_width_taken_out():
    front = S.front_sections(seated_front())
    square = S.side_profile(seated_side(), 90.0, front["half"])
    turned = S.side_profile(seated_side(), 60.0, front["half"])
    assert np.all(turned["front"] - turned["back"] >= 0)
    assert np.mean(turned["front"] - turned["back"]) != np.mean(square["front"] - square["back"])


def test_a_part_turned_view_keeps_his_thickness():
    # at 55 degrees the old box rule left his chest with none (the first build through AVT, 9 Dec 2026)
    front = S.front_sections(seated_front())
    turned = S.side_profile(seated_side(), 55.0, front["half"])
    a, z = int(S.TORSO[0] * S.N_HEIGHTS), int(S.TORSO[1] * S.N_HEIGHTS)
    assert np.median((turned["front"] - turned["back"])[a:z]) > 0.05


def test_the_angle_of_a_side_view_is_read_off_his_outline():
    front = S.front_sections(seated_front())
    true = S.side_profile(seated_side())
    a, z = int(S.TORSO[0] * S.N_HEIGHTS), int(S.TORSO[1] * S.N_HEIGHTS)
    deep = (true["front"] - true["back"])
    wide = 2.0 * front["half"]
    for angle in (60.0, 75.0):
        s_, c_ = np.sin(np.radians(angle)), np.cos(np.radians(angle))
        seen = np.sqrt((deep * s_) ** 2 + (wide * c_) ** 2)
        mid = (true["front"] + true["back"]) / 2
        other = {"front": mid + seen / 2, "back": mid - seen / 2}
        assert S.torso_reach(other) >= S.torso_reach(true) or not (wide[a:z] > deep[a:z]).any()
        got = S.angle_from_outline(other, true, front["half"])
        assert got is None or abs(got - angle) < 3.0
    assert S.angle_from_outline(true, true, front["half"]) in (None, 90.0)


def test_a_take_where_he_runs_off_the_frame_is_seen():
    whole = seated_side()
    assert not S.cut_by_frame(whole)
    ys, xs = np.where(whole)
    assert S.cut_by_frame(whole[:, xs.min() + 12:])
    assert S.cut_by_frame(whole[:, : xs.max() - 12])
    assert not S.cut_by_frame(np.zeros((40, 40), bool))


def test_median_profile_ignores_one_gesture():
    a = S.side_profile(seated_side())
    b = {"front": a["front"] + 0.3, "back": a["back"]}
    mid = S.median_profile([a, a, b])
    assert np.allclose(mid["front"], a["front"])


def test_his_head_is_one_flat_plane_and_his_body_keeps_its_depth():
    front = seated_front()
    profile = S.side_profile(seated_side())
    top, bottom, _l, _r = S.rows_of(front)
    h = bottom - top + 1
    round_z = S.relief(front, front, profile, person_height_m=0.9, setback_m=0.08)
    flat_z = S.relief(front, front, profile, person_height_m=0.9, setback_m=0.08, head_until=0.25, head_blend=0.08)
    head = slice(0, top + int(0.25 * h))
    # rounded, his head bows by centimetres; held flat it does not bow at all, across its width or down its height
    assert np.ptp(round_z[top:head.stop][front[top:head.stop]]) > 0.02
    assert np.ptp(flat_z[head]) < 1e-5
    assert -0.6 < float(flat_z[top, 0]) < -0.08          # behind the card, at his face's own distance
    # below the blend his body is untouched
    below = top + int((0.25 + 0.08) * h) + 2
    assert np.allclose(flat_z[below:], round_z[below:])
    # and the plane eases into it with no crease: no row jumps more than the rounded surface already does
    step = np.abs(np.diff(flat_z, axis=0)).max()
    assert step <= max(np.abs(np.diff(round_z, axis=0)).max(), 0.02) + 1e-6


def test_the_head_ends_at_the_lowest_face_skin_and_never_at_his_hands():
    import subject3d_relief as R
    cls = np.zeros((200, 100), np.uint8)
    cls[20:180, 30:70] = 4                               # clothes, his whole height
    cls[20:60, 40:60] = S.FACE_SKIN                      # face down to a quarter of him
    cls[120:130, 45:55] = S.FACE_SKIN                    # a hand misread as face, far below
    got = R.head_until([cls], 20, 179)
    assert abs(got - (39 / 160 + R.HEAD_MARGIN)) < 0.01
    assert R.head_until([np.where(cls == S.FACE_SKIN, 4, cls).astype(np.uint8)], 20, 179) is None
    # a smaller patch of face skin between his chin and 45 % of him (a hand by his chest) is not his chin either
    near = cls.copy()
    near[120:130, 45:55] = 4
    near[78:84, 44:56] = S.FACE_SKIN
    assert abs(R.head_until([cls, near], 20, 179) - got) < 1e-9


def test_a_long_ease_under_a_low_head_still_ends_above_what_he_sits_on():
    # the relief step caps the ease at 0.9 minus the head; at that cap the cushion edge still lands on the card
    person = seated_front()
    outline = person.copy()
    top, bottom, left, right = S.rows_of(person)
    outline[bottom:bottom + 20, int(np.nanmin(left)):int(np.nanmax(right))] = True
    profile = S.side_profile(seated_side())
    plain = S.relief(outline, person, profile, 0.9)
    held = S.relief(outline, person, profile, 0.9, head_until=0.6, head_blend=0.3)
    assert np.allclose(held[bottom + 1:], plain[bottom + 1:], atol=1e-6)


def test_gain_zero_leaves_the_picture_alone():
    front = seated_front()
    z = S.relief(front, front, S.side_profile(seated_side()), 0.9)
    pic = np.dstack([front * 200] * 3).astype(np.uint8)
    same = S.warp_preview(pic, z, 800.0, 2.2, gain=0.0)
    moved = S.warp_preview(pic, z, 800.0, 2.2, rise=0.3, gain=1.0)
    assert np.abs(same.astype(int) - pic.astype(int)).max() <= 1
    assert np.abs(moved.astype(int) - pic.astype(int)).max() > 50


def test_helpers_refuse_an_empty_mask():
    try:
        S.rows_of(np.zeros((10, 10), bool))
    except ValueError:
        return
    raise AssertionError("an empty mask was not refused")


def test_his_height_on_a_level_camera_is_the_old_sum_and_follows_the_focal():
    # rows x distance / focal: the number the relief step has always used on camera 6547
    assert S.card_height_m(300, 499, 3.0, 2.2461, 1564.45) == (499 - 300 + 1) * 3.0 * 2.2461 / 1564.45
    assert S.card_height_m(300, 499, 3.0, 2.2461, 1564.45, 0.0, 926.0) == S.card_height_m(300, 499, 3.0, 2.2461, 1564.45)
    # the same rows through take 6550's wider lens are twice the height
    assert np.isclose(S.card_height_m(300, 499, 3.0, 2.2461, 782.225), 2 * S.card_height_m(300, 499, 3.0, 2.2461, 1564.45))


def _row_of(drop, focal, prow, tilt, s):
    """The picture row of a card point `drop` metres below the lens, on a card upright s metres away."""
    t = np.radians(tilt)
    return prow + focal * (drop * np.cos(t) - s * np.sin(t)) / (s * np.cos(t) + drop * np.sin(t))


def test_his_height_on_a_camera_that_tilts_is_measured_on_his_upright_card():
    focal, prow, s = 782.225, 960.0, 2.2461
    for tilt in (-0.681, 13.9, -20.0):
        top_row, bottom_row = _row_of(-0.55, focal, prow, tilt, s), _row_of(0.35, focal, prow, tilt, s)
        assert np.isclose(s * S.card_drop(top_row, focal, prow, tilt), -0.55)
        assert np.isclose(s * S.card_drop(bottom_row, focal, prow, tilt), 0.35)
        # card_height_m reads whole rows, top to bottom inclusive; here one frame row per picture row
        got = S.card_height_m(int(round(top_row)), int(round(bottom_row)) - 1, 1.0, s, focal, tilt, prow)
        assert abs(got - 0.9) < 0.01
    # on a steep camera the level sum is plainly wrong
    top_row, bottom_row = _row_of(-0.55, focal, prow, 13.9, s), _row_of(0.35, focal, prow, 13.9, s)
    level = S.card_height_m(int(round(top_row)), int(round(bottom_row)) - 1, 1.0, s, focal)
    assert abs(level - 0.9) > 0.03


def test_on_a_tilted_camera_his_depth_is_laid_by_where_each_row_meets_his_card():
    front = seated_front()
    profile = S.side_profile(seated_side())
    top, bottom, _l, _r = S.rows_of(front)
    level = S.relief(front, front, profile, person_height_m=0.9, setback_m=0.08, smooth=0.002)
    # a level camera's rows are evenly spaced down his card: saying so changes nothing
    even = S.card_drop((np.arange(front.shape[0]) + 0.5) * 3.0, 1564.45, 960.0, 0.0)
    assert np.allclose(S.relief(front, front, profile, 0.9, setback_m=0.08, smooth=0.002, row_drop=even), level, atol=1e-6)
    # a steep camera's rows are not: the same row is another height of him, so his depth there changes
    steep = S.card_drop((np.arange(front.shape[0]) + 0.5) * 3.0, 1564.45, 960.0, 25.0)
    tilted = S.relief(front, front, profile, 0.9, setback_m=0.08, smooth=0.002, row_drop=steep)
    share_rows = (np.arange(front.shape[0]) - top) / float(bottom - top)
    share_card = (steep - steep[top]) / (steep[bottom] - steep[top])
    assert np.abs(share_card - share_rows)[top:bottom + 1].max() > 0.03
    assert np.abs(tilted - level)[front].max() > 0.005
    # his head and his feet are the same heights of him either way
    assert np.isclose(share_card[top], 0.0) and np.isclose(share_card[bottom], 1.0)


def load_tests(loader, tests, pattern):
    """`python -m unittest subject3d_test` runs every test_ function in this file, one case each."""
    import unittest
    suite = unittest.TestSuite()
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            suite.addTest(unittest.FunctionTestCase(fn))
    return suite
