"""The set's outline, drawn soft. numpy only, so it runs inside Blender and in a plain test. $0.

terrace_set2.py cuts the terrace out of the still with an on/off mask on the still's own grid. That cut is exact while
the camera rests, and it is a staircase one still pixel tall. At a 2x lens zoom in 4K each step is about 3 px (Meditate
T1, 9 Dec 2026, Fendi: "pixelation above my head"). `plan` turns the on/off mask into what the set needs to draw the
outline soft: the blurred mask (the band's alpha), the cells that stay opaque, the cells the band covers, and a distance
for the band's points that lie outside the mask.

Nothing here knows about a shot. The amount is the caller's number, and 0 is never passed in: the caller keeps the hard
cut then.
"""
import math

import numpy as np

SOLID = 0.999  # at or above this the blurred mask counts as fully inside
CLEAR = 0.002  # at or below this it counts as fully outside


def blur(mask, sigma):
    """A Gaussian blur of a 0/1 picture, sigma in pixels. The picture's own border is carried outward, so a mask that
    runs off the picture stays solid there and gets no soft edge along the frame."""
    out = np.asarray(mask, np.float32)
    radius = max(1, int(math.ceil(3.0 * float(sigma))))
    taps = np.exp(-0.5 * (np.arange(-radius, radius + 1) / float(sigma)) ** 2)
    taps = (taps / taps.sum()).astype(np.float32)
    for axis in (0, 1):
        pad = [(radius, radius) if a == axis else (0, 0) for a in (0, 1)]
        wide = np.pad(out, pad, mode="edge")
        size = out.shape[axis]
        acc = np.zeros_like(out)
        for i, w in enumerate(taps):
            acc += w * (wide[i:i + size, :] if axis == 0 else wide[:, i:i + size])
        out = acc
    return np.clip(out, 0.0, 1.0)


def _neighbours(a, fill):
    p = np.pad(a, 1, constant_values=fill)
    h, w = a.shape
    return [p[1 + dy:1 + dy + h, 1 + dx:1 + dx + w] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if (dy, dx) != (0, 0)]


def grow(mask, n):
    """The mask grown by n pixels in every direction (a square)."""
    out = np.asarray(mask, bool).copy()
    for _ in range(int(n)):
        out = out | np.logical_or.reduce(_neighbours(out, False))
    return out


def carry_out(depth, mask, n):
    """Distances for the pixels up to n outside the mask: each takes the nearest distance among its neighbours that
    already have one, so the band continues the thing it outlines and the nearer thing wins. Inside the mask the
    distances are returned as they came. Pixels farther out than n keep the far value they had."""
    d = np.where(mask, depth, np.inf).astype(np.float32)
    known = np.asarray(mask, bool).copy()
    for _ in range(int(n)):
        near = np.minimum.reduce(_neighbours(d, np.inf))
        new = ~known & np.isfinite(near)
        if not new.any():
            break
        d[new] = near[new]
        known |= new
    return np.where(known, d, depth).astype(np.float32)


def plan(mask, depth, sigma, step=1):
    """(alpha, solid, reach, depth_out) for a soft outline `sigma` still pixels wide on a mesh of `step` pixels.

    alpha     the blurred mask, 0 to 1: the band's alpha. Half of it lies each side of the old cut, so the outline
              does not move.
    solid     pixels a cell may use and stay opaque: fully inside, with a margin of the mesh step, and inside the mask.
    reach     pixels the band's cells may use: everywhere the alpha is above nothing, plus the mesh step.
    depth_out the caller's distances, carried outward over the part of `reach` that lies outside the mask.
    """
    mask = np.asarray(mask, bool)
    step = max(1, int(step))
    alpha = blur(mask, sigma)
    solid = mask & ~grow(alpha < SOLID, step - 1)
    reach = grow(alpha > CLEAR, step)
    out = carry_out(np.asarray(depth, np.float32), mask, int(math.ceil(3.0 * float(sigma))) + 2 * step + 2)
    return alpha, solid, reach, out
