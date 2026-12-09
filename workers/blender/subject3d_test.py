"""The relief maths on drawn shapes. numpy and OpenCV only; no model, no footage.

Run: python -m pytest workers/blender/subject3d_test.py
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


def test_median_profile_ignores_one_gesture():
    a = S.side_profile(seated_side())
    b = {"front": a["front"] + 0.3, "back": a["back"]}
    mid = S.median_profile([a, a, b])
    assert np.allclose(mid["front"], a["front"])


def test_gain_zero_leaves_the_picture_alone():
    front = seated_front()
    z = S.relief(front, front, S.side_profile(seated_side()), 0.9)
    pic = np.dstack([front * 200] * 3).astype(np.uint8)
    same = S.warp_preview(pic, z, 800.0, 2.2, gain=0.0)
    moved = S.warp_preview(pic, z, 800.0, 2.2, rise=0.3, gain=1.0)
    assert np.abs(same.astype(int) - pic.astype(int)).max() <= 1
    assert np.abs(moved.astype(int) - pic.astype(int)).max() > 50


def test_helpers_refuse_an_empty_mask():
    import pytest
    with pytest.raises(ValueError):
        S.rows_of(np.zeros((10, 10), bool))
