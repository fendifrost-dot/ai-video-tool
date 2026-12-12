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
                    `irregular` they are hand-laid stones in a pattern of their own: stepped courses,
                    stones two courses deep, straight sides, cut and broken corners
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
                             # it has up to 4 times the points of a bevelled one (32 to 48 against 12; 35 on average)
IRREGULAR_RUN = 4            # the most stones that lie along one straight joint of an irregular paving, on either side of it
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

    `irregular` (above 0, up to 1) lays hand-laid stones in a pattern of their own (irregular_layout).
    At 0 the flags are the rectangles this always laid, point for point.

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


# ---- irregular paving: hand-laid stones ---------------------------------------------------------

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


def _cross_lines(p, d, q, e):
    """Where the line through p along d meets the line through q along e, or None when they run alongside."""
    det = d[0] * e[1] - d[1] * e[0]
    if abs(det) < 1e-12:
        return None
    t = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / det
    return (p[0] + d[0] * t, p[1] + d[1] * t)


def _lengths(total, count, lo, hi, rng):
    """`total` cut into `count` lengths, each between lo and hi when count x lo <= total <= count x hi."""
    if count <= 1:
        return [total]
    spare = total - count * lo
    if spare > 0:
        for _ in range(24):
            shares = [0.15 + rng.random() for _ in range(count)]
            whole = sum(shares)
            widths = [lo + spare * s / whole for s in shares]
            if max(widths) <= hi + 1e-9:
                return widths
    return [total / count] * count


def _pick_jumpers(row, most, rng):
    """Which stones of one course also take the place above them in the next course ("jumpers").

    `row` is the course from left to right: "s" a stone that may be one, "x" a stone that may not (it
    lies against the top half of a jumper from the course below) and "B" such a top half. The choice is
    random among those that keep three things: between two jumpers there are at least 3 and at most
    `most` others; before the first and after the last there are at most `most`; no jumper is an "x"
    or a "B". Returns the list of chosen places, or None when no choice keeps them.
    """
    n = len(row)
    cache = {}

    def can(i, since, any_yet):
        # can the course from place i on be finished, with `since` others laid since the last jumper?
        if since > most:
            return False
        if i == n:
            return True
        key = (i, since, any_yet)
        if key not in cache:
            ok = can(i + 1, since + 1, any_yet)
            if not ok and row[i] == "s" and (since >= 3 or not any_yet):
                ok = can(i + 1, 0, True)
            cache[key] = ok
        return cache[key]

    # the walk is short of Python's depth for any course the limits allow, but it is not left to chance
    picked, since, any_yet = [], 0, False
    for i in range(n - 1, -1, -1):
        for s in range(most + 1):
            can(i, s, False)
            can(i, s, True)
    if not can(0, 0, False):
        return None
    for i in range(n):
        plain = can(i + 1, since + 1, any_yet)
        jump = row[i] == "s" and (since >= 3 or not any_yet) and can(i + 1, 0, True)
        if jump and (not plain or rng.random() < 0.5):
            picked.append(i)
            since, any_yet = 0, True
        else:
            since += 1
    return picked


def chipped_outline(cell, gap, amount, rng):
    """One hand-laid stone inside its cell. `cell` is a convex four-sided outline, anticlockwise.

    Every side of the stone is set in from the cell's side by half the joint and a little more: its own
    distance at each end, so the joint opens and closes along its length. About half the sides at amount 1
    are two straight lines meeting at a slight outward kink (under 12 degrees), set in by up to `amount`
    x 10 mm at the ends and under a third of that at the kink. The rest are one straight line, set in by
    up to `amount` x 5 mm; about one side in eight of all sides by a further 15 to 45 mm at one end: a
    wider patch of earth. No end is set in by more than 3% of the side but for that.

    Every corner is then cut off by one straight line, short (6 to 22 mm a leg) on most and long (a
    tenth to a quarter of the stone's short side) on about one corner in five: a broken corner. The two
    legs of a cut are each their own length. Nothing is round.

    Every point of the stone is at least half the joint inside every side of its cell; this is checked
    on the finished stone, and a stone that fails it is drawn again plain (the cell moved in by half
    the joint, corners cut short). So two stones in two cells that do not overlap are never nearer
    than the joint. Returns the outline (convex, anticlockwise), or None when the cell cannot hold one.
    """
    pts = anticlockwise(cell)
    n = len(pts)
    half = gap / 2.0
    sides = []
    for i in range(n):
        (dx, dy), length = _unit2(pts[i], pts[(i + 1) % n])
        if length < 1e-6:
            return None
        sides.append(((dx, dy), (-dy, dx), length))
    short = min(side[2] for side in sides)

    def inside_by_half(outline):
        if len(outline) < 3 or polygon_area(outline) <= 1e-9 or not is_convex(outline):
            return False
        for i in range(n):
            (dx, dy), (nx, ny), _ = sides[i]
            for x, y in outline:
                if (x - pts[i][0]) * nx + (y - pts[i][1]) * ny < half - 1e-9:
                    return False
        return True

    def cut_corners(outline, corners, long_ones):
        out = []
        m = len(outline)
        for i in range(m):
            p = outline[i]
            if i not in corners:
                out.append(p)
                continue
            legs = []
            for other in (outline[i - 1], outline[(i + 1) % m]):
                (dx, dy), length = _unit2(p, other)
                leg = short * rng.uniform(0.10, 0.26) if i in long_ones else amount * rng.uniform(0.006, 0.022)
                leg = min(leg, 0.35 * length)
                legs.append((p[0] + dx * leg, p[1] + dy * leg) if leg >= 0.004 else None)
            if legs[0] is None or legs[1] is None:
                out.append(p)
            else:
                out.extend(legs)
        return out

    # each side as a line set in from the cell's: (a point on it, its direction), once or twice
    wear = []
    for i in range(n):
        (dx, dy), (nx, ny), length = sides[i]
        wide = rng.random() < 0.12 * amount
        # a side set in wide at one end stays one straight line: its kink would be a corner
        kink = rng.random() < 0.55 * amount and length > 0.12 and not wide
        most = amount * min(0.010 if kink else 0.005, 0.03 * length)
        ends = [rng.uniform(0.0, most), rng.uniform(0.0, most)]
        if wide:
            ends[rng.randrange(2)] += amount * rng.uniform(0.015, 0.045)
        along, bulge = rng.uniform(0.3, 0.7), rng.uniform(0.0, 0.3)
        a = (pts[i][0] + nx * (half + ends[0]), pts[i][1] + ny * (half + ends[0]))
        b = (pts[i][0] + dx * length + nx * (half + ends[1]), pts[i][1] + dy * length + ny * (half + ends[1]))
        if kink:
            level = (ends[0] + (ends[1] - ends[0]) * along) * bulge
            k = (pts[i][0] + dx * length * along + nx * (half + level), pts[i][1] + dy * length * along + ny * (half + level))
            wear.append([a, k, b])
        else:
            wear.append([a, b])
    broken = {i for i in range(n) if rng.random() < 0.22 * amount}
    outline, corners, long_ones = [], set(), set()
    for i in range(n):
        before, here = wear[i - 1], wear[i]
        corner = _cross_lines(before[-2], (before[-1][0] - before[-2][0], before[-1][1] - before[-2][1]), here[0], (here[1][0] - here[0][0], here[1][1] - here[0][1]))
        if corner is None:
            outline = None
            break
        if i in broken:
            long_ones.add(len(outline))
        corners.add(len(outline))
        outline.append(corner)
        if len(here) == 3:
            outline.append(here[1])
    if outline is not None and is_convex(outline) and polygon_area(outline) > 1e-9:
        stone = cut_corners(outline, corners, long_ones)
        if inside_by_half(stone):
            return stone
    plain = _inset_convex(pts, half) if half > 0 else list(pts)
    if not plain:
        return None
    stone = cut_corners(plain, set(range(len(plain))), set())
    if inside_by_half(stone):
        return stone
    return plain if inside_by_half(plain) else None


def irregular_layout(region, lo, hi, gap, seed, angle, min_area, amount):
    """The floor of flagstone_layout, laid with hand-laid stones. A different pattern from the cut flags.

    The stones still lie in courses, `angle` turning them, but no course is a straight band:

      - Some stones are two courses deep ("jumpers"). They are chosen so that along any course line
        there are never more than IRREGULAR_RUN stones between two jumpers, and never fewer than 3.
      - Between two jumpers the course line has its own height and its own tilt, and past a jumper
        the line does not carry on: where the next stretch starts it lies above or below the last one
        drawn on, by at least `amount` x 10% of the smallest flag. No line moves more than `amount` x
        20% of the smallest flag from where it would lie.
      - The stones above a stretch of course line are laid afresh on it, 3 or 4 of them, their lengths
        drawn between flag_min and flag_max, and drawn again (up to 12 times) until no upright joint is
        within 0.45 x flag_min of one in the course below. So the upright joints of one course do not
        carry on into the next. A jumper's own two sides are the only upright joints two courses long.
      - Every upright joint leans, by up to 11 degrees at amount 1 and less on a tall stone (its ends
        move by 0.15 x flag_min at most).

    So no joint runs straight past more than IRREGULAR_RUN stones on either side of it. Each stone is
    then drawn inside its own four-sided cell by chipped_outline, which keeps it half a joint inside
    every side: no two stones overlap and no joint is narrower than `joint` anywhere.

    A course is between flag_min and 0.6 x flag_max deep (flag_min when that is less), so a jumper is
    up to about 1.2 x flag_max deep, and a single stone may be as shallow as 0.6 x flag_min where the
    lines above and below it both moved toward it.

    The same seed lays the same stones. The stones are fewer than the places flagstone_layout walks
    for the same floor (paving_cells): a course has no more stones across the floor, there are no more
    courses, and a jumper is one stone in two places.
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

    # the courses, by their lines as they would lie with nothing moved
    deepest = max(lo, 0.6 * hi)
    ys = [v0 - rng.uniform(0.0, lo)]
    while ys[-1] < v1:
        ys.append(ys[-1] + rng.uniform(lo, deepest))
    courses = len(ys) - 1
    step = amount * 0.2 * lo

    def upright(x, y0, y1, lean=True):
        return {"x": x, "y0": y0, "y1": y1, "lean": lean and u0 < x < u1}

    def line(k, x0, x1, last):
        """One stretch of course line k between two jumpers: its height and its tilt. `last` is the
        stretch before it on the same line. The new one does not carry that one on: where it starts, it
        lies at least half a step above or below the old one drawn on across the jumper between them
        (drawn again, up to 16 times, until it does; the furthest of the 16 otherwise)."""
        if k == 0 or k == courses or step <= 0:
            return {"y": ys[k], "tilt": 0.0, "x": (x0 + x1) / 2.0, "off": 0.0}
        reach = max((x1 - x0) / 2.0, 1e-6)
        best = None
        for _ in range(16):
            off = rng.uniform(-0.6, 0.6) * step
            tilt = rng.uniform(-1.0, 1.0) * min(amount * 0.07, 0.4 * step / reach)
            if last is None:
                best = (0.0, off, tilt)
                break
            apart = abs((ys[k] + off - tilt * reach) - (last["y"] + last["tilt"] * (x0 - last["x"])))
            if best is None or apart > best[0]:
                best = (apart, off, tilt)
            if apart >= 0.5 * step:
                break
        _, off, tilt = best
        return {"y": ys[k] + off, "tilt": tilt, "x": (x0 + x1) / 2.0, "off": off}

    left, right = upright(u0 - rng.uniform(0.0, hi), ys[0], ys[-1], False), None
    stones = []            # {"l", "r", "bottom", "top"}: two uprights and two stretches of course line
    # a course, left to right: ("B", stone) the top half of a jumper, or ("free", upright, upright, line)
    course = [("free", left, None, line(0, u0, u1, None), [])]
    clear = 0.45 * lo
    for k in range(courses):
        row = []           # (kind, stone index)
        for entry in course:
            if entry[0] == "B":
                row.append(("B", entry[1]))
                continue
            _, first, last, under, below = entry
            if last is None:
                # the first course: stones laid from the left edge until the floor is passed
                cuts = [first]
                while cuts[-1]["x"] < u1:
                    cuts.append(upright(cuts[-1]["x"] + rng.uniform(lo, hi), ys[k], ys[k + 1]))
                cuts[-1]["lean"] = False
                right = cuts[-1]
                right["y1"] = ys[-1]
            else:
                width = last["x"] - first["x"]
                # the fewest stones no longer than the largest flag, the most no shorter than the smallest
                need = max(1, int(math.ceil(width / hi - 1e-9)))
                most = max(need, min(IRREGULAR_RUN, int(math.floor(width / lo + 1e-9))))
                fewest = min(most, max(need, 3 if first is not left and last is not right else 1))
                count = rng.randint(fewest, most)
                # no upright joint over one of the course below: the lay is drawn again, up to 12 times, until
                # none is within 0.45 of the smallest flag of one (a lean moves an end by 0.15 of it at most)
                best = None
                for _ in range(12):
                    xs, x = [], first["x"]
                    for length in _lengths(width, count, lo, hi, rng)[:-1]:
                        x += length
                        xs.append(x)
                    near = min((abs(x - b) for x in xs for b in below), default=clear)
                    if best is None or near > best[0]:
                        best = (near, xs)
                    if near >= clear:
                        break
                cuts = [first] + [upright(x, ys[k], ys[k + 1]) for x in best[1]] + [last]
            for i in range(len(cuts) - 1):
                # a stone that lies against the top half of a jumper is never a jumper itself
                against = (i == 0 and cuts[0] is not left) or (i == len(cuts) - 2 and cuts[-1] is not right)
                stones.append({"l": cuts[i], "r": cuts[i + 1], "bottom": under, "top": None})
                row.append(("x" if against else "s", len(stones) - 1))
        jumpers = []
        if k < courses - 1:
            kinds = [kind for kind, _ in row]
            most = IRREGULAR_RUN
            jumpers = _pick_jumpers(kinds, most, rng)
            while jumpers is None:
                most += 1
                jumpers = _pick_jumpers(kinds, most, rng)
        chosen = set(jumpers)
        # the stretches of the line above this course, each over the stones between two jumpers
        course, stretch, last_off = [], [], None

        def close():
            nonlocal last_off
            if not stretch:
                return
            x0, x1 = stones[stretch[0]]["l"]["x"], stones[stretch[-1]]["r"]["x"]
            over = line(k + 1, x0, x1, last_off)
            last_off = over
            for index in stretch:
                stones[index]["top"] = over
            course.append(("free", stones[stretch[0]]["l"], stones[stretch[-1]]["r"], over, [stones[i]["r"]["x"] for i in stretch[:-1]]))
            del stretch[:]

        for i, (kind, index) in enumerate(row):
            if i in chosen:
                close()
                stone = stones[index]
                stone["l"]["y1"] = stone["r"]["y1"] = ys[k + 2]
                course.append(("B", index))
            else:
                stretch.append(index)
        close()

    for cut in [left, right] + [s[side] for s in stones for side in ("l", "r")]:
        if cut is not None and "slope" not in cut:
            tall = max(cut["y1"] - cut["y0"], 1e-6)
            cut["slope"] = shape.uniform(-1.0, 1.0) * amount * min(0.2, 0.3 * lo / tall) if cut["lean"] else 0.0
            cut["mid"] = (cut["y0"] + cut["y1"]) / 2.0

    def meet(cut, over):
        # x = cut.x + slope (y - mid) and y = over.y + tilt (x - over.x)
        s, t = cut["slope"], over["tilt"]
        x = (cut["x"] + s * (over["y"] - t * over["x"] - cut["mid"])) / (1.0 - s * t)
        return (x, over["y"] + t * (x - over["x"]))

    flags = []
    for stone in stones:
        cell = [meet(stone["l"], stone["bottom"]), meet(stone["r"], stone["bottom"]), meet(stone["r"], stone["top"]), meet(stone["l"], stone["top"])]
        if polygon_area(cell) <= 1e-9 or not is_convex(cell):
            continue
        outline = chipped_outline(cell, gap, amount, shape)
        if outline is None:
            continue
        piece = clip_convex(outline, turned)
        if piece:
            piece = _drop_short_edges(piece, 0.004)
        if piece and len(piece) >= 3 and polygon_area(piece) >= min_area:
            flags.append([(x * ca - y * sa, x * sa + y * ca) for x, y in piece])
            if len(flags) * IRREGULAR_FLAG_WEIGHT > MAX_FLAGS:
                raise ValueError(f"this irregular paving would lay more than {MAX_FLAGS // IRREGULAR_FLAG_WEIGHT} flags; use larger flags or a smaller region")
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
            thick = node.get("thickness")
            if wear > 0 and isinstance(thick, (int, float)) and not isinstance(thick, bool) and not thick > wear * IRREGULAR_TILT:
                raise ValueError(f"an irregular paving has to be thicker than irregular x {IRREGULAR_TILT} m ({round(wear * IRREGULAR_TILT, 6)} here): "
                                 "each stone's top tilts by up to that, and it has to stay above the stone's base")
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


def drawn_objects(node):
    """How many objects a build draws for one node of a checked plan, everything under it counted.

    A group is its children and a repeat its child at every place. A paving with a joint_material is two
    (its flags, and the bed that shows in its joints), a flagline is its line and each of its pennants, and
    a mesh is none: the build does not load one yet. Every other kind is one. This is the count
    set_build.py's builder places (SetBuilder.parts_of), worked out from the plan alone: a shot guide uses
    it to say how many drawn objects a leave_out removed, with nothing built to count.
    """
    kind = node.get("kind")
    if kind == "group":
        return sum(drawn_objects(child) for child in node.get("children") or [])
    if kind == "repeat":
        times, _ = repeat_layout(node.get("from"), node.get("to"), node.get("count"), node.get("spacing"), node.get("ends", "both"))
        return times * drawn_objects(node.get("child"))
    if kind == "paving":
        return 2 if node.get("joint_material") is not None else 1
    if kind == "flagline":
        return 1 + max(0, int(node.get("pennants") or 0))
    if kind == "mesh":
        return 0
    return 1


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
