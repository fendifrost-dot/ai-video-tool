"""The maths of a built set. No bpy. Plain Python, numpy only where a picture is counted.

A built set is a film set modelled as real geometry from a plan (workers/blender/README.md, "A built
set"). set_build.py turns the plan into Blender objects; everything that can be worked out without
Blender is here, so it is proven by set_geometry_test.py on any machine:

  lathe_mesh        a profile of (radius, height) points turned about Z: balusters, finials, tiers
  box_mesh          a box standing on its base, its top edges cut back when a bevel is given
  cylinder_mesh     a cylinder or a cone standing on its base
  sphere_mesh       a ball about its centre
  extrude_mesh      a footprint raised to a height: walls, slabs, steps
  flagstone_layout  a convex floor filled with flags in courses, a joint between every two; with
                    `irregular` they are hand-laid worn stones: no rectangles, some five-sided
  slab_mesh         one flag: a prism with its top edge cut back
  worn_slab_mesh    one worn stone: its top edge rolled over, its top a little tilted
  repeat_positions  points along a line, by count or by spacing
  catenary_points   a line that sags between two points
  pennants_along    where the small flags hang on that line
  terrain_mesh      far mountains: a heightfield over an arc of directions
  orbit_positions   a camera's places round a centre
  camera_rotation   the camera's axes from a heading and a tilt, or from a point it looks at
  void_stats        how much of a rendered frame saw no object and no sky

Units are metres. Z is up. A mesh is (verts, faces): verts a list of (x, y, z), faces a list of
index tuples wound so the normal points out.

A heading is in degrees about Z. Heading 0 looks toward -Y, and a positive heading turns the view
toward +X (terrace_set2.py's pan). A tilt is in degrees and positive looks down (--tilt-cam).
A direction for the sun or a mountain arc is the usual angle of a map: 0 is +X, 90 is +Y.
"""
import hashlib
import math
import random

VERSION = 1

# The same limits setPlan.mjs holds. A plan past them is refused before anything is built.
MAX_OBJECTS = 600            # nodes written in the plan, groups and children counted
MAX_INSTANCES = 6000         # objects after every repeat is laid out
MAX_FLAGS = 40000            # flags in one paving: the most its layout can lay, counted over the box its region fills
MAX_FLAGS_TOTAL = 60000      # flags in the whole plan, repeats counted
MAX_PROFILE_POINTS = 64
MAX_FOOTPRINT_POINTS = 256
MAX_SEGMENTS = 64
MAX_TERRAIN_CELLS = 40000
MAX_TERRAIN_CELLS_TOTAL = 200000
MAX_DEPTH = 6
IRREGULAR_FLAG_WEIGHT = 4    # an irregular flag counts as this many toward MAX_FLAGS and MAX_FLAGS_TOTAL:
                             # it has up to 3.3 times the points of a bevelled one (32 to 40 against 12)
IRREGULAR_TILT = 0.004       # metres an irregular flag's tilted top rises or falls from its own middle, at irregular 1
IRREGULAR_MAX_JITTER = 0.02  # the most height_jitter an irregular paving takes: it is a floor to stand on
MAX_TEXTURE_SIDE = 16384                         # a texture picture's longer side, in pixels
MAX_TEXTURE_PIXELS_TOTAL = 64 * 4096 * 4096      # one build's pictures together, each use counted
MAX_TEXTURE_BYTES_TOTAL = 768 * 1024 * 1024      # one build's texture files together, as packed into set.blend

KINDS = ("box", "cylinder", "sphere", "lathe", "extrude", "paving", "repeat", "flagline", "terrain", "mesh", "group")


def picture_shift(name):
    """Where one object's texture picture starts: a part of one repeat on each of the three axes, each 0 up to 1,
    worked out from the object's name. The same name gives the same start in every build, so nothing swims, and
    two objects never start alike because they stand a whole number of repeats apart."""
    digest = hashlib.sha256(str(name).encode("utf-8")).digest()
    return tuple(int.from_bytes(digest[4 * i:4 * i + 4], "big") / 4294967296.0 for i in range(3))


def picture_ends_whole(data):
    """Whether a picture file ends the way a whole one does: a JPEG with its end marker, a PNG with its last
    chunk. A file cut short in a download ends in neither. Used where no decoder is at hand to read every row."""
    if data[:8] == PNG_MAGIC:
        return data.endswith(b"\x00\x00\x00\x00IEND\xaeB`\x82")
    if data[:3] == b"\xff\xd8\xff":
        return data.rstrip(b"\x00").endswith(b"\xff\xd9")
    return False


PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


JPEG_MAGIC = b"\xff\xd8\xff"


def picture_header(data):
    """(width, height, bits a channel) as a PNG's first chunk (IHDR) or a JPEG's frame header (SOF) declares
    them, read from the file's first bytes with nothing decoded. None when the bytes are neither or the header
    cannot be read. The same reading as setBuild.mjs pictureSize.

    A JPEG is walked strictly: before its frame header only a table, an application block or a comment may
    stand, each a marker with its length. FF 00, a reserved code, a restart, a second start, a byte that is not
    FF where a marker belongs or a length past the file's end make it unreadable. Those are the places where a
    reader that steps by lengths and one that hunts for the next marker (Blender's) find different frame
    headers: a file could say 16 by 16 here and open as 17000 by 64 there."""
    if data[:8] == PNG_MAGIC:
        if len(data) < 29 or data[8:12] != b"\x00\x00\x00\x0d" or data[12:16] != b"IHDR" or data[24] not in (1, 2, 4, 8, 16):
            return None
        return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big"), data[24]
    if data[:3] == JPEG_MAGIC:
        at = 2
        while at + 4 <= len(data) and data[at] == 0xFF:
            code = data[at + 1]
            if code == 0xFF:
                at += 1
                continue
            frame = 0xC0 <= code <= 0xCF and code not in (0xC4, 0xC8, 0xCC)
            before = code in (0xC4, 0xCC, 0xDB, 0xDD, 0xFE) or 0xE0 <= code <= 0xEF
            if not frame and not before:
                return None
            length = int.from_bytes(data[at + 2:at + 4], "big")
            if length < 2 or at + 2 + length > len(data):
                return None
            if frame:
                if length < 8:
                    return None
                return int.from_bytes(data[at + 7:at + 9], "big"), int.from_bytes(data[at + 5:at + 7], "big"), data[at + 4]
            at += 2 + length
    return None


def picture_size(data):
    """(width, height) as the file's header declares it, or None (picture_header)."""
    header = picture_header(data)
    return None if header is None else header[:2]


def pixel_weight(deep):
    """How many times a picture's pixels count toward what one build holds in memory: 4 when it has more than
    8 bits a channel. Blender opens such a picture as floats, 16 bytes a pixel where an 8-bit one takes 4."""
    return 4 if deep else 1


def picture_weight(data):
    """pixel_weight as the file's header declares it (a PNG of 16 bits a channel), before anything is opened."""
    header = picture_header(data)
    return pixel_weight(header is not None and header[2] > 8)


# ---- small vector helpers -------------------------------------------------------------------

def _sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def _norm(a):
    n = math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
    if n < 1e-12:
        raise ValueError("a direction has no length")
    return (a[0] / n, a[1] / n, a[2] / n)


def polygon_area(points):
    """Signed area of a flat outline: positive when it runs anticlockwise seen from above."""
    total = 0.0
    for i, (x0, y0) in enumerate(points):
        x1, y1 = points[(i + 1) % len(points)]
        total += x0 * y1 - x1 * y0
    return total / 2.0


def is_convex(points, eps=1e-9):
    """True when the outline never turns back on itself. Points in a straight line are allowed."""
    sign = 0
    n = len(points)
    for i in range(n):
        ax, ay = points[i]
        bx, by = points[(i + 1) % n]
        cx, cy = points[(i + 2) % n]
        turn = (bx - ax) * (cy - by) - (by - ay) * (cx - bx)
        if abs(turn) <= eps:
            continue
        s = 1 if turn > 0 else -1
        if sign == 0:
            sign = s
        elif s != sign:
            return False
    return sign != 0


def anticlockwise(points):
    pts = [(float(x), float(y)) for x, y in points]
    return pts if polygon_area(pts) > 0 else pts[::-1]


def srgb_to_linear(value):
    """One colour channel as a screen shows it (0 to 1), as light."""
    v = min(1.0, max(0.0, float(value)))
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


# ---- primitive meshes -----------------------------------------------------------------------

def lathe_mesh(profile, segments=24):
    """A profile of (radius, height) points turned about Z.

    The profile runs from the bottom to the top. A point with radius 0 is a single vertex on the
    axis. An open end (radius above 0) is closed with a flat cap so the solid has no hole.
    """
    pts = [(float(r), float(h)) for r, h in profile]
    if len(pts) < 2:
        raise ValueError("a lathe profile needs at least two points")
    if any(r < 0 for r, _ in pts):
        raise ValueError("a lathe radius cannot be below 0")
    if all(r <= 0 for r, _ in pts):
        raise ValueError("a lathe profile needs a radius above 0 somewhere")
    n = int(segments)
    if n < 3:
        raise ValueError("a lathe needs at least 3 segments")
    # close an open end with a point on the axis
    if pts[0][0] > 0:
        pts.insert(0, (0.0, pts[0][1]))
    if pts[-1][0] > 0:
        pts.append((0.0, pts[-1][1]))
    verts, rings = [], []
    for r, h in pts:
        if r <= 0:
            rings.append([len(verts)])
            verts.append((0.0, 0.0, h))
        else:
            start = len(verts)
            for k in range(n):
                a = 2.0 * math.pi * k / n
                verts.append((r * math.cos(a), r * math.sin(a), h))
            rings.append(list(range(start, start + n)))
    faces = []
    for lower, upper in zip(rings, rings[1:]):
        if len(lower) == 1 and len(upper) == 1:
            continue
        for k in range(n):
            j = (k + 1) % n
            if len(lower) == 1:
                faces.append((lower[0], upper[j], upper[k]))
            elif len(upper) == 1:
                faces.append((lower[k], lower[j], upper[0]))
            else:
                faces.append((lower[k], lower[j], upper[j], upper[k]))
    return verts, faces


def cylinder_mesh(radius, height, segments=24, radius_top=None):
    """A cylinder standing on its base at Z 0. radius_top makes it a cone or a taper."""
    top = float(radius if radius_top is None else radius_top)
    return lathe_mesh([(float(radius), 0.0), (top, float(height))], segments)


def sphere_mesh(radius, segments=24):
    """A ball about its centre."""
    r = float(radius)
    rings = max(3, int(segments) // 2)
    profile = [(r * math.sin(math.pi * i / rings), -r * math.cos(math.pi * i / rings)) for i in range(rings + 1)]
    profile[0] = (0.0, -r)
    profile[-1] = (0.0, r)
    return lathe_mesh(profile, segments)


def _inset_convex(points, distance):
    """A convex outline moved in by `distance` on every side, or None when nothing is left."""
    pts = anticlockwise(points)
    n = len(pts)
    lines = []
    for i in range(n):
        ax, ay = pts[i]
        bx, by = pts[(i + 1) % n]
        dx, dy = bx - ax, by - ay
        length = math.hypot(dx, dy)
        if length < 1e-9:
            continue
        nx, ny = -dy / length, dx / length      # inward for an anticlockwise outline
        lines.append((ax + nx * distance, ay + ny * distance, dx, dy))
    if len(lines) < 3:
        return None
    out = []
    m = len(lines)
    for i in range(m):
        x1, y1, dx1, dy1 = lines[i - 1]
        x2, y2, dx2, dy2 = lines[i]
        det = dx1 * dy2 - dy1 * dx2
        if abs(det) < 1e-9:
            out.append((x2, y2))
            continue
        t = ((x2 - x1) * dy2 - (y2 - y1) * dx2) / det
        out.append((x1 + dx1 * t, y1 + dy1 * t))
    if polygon_area(out) <= 1e-9 or not is_convex(out):
        return None
    # moved in too far, the sides cross over and the outline comes out the other way round
    if len(out) == n:
        for i in range(n):
            ax, ay = pts[i]
            bx, by = pts[(i + 1) % n]
            px, py = out[i]
            qx, qy = out[(i + 1) % n]
            if (bx - ax) * (qx - px) + (by - ay) * (qy - py) <= 0 and math.hypot(bx - ax, by - ay) > 1e-9:
                return None
    # every corner must still be inside the outline it came from
    for x, y in out:
        for i in range(n):
            ax, ay = pts[i]
            bx, by = pts[(i + 1) % n]
            if (bx - ax) * (y - ay) - (by - ay) * (x - ax) < -1e-9:
                return None
    return out


def slab_mesh(outline, z0, z1, bevel=0.0):
    """One flag or slab: a convex outline from z0 up to z1, its top edge cut back by `bevel`.

    With a bevel the top face is smaller than the outline by `bevel` on every side and the wall
    stops `bevel` short of the top, so the edge catches the light. A bevel too large for the slab
    is dropped and the slab keeps a square edge.
    """
    pts = anticlockwise(outline)
    n = len(pts)
    if n < 3:
        raise ValueError("a slab needs at least three corners")
    z0, z1 = float(z0), float(z1)
    if z1 <= z0:
        raise ValueError("a slab's top has to be above its base")
    b = max(0.0, float(bevel))
    top = _inset_convex(pts, b) if b > 0 and (z1 - z0) > b else None
    if top is not None and len(top) != n:
        top = None
    verts = [(x, y, z0) for x, y in pts]
    faces = [tuple(range(n - 1, -1, -1))]                      # the underside, facing down
    if top is None:
        verts += [(x, y, z1) for x, y in pts]
        for i in range(n):
            j = (i + 1) % n
            faces.append((i, j, n + j, n + i))
        faces.append(tuple(range(n, 2 * n)))
        return verts, faces
    verts += [(x, y, z1 - b) for x, y in pts]
    verts += [(x, y, z1) for x, y in top]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
        faces.append((n + i, n + j, 2 * n + j, 2 * n + i))
    faces.append(tuple(range(2 * n, 3 * n)))
    return verts, faces


def box_mesh(size, bevel=0.0):
    """A box centred on X and Y, standing on its base at Z 0."""
    sx, sy, sz = (float(v) for v in size)
    if min(sx, sy, sz) <= 0:
        raise ValueError("a box needs a size above 0 on every side")
    hx, hy = sx / 2.0, sy / 2.0
    return slab_mesh([(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)], 0.0, sz, bevel)


def extrude_mesh(footprint, height):
    """A footprint raised from Z 0 to `height`. The footprint may be concave; it may not cross itself."""
    pts = anticlockwise(footprint)
    n = len(pts)
    if n < 3:
        raise ValueError("a footprint needs at least three points")
    h = float(height)
    if h <= 0:
        raise ValueError("an extrude needs a height above 0")
    if abs(polygon_area(pts)) < 1e-9:
        raise ValueError("a footprint has no area")
    verts = [(x, y, 0.0) for x, y in pts] + [(x, y, h) for x, y in pts]
    faces = [tuple(range(n - 1, -1, -1))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    faces.append(tuple(range(n, 2 * n)))
    return verts, faces


# ---- paving ---------------------------------------------------------------------------------

def clip_convex(subject, clip):
    """The part of a convex outline that lies inside another convex outline (Sutherland-Hodgman)."""
    out = anticlockwise(subject)
    edges = anticlockwise(clip)
    for i in range(len(edges)):
        ax, ay = edges[i]
        bx, by = edges[(i + 1) % len(edges)]
        if not out:
            break
        source, out = out, []

        def side(p):
            return (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax)

        for k in range(len(source)):
            cur, prev = source[k], source[k - 1]
            sc, sp = side(cur), side(prev)
            if sc >= 0:
                if sp < 0:
                    t = sp / (sp - sc)
                    out.append((prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t))
                out.append(cur)
            elif sp >= 0:
                t = sp / (sp - sc)
                out.append((prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t))
    # drop points that repeat
    cleaned = []
    for p in out:
        if not cleaned or math.hypot(p[0] - cleaned[-1][0], p[1] - cleaned[-1][1]) > 1e-7:
            cleaned.append(p)
    if len(cleaned) > 1 and math.hypot(cleaned[0][0] - cleaned[-1][0], cleaned[0][1] - cleaned[-1][1]) <= 1e-7:
        cleaned.pop()
    return cleaned if len(cleaned) >= 3 else []


def paving_cells(region, flag_min, flag_max, angle=0.0):
    """The most flag places the layout walks: the region's box in the courses' own axes, cut into the smallest flags."""
    a = math.radians(float(angle))
    ca, sa = math.cos(a), math.sin(a)
    us = [x * ca + y * sa for x, y in region]
    vs = [-x * sa + y * ca for x, y in region]
    cols = (max(us) - min(us) + float(flag_max)) / float(flag_min) + 1
    rows = (max(vs) - min(vs) + float(flag_min)) / float(flag_min) + 1
    return cols * rows


def flagstone_layout(region, flag_min, flag_max, joint, seed=0, angle=0.0, min_area=None, irregular=0.0):
    """A convex floor filled with flags.

    The flags are laid in courses. Each course has its own depth and each flag its own length, both
    drawn between flag_min and flag_max, so no two courses line up. `joint` is the gap left between
    every two flags and round the edge of the floor. `angle` turns the courses, in degrees. A flag
    the edge of the floor cuts down to less than `min_area` is left out (the bed shows there).

    `irregular` (0 to 1) lays hand-laid worn stones in the same places (irregular_layout). At 0 the
    flags are the rectangles this always laid, point for point.

    Returns a list of outlines, each a list of (x, y), all inside the region.
    """
    pts = anticlockwise(region)
    if len(pts) < 3 or not is_convex(pts):
        raise ValueError("a paving region has to be a convex outline; split a floor that turns a corner into several pavings")
    lo, hi, gap = float(flag_min), float(flag_max), float(joint)
    if lo <= 0 or hi < lo:
        raise ValueError("a flag size needs a smallest side above 0 and a largest side no smaller")
    if gap < 0 or gap >= lo:
        raise ValueError("a joint has to be 0 or more, and narrower than the smallest flag")
    wear = float(irregular)
    if not 0.0 <= wear <= 1.0:
        raise ValueError("irregular has to be between 0 and 1")
    weight = IRREGULAR_FLAG_WEIGHT if wear > 0 else 1
    if not paving_cells(pts, lo, hi, angle) * weight <= MAX_FLAGS:
        if weight > 1:
            raise ValueError(f"this irregular paving could lay more than {MAX_FLAGS // weight} flags over the box its region fills (an irregular flag counts as {weight}); use larger flags, a smaller region, or split the floor")
        raise ValueError(f"this paving could lay more than {MAX_FLAGS} flags over the box its region fills; use larger flags, a smaller region, or split a long slanted floor")
    if wear > 0:
        return irregular_layout(pts, lo, hi, gap, int(seed), float(angle), min_area, wear)
    floor = _inset_convex(pts, gap / 2.0) if gap > 0 else pts
    if not floor:
        return []
    if min_area is None:
        min_area = (lo * lo) * 0.12
    rng = random.Random(int(seed))
    a = math.radians(float(angle))
    ca, sa = math.cos(a), math.sin(a)
    # the floor in the courses' own axes
    turned = [(x * ca + y * sa, -x * sa + y * ca) for x, y in floor]
    u0, u1 = min(p[0] for p in turned), max(p[0] for p in turned)
    v0, v1 = min(p[1] for p in turned), max(p[1] for p in turned)
    flags = []
    v = v0 - rng.uniform(0.0, lo)
    while v < v1:
        depth = rng.uniform(lo, hi)
        u = u0 - rng.uniform(0.0, hi)
        while u < u1:
            length = rng.uniform(lo, hi)
            rect = [(u + gap / 2, v + gap / 2), (u + length - gap / 2, v + gap / 2), (u + length - gap / 2, v + depth - gap / 2), (u + gap / 2, v + depth - gap / 2)]
            piece = clip_convex(rect, turned)
            if piece and polygon_area(piece) >= min_area:
                flags.append([(x * ca - y * sa, x * sa + y * ca) for x, y in piece])
                if len(flags) > MAX_FLAGS:
                    raise ValueError(f"this paving would lay more than {MAX_FLAGS} flags; use larger flags or a smaller region")
            u += length
        v += depth
    return flags


def paving_mesh(flags, thickness, height_jitter=0.0, bevel=0.0, seed=0):
    """Every flag as its own slab in one mesh. Returns (verts, faces, tones): one tone per face, 0 to 1,
    the same for all the faces of one flag, so each flag can take its own shade."""
    rng = random.Random(int(seed) + 7919)
    verts, faces, tones = [], [], []
    for outline in flags:
        lift = rng.uniform(0.0, max(0.0, float(height_jitter)))
        tone = rng.random()
        v, f = slab_mesh(outline, 0.0, float(thickness) + lift, bevel)
        base = len(verts)
        verts.extend(v)
        for face in f:
            faces.append(tuple(base + i for i in face))
            tones.append(tone)
    return verts, faces, tones


# ---- irregular paving: hand-laid, worn stones -------------------------------------------------

def _unit2(a, b):
    """The direction from a to b in the flat, and how far apart they are."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = math.hypot(dx, dy)
    if length < 1e-12:
        return (0.0, 0.0), 0.0
    return (dx / length, dy / length), length


def _drop_short_edges(points, shortest):
    """A convex outline with no side shorter than `shortest`: a corner at the end of such a side is taken
    out. Taking a corner out of a convex outline leaves a convex outline inside it."""
    pts = list(points)
    changed = True
    while changed and len(pts) > 3:
        changed = False
        for i in range(len(pts)):
            j = (i + 1) % len(pts)
            if math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]) < shortest:
                pts.pop(j)
                changed = True
                break
    return pts


def worn_outline(cell, gap, amount, rng):
    """One hand-laid stone inside its cell. `cell` is a convex four-sided outline, anticlockwise.

    Every corner is set back from the two sides of the cell it lies on by its own two distances, each
    between 0.3 of the joint and half the joint plus `amount` x 9% of the cell's shortest side: so no
    corner is a right angle, and the joint to the next stone is wider in one place than another. Some
    stones (4 in 10 at amount 1) lose one corner whole and are five-sided. Every corner is then worn:
    cut by a short side of its own length.

    Every point of the stone is inside the cell, so two stones in two cells never overlap. Returns the
    outline (convex, anticlockwise), or None when the cell is too small to hold a stone.
    """
    n = len(cell)
    short = min(_unit2(cell[i], cell[(i + 1) % n])[1] for i in range(n))
    least, most = 0.3 * gap, 0.5 * gap + amount * 0.09 * short
    pts = []
    for i in range(n):
        p = cell[i]
        (ax, ay), _ = _unit2(p, cell[(i + 1) % n])
        (bx, by), _ = _unit2(p, cell[i - 1])
        t1, t2 = rng.uniform(least, most), rng.uniform(least, most)
        pts.append((p[0] + ax * t1 + bx * t2, p[1] + ay * t1 + by * t2))
    five = rng.random() < 0.4 * amount
    corner, cut1, cut2 = rng.randrange(n), rng.uniform(0.18, 0.42), rng.uniform(0.18, 0.42)
    if polygon_area(pts) <= 1e-9 or not is_convex(pts):
        return None
    if five:
        p, before, after = pts[corner], pts[corner - 1], pts[(corner + 1) % n]
        pts[corner:corner + 1] = [(p[0] + (before[0] - p[0]) * cut1, p[1] + (before[1] - p[1]) * cut1),
                                  (p[0] + (after[0] - p[0]) * cut2, p[1] + (after[1] - p[1]) * cut2)]
    # worn corners: each corner gives way to two points on its own two sides, never past 0.3 of a side,
    # so the points stay in order on the outline they came from and the stone stays convex
    worn = []
    m = len(pts)
    for i in range(m):
        p = pts[i]
        for other in (pts[i - 1], pts[(i + 1) % m]):
            (dx, dy), length = _unit2(p, other)
            cut = min(0.3 * length, short * rng.uniform(0.05, 0.05 + 0.09 * amount))
            worn.append((p[0] + dx * cut, p[1] + dy * cut))
    if polygon_area(worn) <= 1e-9 or not is_convex(worn):
        return None
    return worn


def irregular_layout(region, lo, hi, gap, seed, angle, min_area, amount):
    """The floor of flagstone_layout, laid with hand-laid worn stones.

    The courses and the lengths are the ones flagstone_layout draws for this seed: the same cells in the
    same places. Then, with a second run of numbers from the same seed:
      - the line between two stones of one course leans: each of its two ends is moved along the course
        by up to `amount` x 18% of the smallest flag, so of the two stones it parts one is pushed out
        and the other in;
      - each stone is drawn inside its cell by worn_outline: corners set back by their own distances (so
        the joints vary in width), some stones five-sided, every corner worn.
    A stone lies inside its own cell and two cells share only a side, so no two stones overlap. Between
    two stones the joint is nowhere under about 0.55 of `joint` (0.3 from each, measured square to a
    side that leans up to about 20 degrees), and on average it is wider than `joint`.
    """
    floor = _inset_convex(region, gap / 2.0) if gap > 0 else region
    if not floor:
        return []
    if min_area is None:
        min_area = (lo * lo) * 0.12
    rng = random.Random(int(seed))
    shape = random.Random(int(seed) * 2 + 104729)
    a = math.radians(float(angle))
    ca, sa = math.cos(a), math.sin(a)
    turned = [(x * ca + y * sa, -x * sa + y * ca) for x, y in floor]
    u0, u1 = min(p[0] for p in turned), max(p[0] for p in turned)
    v0, v1 = min(p[1] for p in turned), max(p[1] for p in turned)
    lean = amount * 0.18 * lo
    flags = []
    v = v0 - rng.uniform(0.0, lo)
    while v < v1:
        depth = rng.uniform(lo, hi)
        u = u0 - rng.uniform(0.0, hi)
        cuts = [u]
        while u < u1:
            u += rng.uniform(lo, hi)
            cuts.append(u)
        leans = [(shape.uniform(-lean, lean), shape.uniform(-lean, lean)) for _ in cuts]
        for k in range(len(cuts) - 1):
            cell = [(cuts[k] + leans[k][0], v), (cuts[k + 1] + leans[k + 1][0], v),
                    (cuts[k + 1] + leans[k + 1][1], v + depth), (cuts[k] + leans[k][1], v + depth)]
            stone = worn_outline(cell, gap, amount, shape)
            if stone is None:
                continue
            piece = clip_convex(stone, turned)
            if piece:
                piece = _drop_short_edges(piece, 0.004)
            if piece and len(piece) >= 3 and polygon_area(piece) >= min_area:
                flags.append([(x * ca - y * sa, x * sa + y * ca) for x, y in piece])
                if len(flags) * IRREGULAR_FLAG_WEIGHT > MAX_FLAGS:
                    raise ValueError(f"this irregular paving would lay more than {MAX_FLAGS // IRREGULAR_FLAG_WEIGHT} flags; use larger flags or a smaller region")
        v += depth
    return flags


def worn_slab_mesh(outline, z0, top, radius=0.0, slope=(0.0, 0.0)):
    """One worn stone: a convex outline from z0 up to its top, the top edge rolled over `radius`.

    The top is flat and may tilt: its height at (x, y) is `top` + slope . ((x, y) - the outline's
    middle). The edge is rolled, not cut: the wall stops `radius` below the top, and two bands carry it
    round to the top face, which is smaller than the outline by `radius` on every side. A radius the
    stone cannot take is halved until it can, and dropped (a square edge) when none fits.

    Returns (verts, faces, normals): one normal a vertex, for shading. The wall's points look straight
    out, the top's straight up from the tilted top, the ring between looks half way: shaded with these
    the top is flat and the edge is round, with no hard line.
    """
    pts = anticlockwise(outline)
    n = len(pts)
    if n < 3:
        raise ValueError("a slab needs at least three corners")
    z0, top = float(z0), float(top)
    cx, cy = sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n
    sx, sy = float(slope[0]), float(slope[1])

    def height(p):
        return top + sx * (p[0] - cx) + sy * (p[1] - cy)

    lowest = min(height(p) for p in pts)
    if lowest <= z0:
        raise ValueError("a slab's top has to be above its base")
    up = _norm((-sx, -sy, 1.0))
    out = []
    for i in range(n):
        (ax, ay), _ = _unit2(pts[i - 1], pts[i])
        (bx, by), _ = _unit2(pts[i], pts[(i + 1) % n])
        nx, ny = ay + by, -(ax + bx)                       # the two sides' outward directions, added
        length = math.hypot(nx, ny)
        out.append((nx / length, ny / length, 0.0) if length > 1e-9 else (0.0, 0.0, 0.0))
    r = max(0.0, float(radius))
    mid = inner = None
    while r > 1e-4:
        if lowest - r > z0:
            mid, inner = _inset_convex(pts, 0.366 * r), _inset_convex(pts, r)
            if mid is not None and inner is not None and len(mid) == n and len(inner) == n:
                break
        mid = inner = None
        r /= 2.0
    verts = [(x, y, z0) for x, y in pts]
    normals = list(out)
    faces = [tuple(range(n - 1, -1, -1))]
    if inner is None:
        verts += [(p[0], p[1], height(p)) for p in pts]
        normals += [up] * n
        for i in range(n):
            j = (i + 1) % n
            faces.append((i, j, n + j, n + i))
        faces.append(tuple(range(n, 2 * n)))
        return verts, faces, normals
    # the roll: from the wall (looking out) by two bands, 30 degrees a turn, to the top (looking up)
    verts += [(p[0], p[1], height(p) - r) for p in pts]
    normals += out
    verts += [(p[0], p[1], height(p) - 0.366 * r) for p in mid]
    normals += [_norm((o[0] + up[0], o[1] + up[1], o[2] + up[2])) for o in out]
    verts += [(p[0], p[1], height(p)) for p in inner]
    normals += [up] * n
    for ring in range(3):
        for i in range(n):
            j = (i + 1) % n
            faces.append((ring * n + i, ring * n + j, (ring + 1) * n + j, (ring + 1) * n + i))
    faces.append(tuple(range(3 * n, 4 * n)))
    return verts, faces, normals


def worn_paving_mesh(flags, thickness, height_jitter=0.0, radius=0.0, seed=0, irregular=1.0):
    """Every stone of an irregular paving as its own worn slab in one mesh.

    Each stone has the lift and the tone paving_mesh gives the flag in its place (the same run of
    numbers). Then its own tilt: its top is a flat face leaning one way, its highest and lowest points
    no more than `irregular` x IRREGULAR_TILT (4 mm at 1) from its own middle. And its own edge:
    `radius` x 0.6 to 1.4, held to 0.4 of the thickness.

    So every point of every top lies between thickness - irregular x 0.004 and
    thickness + height_jitter + irregular x 0.004.

    Returns (verts, faces, tones, normals): one tone a face, one normal a vertex.
    """
    rng = random.Random(int(seed) + 7919)
    wear = random.Random(int(seed) * 2 + 15485863)
    amount = max(0.0, min(1.0, float(irregular)))
    thick = float(thickness)
    if float(height_jitter) > IRREGULAR_MAX_JITTER + 1e-12:
        raise ValueError(f"an irregular paving takes a height_jitter of at most {IRREGULAR_MAX_JITTER}: it is a floor to stand on")
    verts, faces, tones, normals = [], [], [], []
    for outline in flags:
        lift = rng.uniform(0.0, max(0.0, float(height_jitter)))
        tone = rng.random()
        way = wear.uniform(0.0, 2.0 * math.pi)
        reach = amount * IRREGULAR_TILT * wear.uniform(0.2, 1.0)
        edge = min(0.4 * thick, max(0.0, float(radius)) * wear.uniform(0.6, 1.4))
        n = len(outline)
        cx, cy = sum(p[0] for p in outline) / n, sum(p[1] for p in outline) / n
        dx, dy = math.cos(way), math.sin(way)
        far = max(abs(dx * (p[0] - cx) + dy * (p[1] - cy)) for p in outline)
        lean = reach / far if far > 1e-9 else 0.0
        v, f, nm = worn_slab_mesh(outline, 0.0, thick + lift, edge, (dx * lean, dy * lean))
        base = len(verts)
        verts.extend(v)
        normals.extend(nm)
        for face in f:
            faces.append(tuple(base + i for i in face))
            tones.append(tone)
    return verts, faces, tones, normals


# ---- lines ----------------------------------------------------------------------------------

def repeat_layout(start, end, count=None, spacing=None, ends="both"):
    """(places, spans) of a repeat, worked out by arithmetic: nothing is laid out here.

    Raises ValueError when the repeat would lay more than MAX_INSTANCES places, so a plan cannot ask
    for a list too long to hold.
    """
    a = tuple(float(v) for v in start)
    b = tuple(float(v) for v in end)
    if ends not in ("both", "none", "start", "end"):
        raise ValueError('ends must be "both", "none", "start" or "end"')
    length = math.sqrt(sum((b[i] - a[i]) ** 2 for i in range(3)))
    if (count is None) == (spacing is None):
        raise ValueError("a repeat is laid out by count or by spacing, one of the two")
    at_start = ends in ("both", "start")
    at_end = ends in ("both", "end")
    if count is not None:
        n = int(count)
        if n < 1:
            raise ValueError("a repeat needs a count of 1 or more")
        spans = n - 1 + (0 if at_start else 1) + (0 if at_end else 1)
    else:
        step = float(spacing)
        if not step > 0:
            raise ValueError("a repeat's spacing has to be above 0")
        ratio = length / step
        if not ratio <= MAX_INSTANCES + 2:                    # also catches infinity and not-a-number
            raise ValueError(f"a repeat lays out more than {MAX_INSTANCES} places; space it wider")
        spans = max(1, int(math.ceil(ratio - 1e-9)))
        n = max(0, spans + 1 - (0 if at_start else 1) - (0 if at_end else 1))
    if n > MAX_INSTANCES:
        raise ValueError(f"a repeat lays out more than {MAX_INSTANCES} places; space it wider")
    return n, spans


def repeat_positions(start, end, count=None, spacing=None, ends="both"):
    """Points along the line from start to end.

    By `count`: that many points. By `spacing`: as many as fit at no more than that distance apart,
    spread evenly. `ends` says whether the two ends carry a point: "both", "none", "start", "end".
    A railing's posts use "both"; the balusters between two posts use "none".
    """
    n, spans = repeat_layout(start, end, count, spacing, ends)
    a = tuple(float(v) for v in start)
    b = tuple(float(v) for v in end)
    at_start = ends in ("both", "start")
    if n < 1:
        return []
    if spans <= 0:
        return [a]
    first = 0 if at_start else 1
    return [tuple(a[i] + (b[i] - a[i]) * (first + k) / spans for i in range(3)) for k in range(n)]


def _catenary_c(span, sag):
    """The catenary's constant for a level line of this span whose middle hangs `sag` below its ends."""
    lo, hi = 1e-6, 1e9
    for _ in range(200):
        mid = math.sqrt(lo * hi)
        x = span / (2.0 * mid)
        drop = mid * (math.cosh(x) - 1.0) if x < 700 else float("inf")
        if drop > sag:
            lo = mid
        else:
            hi = mid
    return math.sqrt(lo * hi)


def catenary_points(start, end, sag, points=24):
    """A hanging line from start to end. `sag` is how far its middle hangs below the straight line
    between the two ends. The ends may be at different heights. Returns `points` + 1 points."""
    a = tuple(float(v) for v in start)
    b = tuple(float(v) for v in end)
    n = int(points)
    if n < 2:
        raise ValueError("a hanging line needs at least 2 spans")
    s = float(sag)
    if s < 0:
        raise ValueError("a sag cannot be below 0")
    span = math.hypot(b[0] - a[0], b[1] - a[1])
    out = []
    c = _catenary_c(span, s) if s > 0 and span > 1e-9 else None
    for i in range(n + 1):
        t = i / n
        drop = 0.0
        if c is not None:
            x = (t - 0.5) * span
            drop = s - c * (math.cosh(x / c) - 1.0)
        elif s > 0:
            drop = s * (1.0 - (2.0 * t - 1.0) ** 2)      # the two ends are one above the other: no span
        out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - drop))
    return out


def pennants_along(line, count):
    """Where `count` small flags hang on a hanging line: evenly along it, none at the two ends.
    Returns a list of (point, heading_degrees): the point on the line, and the way the line runs there."""
    n = int(count)
    if n < 1:
        return []
    lengths = [0.0]
    for p, q in zip(line, line[1:]):
        lengths.append(lengths[-1] + math.sqrt(sum((q[i] - p[i]) ** 2 for i in range(3))))
    total = lengths[-1]
    out = []
    for k in range(n):
        want = total * (k + 1) / (n + 1)
        i = 1
        while i < len(lengths) - 1 and lengths[i] < want:
            i += 1
        seg = lengths[i] - lengths[i - 1]
        t = 0.0 if seg < 1e-12 else (want - lengths[i - 1]) / seg
        p, q = line[i - 1], line[i]
        point = tuple(p[j] + (q[j] - p[j]) * t for j in range(3))
        out.append((point, math.degrees(math.atan2(q[1] - p[1], q[0] - p[0]))))
    return out


def pennant_mesh(width, height):
    """One small flag hanging from its top edge: a flat rectangle in the X-Z plane, top edge on Z 0,
    seen from both sides. Its top centre is the origin."""
    w, h = float(width) / 2.0, float(height)
    verts = [(-w, 0.0, 0.0), (w, 0.0, 0.0), (w, 0.0, -h), (-w, 0.0, -h)]
    return verts, [(0, 1, 2, 3)]


def tube_mesh(line, radius, sides=6):
    """A thin round line through the given points."""
    if len(line) < 2:
        raise ValueError("a line needs at least two points")
    r, n = float(radius), max(3, int(sides))
    verts = []
    for i, p in enumerate(line):
        a = line[max(0, i - 1)]
        b = line[min(len(line) - 1, i + 1)]
        d = _norm(_sub(b, a))
        ref = (0.0, 0.0, 1.0) if abs(d[2]) < 0.99 else (1.0, 0.0, 0.0)
        u = _norm(_cross(d, ref))
        v = _cross(d, u)
        for k in range(n):
            ang = 2.0 * math.pi * k / n
            verts.append(tuple(p[j] + r * (math.cos(ang) * u[j] + math.sin(ang) * v[j]) for j in range(3)))
    faces = []
    for i in range(len(line) - 1):
        for k in range(n):
            j = (k + 1) % n
            faces.append((i * n + k, i * n + j, (i + 1) * n + j, (i + 1) * n + k))
    faces.append(tuple(range(n - 1, -1, -1)))
    last = (len(line) - 1) * n
    faces.append(tuple(range(last, last + n)))
    return verts, faces


# ---- terrain --------------------------------------------------------------------------------

def _hash01(ix, iy, seed):
    h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFF) / float(0xFFFFFF)


def value_noise(x, y, seed=0):
    """Smooth noise between 0 and 1. The same place and seed always give the same value."""
    ix, iy = math.floor(x), math.floor(y)
    fx, fy = x - ix, y - iy
    sx, sy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b = _hash01(ix, iy, seed), _hash01(ix + 1, iy, seed)
    c, d = _hash01(ix, iy + 1, seed), _hash01(ix + 1, iy + 1, seed)
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy


def ridge_noise(x, y, seed=0, octaves=5):
    """Mountain-shaped noise between 0 and 1: sharp ridges, each octave half the size of the last."""
    total, weight, amp, freq = 0.0, 0.0, 1.0, 1.0
    for o in range(int(octaves)):
        n = value_noise(x * freq, y * freq, seed + o * 101)
        total += (1.0 - abs(2.0 * n - 1.0)) * amp
        weight += amp
        amp *= 0.5
        freq *= 2.0
    return total / weight


def terrain_mesh(distance, height, arc, seed=0, centre=(0.0, 0.0), around=96, outward=24, ridge=2500.0):
    """Far mountains as a heightfield.

    distance: (near, far) from the centre, metres. height: (base, peak): the Z of the near and far
    edges, and the Z the highest summit reaches. arc: (from, to) in degrees, 0 is +X and 90 is +Y,
    `to` above `from` and no more than a full turn apart. `ridge` is the size of one mountain,
    metres. The range rises from its near edge, peaks, and falls back to the base at its far edge.
    The near and far edges and both ends of an open arc sit at the base, so the range meets the
    ground with no step.
    """
    near, far = float(distance[0]), float(distance[1])
    base, peak = float(height[0]), float(height[1])
    a0, a1 = float(arc[0]), float(arc[1])
    if not (0 < near < far):
        raise ValueError("a terrain's distance needs a near edge above 0 and a far edge beyond it")
    if peak <= base:
        raise ValueError("a terrain's peak has to be above its base")
    span = a1 - a0
    if span <= 0 or span > 360.0 + 1e-9:
        raise ValueError("a terrain's arc runs from one direction to a larger one, at most a full turn on")
    na, nr = int(around), int(outward)
    if na < 3 or nr < 2 or na * nr > MAX_TERRAIN_CELLS:
        raise ValueError(f"a terrain needs at least 3 by 2 cells and at most {MAX_TERRAIN_CELLS}")
    closed = span >= 360.0 - 1e-9
    cols = na if closed else na + 1
    cx, cy = float(centre[0]), float(centre[1])
    verts = []
    for j in range(nr + 1):
        v = j / nr
        d = near + (far - near) * v
        across = math.sin(math.pi * v) ** 0.8                 # 0 at both edges, 1 in the middle
        for i in range(cols):
            u = i / na
            ang = math.radians(a0 + span * u)
            x, y = cx + d * math.cos(ang), cy + d * math.sin(ang)
            along = 1.0 if closed else min(1.0, math.sin(math.pi * u) * 4.0)
            n = ridge_noise(x / ridge, y / ridge, int(seed))
            verts.append((x, y, base + (peak - base) * n * across * along))
    faces = []
    for j in range(nr):
        for i in range(na):
            i1 = (i + 1) % cols if closed else i + 1
            a, b = j * cols + i, j * cols + i1
            c, d2 = (j + 1) * cols + i1, (j + 1) * cols + i
            faces.append((a, d2, c, b))
    return verts, faces


# ---- cameras --------------------------------------------------------------------------------

def orbit_positions(centre, radius, height, frames, start=0.0, arc=360.0):
    """A camera's places round a centre: `frames` of them, at one height.

    `start` is the direction from the centre to the first place, in degrees (0 is +X, 90 is +Y).
    A full circle (arc 360) does not repeat its first place at the end, so the clip loops.
    """
    n = int(frames)
    if n < 1:
        raise ValueError("an orbit needs at least one frame")
    r = float(radius)
    if r <= 0:
        raise ValueError("an orbit needs a radius above 0")
    turn = float(arc)
    full = abs(abs(turn) - 360.0) < 1e-9
    steps = n if full else max(1, n - 1)
    out = []
    for k in range(n):
        ang = math.radians(float(start) + turn * k / steps)
        out.append((float(centre[0]) + r * math.cos(ang), float(centre[1]) + r * math.sin(ang), float(height)))
    return out


def camera_rotation(heading=None, tilt=0.0, position=None, look_at=None):
    """The camera's three axes in the world, as rows (right, up, back). Blender's camera looks
    along minus its own Z, so the view direction is minus the third row.

    Either a heading and a tilt (degrees; heading 0 looks toward -Y and a positive heading turns
    toward +X; a positive tilt looks down), or a position and a point to look at. The camera is
    never rolled.
    """
    if look_at is not None:
        if position is None:
            raise ValueError("a camera that looks at a point needs a position")
        fwd = _norm(_sub(tuple(float(v) for v in look_at), tuple(float(v) for v in position)))
    else:
        h, t = math.radians(float(heading or 0.0)), math.radians(float(tilt))
        fwd = (math.sin(h) * math.cos(t), -math.cos(h) * math.cos(t), -math.sin(t))
    if abs(fwd[2]) > 0.9999:
        raise ValueError("a camera cannot look straight up or straight down")
    right = _norm(_cross(fwd, (0.0, 0.0, 1.0)))
    up = _cross(right, fwd)
    return (right, up, (-fwd[0], -fwd[1], -fwd[2]))


def heading_tilt_of(rotation):
    """The heading and tilt (degrees) of a camera whose axes are `rotation`."""
    back = rotation[2]
    fwd = (-back[0], -back[1], -back[2])
    return math.degrees(math.atan2(fwd[0], -fwd[1])), math.degrees(-math.asin(max(-1.0, min(1.0, fwd[2]))))


def focal_pixels(focal, focal_width, frame_width):
    """A focal length given in pixels of a frame `focal_width` wide, in pixels of this frame."""
    return float(focal) * float(frame_width) / float(focal_width)


def lens_of(focal_px, frame_height, sensor_height=36.0):
    """Blender's lens in mm for a camera fitted to the frame's height (terrace_set2.py's own way)."""
    return float(focal_px) * float(sensor_height) / float(frame_height)


def shift_y_of(horizon_row, frame_height):
    """Blender's shift_y for a lens axis that sits on `horizon_row` of the frame, counted from the top
    (terrace_set2.py --prow). None means the middle row."""
    if horizon_row is None:
        return 0.0
    return (float(horizon_row) - float(frame_height) / 2.0) / float(frame_height)


def ray_world_z(rotation, focal_px, width, height, horizon_row, col, row):
    """How far up or down the ray through the middle of one pixel points: the Z of its direction
    in the world (not normalised). Below 0 is below the horizon. Rows count from the top."""
    cy = float(height) / 2.0 if horizon_row is None else float(horizon_row)
    x = (col + 0.5) - float(width) / 2.0
    y = cy - (row + 0.5)
    right, up, back = rotation
    return right[2] * x + up[2] * y - back[2] * float(focal_px)


def void_stats(alpha, rotation, focal_px, horizon_row=None, threshold=0.5):
    """Count one rendered frame.

    `alpha` is the frame's coverage, top row first: 1 where the camera saw an object, 0 where it
    saw none. A pixel that saw no object and whose ray points at or above the horizon saw the sky.
    A pixel that saw no object and whose ray points below the horizon saw nothing at all: void.

    Returns {"pixels", "object", "sky", "void", "void_share"}; the three counts add up to pixels.
    """
    import numpy as np

    a = np.asarray(alpha)
    if a.ndim != 2:
        raise ValueError("a coverage picture has rows and columns and nothing else")
    h, w = a.shape
    cy = h / 2.0 if horizon_row is None else float(horizon_row)
    xs = (np.arange(w, dtype=np.float64) + 0.5) - w / 2.0
    ys = cy - (np.arange(h, dtype=np.float64) + 0.5)
    right, up, back = rotation
    dz = right[2] * xs[None, :] + up[2] * ys[:, None] - back[2] * float(focal_px)
    empty = a < threshold
    void = int(np.count_nonzero(empty & (dz < 0)))
    sky = int(np.count_nonzero(empty & (dz >= 0)))
    pixels = int(h * w)
    return {"pixels": pixels, "object": pixels - void - sky, "sky": sky, "void": void, "void_share": void / pixels}


def check_coverage(alpha, name="a frame"):
    """Refuse a coverage picture that is not a measurement: every pixel has to be covered or not.

    `alpha` is rows of numbers (a numpy array). Raises ValueError when a value is not a number, or
    when more than 1 pixel in 100 is neither covered (near 1) nor empty (near 0).
    """
    import numpy as np

    a = np.asarray(alpha, dtype=np.float64)
    if a.size == 0:
        raise ValueError(f"{name}: the coverage picture is empty")
    if not np.isfinite(a).all():
        raise ValueError(f"{name}: the coverage picture holds values that are not numbers, so it cannot be counted")
    between = int(((a > 0.02) & (a < 0.98)).sum())
    if between > a.size * 0.01:
        raise ValueError(f"{name}: {between} of {a.size} pixels of the coverage picture are neither covered nor empty, so it cannot be counted")


def frame_ranges(frames):
    """Frame numbers as the stretches they make: [3, 4, 5, 9] is [(3, 5), (9, 9)]."""
    out = []
    for f in sorted(set(int(v) for v in frames)):
        if out and f == out[-1][1] + 1:
            out[-1] = (out[-1][0], f)
        else:
            out.append((f, f))
    return out


# ---- the plan, counted ----------------------------------------------------------------------

def count_nodes(objects, depth=1, mult=1, heavy=None):
    """(nodes written, objects after every repeat is laid out). Raises ValueError past the limits.

    This is the size check setPlan.mjs makes, made again where the set is built: a plan that
    reached Blender some other way cannot ask for millions of objects. `heavy` adds up the flags
    and the terrain cells of the whole plan, each multiplied by the repeats above it.
    """
    heavy = heavy if heavy is not None else {"flags": 0.0, "cells": 0}
    if depth > MAX_DEPTH:
        raise ValueError(f"the plan nests groups and repeats more than {MAX_DEPTH} deep")
    nodes, instances = 0, 0
    for node in objects or []:
        if not isinstance(node, dict):
            raise ValueError("an object in the plan is not a record")
        kind = node.get("kind")
        if kind not in KINDS:
            raise ValueError(f"an object has a kind the build does not know: {kind!r}")
        nodes += 1
        if kind == "group":
            n, i = count_nodes(node.get("children"), depth + 1, mult, heavy)
            nodes += n
            instances += i
        elif kind == "repeat":
            start, end = node.get("from"), node.get("to")
            if not (isinstance(start, list) and isinstance(end, list) and len(start) == 3 and len(end) == 3):
                raise ValueError("a repeat needs a from and a to, each three numbers")
            times, _ = repeat_layout(start, end, node.get("count"), node.get("spacing"), node.get("ends", "both"))
            if times < 1:
                raise ValueError('a repeat lays out nothing: with ends "none" its line needs room for at least one place')
            n, i = count_nodes([node.get("child")], depth + 1, mult * times, heavy)
            nodes += n
            instances += i * times
        elif kind == "paving":
            instances += 1
            region, flag = node.get("region"), node.get("flag")
            try:
                area = abs(polygon_area([(float(x), float(y)) for x, y in region])) / (float(flag[0]) ** 2)
                cells = paving_cells([(float(x), float(y)) for x, y in region], flag[0], flag[1], node.get("angle") or 0.0)
            except (TypeError, ValueError, IndexError, ZeroDivisionError):
                raise ValueError("a paving needs a region of [x, y] points and a flag of [smallest, largest]")
            wear = node.get("irregular") or 0
            if isinstance(wear, bool) or not isinstance(wear, (int, float)) or not 0 <= wear <= 1:
                raise ValueError("a paving's irregular has to be a number between 0 and 1")
            weight = IRREGULAR_FLAG_WEIGHT if wear > 0 else 1
            if not cells * weight <= MAX_FLAGS:
                if weight > 1:
                    raise ValueError(f"an irregular paving could lay more than {MAX_FLAGS // weight} flags over the box its region fills (an irregular flag counts as {weight}); use larger flags, a smaller region, or split the floor")
                raise ValueError(f"a paving could lay more than {MAX_FLAGS} flags over the box its region fills; use larger flags, a smaller region, or split a long slanted floor")
            heavy["flags"] += min(area + 1, cells) * weight * mult
        elif kind == "terrain":
            instances += 1
            around, outward = node.get("segments") or (96, 24)
            heavy["cells"] += int(around) * int(outward) * mult
        elif kind == "flagline":
            instances += 1 + int(node.get("pennants") or 0)
        else:
            instances += 1
        if nodes > MAX_OBJECTS:
            raise ValueError(f"the plan writes more than {MAX_OBJECTS} objects")
        if instances > MAX_INSTANCES:
            raise ValueError(f"the plan lays out more than {MAX_INSTANCES} objects once its repeats are counted")
        if not heavy["flags"] <= MAX_FLAGS_TOTAL:
            raise ValueError(f"the plan lays more than {MAX_FLAGS_TOTAL} flags in all once its repeats are counted")
        if heavy["cells"] > MAX_TERRAIN_CELLS_TOTAL:
            raise ValueError(f"the plan asks for more than {MAX_TERRAIN_CELLS_TOTAL} terrain cells in all")
    return nodes, instances


def check_plan(plan):
    """The plan's shape, checked before anything is built. Returns (nodes, instances)."""
    if not isinstance(plan, dict):
        raise ValueError("the plan is not a record")
    if plan.get("version") != VERSION:
        raise ValueError(f"this build reads plan version {VERSION}; the plan says {plan.get('version')!r}")
    if not isinstance(plan.get("objects"), list) or not plan["objects"]:
        raise ValueError("the plan has no objects")
    if not isinstance(plan.get("materials"), dict):
        raise ValueError("the plan has no materials")
    if not isinstance(plan.get("ground"), dict):
        raise ValueError("the plan has no ground: without one a view can see nothing below the set")
    return count_nodes(plan["objects"])
