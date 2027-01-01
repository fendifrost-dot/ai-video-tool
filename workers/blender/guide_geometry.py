"""The maths of a shot guide (method "shot-guide"): no Blender in it, so it is tested on its own.

A shot guide is one shot's camera move and blocking, rendered from a built set (README.md, "A shot guide").
It is a GUIDE: layout, positions, the camera's path. The final picture is generated from it later. This
module turns a guide spec (version 1) into numbers for every frame:

  camera_track    where the camera stands, where it looks and its lens on each frame
  person_track    where each person is on each frame
  stand_in_parts  a plain figure as closed solids (standing, seated cross-legged, or lying face down)
  card_corners    the upright card a take is shown on
  card_angle      how far the camera is from square-on to a card
  head_box        an estimate of where the head is in a take frame's matte
  face_width_px   how wide a face comes out in the rendered frame
  leave_out_of    the top-level objects of the set's plan a guide leaves out of its own render
  plan_without    the plan with those objects left out, and how many drawn objects that removed
  prop_track      where each prop is and how it is turned on each frame
  prop_keys       a moving prop's keys as Blender keys: values and the handles that make the same curve
  prop_mesh       a prop as one closed solid, standing on the centre of its bottom face

Metres, Z up. A heading is degrees about Z: 0 looks toward -Y and a positive heading turns toward +X, the
same as a built set's views. Frames count from 1, at 24 a second.

Nothing here frames anybody. A camera goes where its keys say: there is no cap on a move beyond the numbers
being numbers, and no rule about what it looks at.
"""
import hashlib
import math
import re

import set_geometry as G

VERSION = 1
FPS = 24
MAX_FRAMES = 480             # 20 seconds: the most one guide renders
MAX_KEYS = 120               # camera keys in one guide
MAX_PEOPLE = 60              # a long line of people down a hill needs more than a dozen (CMEW H2-01, 24 Dec 2026)
MAX_PATH_KEYS = 120          # position keys of one stand-in
SIZES = {"720x1280": (720, 1280), "1080x1920": (1080, 1920), "1280x720": (1280, 720), "1920x1080": (1920, 1080)}
DEFAULT_SIZE = "720x1280"
SENSOR = 36.0                # a focal length is millimetres on a frame 36 mm high (a built set's own convention)
FOCAL = (4.0, 2000.0)
REACH = 200000.0
HEIGHT = (0.3, 3.0)          # a person's standing height, metres
CARD_HEIGHT = (0.1, 20.0)    # a card's own height, metres
SHAKE_MAX = 5.0              # degrees
SHAKE_WAVES = ((0.7, 0.6), (1.9, 0.3), (4.3, 0.1))   # (cycles a second, share): the shares add up to 1
SHAKE_ROLL = 0.5             # the roll is this share of the pan and tilt
POSES = ("standing", "seated_cross_legged", "lying")
KINDS = ("stand_in", "take_card")
INTERPOLATIONS = ("linear", "smooth")
SEATED_TOP = 0.52            # a seated figure's crown is this share of its standing height above where it sits
CARD_WARN_DEGREES = 20.0     # past this the report warns that a flat card is seen from the side
FACE_MIN_PX = 96             # under this the report warns that the face is small in the frame
MAX_LEAVE_OUT = 20           # top-level objects of the set's plan one guide leaves out of its own render
# one of those names: the pattern a plan object's own name is held to (setPlan.mjs NAME, shotGuide.mjs NAME)
LEAVE_OUT_NAME = r"[A-Za-z0-9][A-Za-z0-9_.-]{0,39}"
MAX_PROPS = 12               # plain solids one guide adds (a box or a cylinder each)
MAX_PROP_KEYS = 240          # keys of one prop's path
PROP_KINDS = ("box", "cylinder")
PROP_SIZE = (0.01, 20.0)     # a box's side, a cylinder's height, metres
PROP_RADIUS = (0.005, 10.0)  # a cylinder's radius, metres
PROP_COLOUR = (0.55, 0.55, 0.55)
FACE_OF_HEAD = 0.8           # a face is taken as this share of the head's outline in the matte
HEAD_NECK = 0.85             # the neck is where the outline narrows to this share of the head's widest row
HEAD_SEARCH = 0.5            # the neck is looked for in this share of the outline, from its top
HEAD_NO_NECK = 0.15          # with no neck found, the head is taken as this share of the outline, from its top
VERTICAL = 0.9999            # a camera looking this close to straight up or down takes its right from +X


def _add(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def _sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _mul(a, k):
    return (a[0] * k, a[1] * k, a[2] * k)


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def _length(a):
    return math.sqrt(_dot(a, a))


def _unit(a):
    n = _length(a)
    if n < 1e-12:
        raise ValueError("a direction has no length")
    return (a[0] / n, a[1] / n, a[2] / n)


def _turn(v, axis, degrees):
    """v turned about a unit axis (Rodrigues)."""
    c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
    return _add(_add(_mul(v, c), _mul(_cross(axis, v), s)), _mul(axis, _dot(axis, v) * (1.0 - c)))


def _number(value, what, low=None, high=None):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError(f"{what} is not a number")
    if low is not None and value < low or high is not None and value > high:
        raise ValueError(f"{what} is outside {low} to {high}")
    return float(value)


def _point(value, what):
    if not isinstance(value, (list, tuple)) or len(value) != 3:
        raise ValueError(f"{what} is not three numbers")
    return tuple(_number(v, what, -REACH, REACH) for v in value)


def _whole(value, what, low, high):
    if isinstance(value, bool) or not isinstance(value, int) or value < low or value > high:
        raise ValueError(f"{what} is not a whole number from {low} to {high}")
    return value


def size_of(guide):
    """The guide's frame in pixels: one of the fixed sizes."""
    name = guide.get("size", DEFAULT_SIZE)
    if name not in SIZES:
        raise ValueError(f"the guide's size is not one of {', '.join(SIZES)}")
    return SIZES[name]


def check_guide(guide):
    """The guide's shape and its size limits, checked before anything is built. Returns (frames, people)."""
    if not isinstance(guide, dict):
        raise ValueError("the guide is not a record")
    if guide.get("version") != VERSION:
        raise ValueError(f"this build reads guide version {VERSION}; the guide says {guide.get('version')!r}")
    frames = _whole(guide.get("frames"), "frames", 1, MAX_FRAMES)
    size_of(guide)
    camera = guide.get("camera")
    if not isinstance(camera, dict) or not isinstance(camera.get("keys"), list) or not camera["keys"]:
        raise ValueError("the guide's camera has no keys")
    if len(camera["keys"]) > MAX_KEYS:
        raise ValueError(f"the camera has {len(camera['keys'])} keys; {MAX_KEYS} is the most")
    if camera.get("interpolation", "linear") not in INTERPOLATIONS:
        raise ValueError(f"the camera's interpolation is not one of {', '.join(INTERPOLATIONS)}")
    people = guide.get("people", [])
    if not isinstance(people, list) or len(people) > MAX_PEOPLE:
        raise ValueError(f"the guide's people are not a list of at most {MAX_PEOPLE}")
    names = set()
    for person in people:
        if not isinstance(person, dict) or not isinstance(person.get("name"), str) or person.get("kind") not in KINDS:
            raise ValueError("a person has no name or a kind that is not stand_in or take_card")
        if person["name"].lower() in names:
            raise ValueError(f"two people are named {person['name']}")
        names.add(person["name"].lower())
        if len(person.get("path") or []) > MAX_PATH_KEYS:
            raise ValueError(f"{person['name']}: its path has more than {MAX_PATH_KEYS} keys")
    props = guide.get("props", [])
    if not isinstance(props, list) or len(props) > MAX_PROPS:
        raise ValueError(f"the guide's props are not a list of at most {MAX_PROPS}")
    names = set()
    for prop in props:
        if not isinstance(prop, dict) or not isinstance(prop.get("name"), str) or prop.get("kind") not in PROP_KINDS:
            raise ValueError("a prop has no name or a kind that is not box or cylinder")
        if prop["name"].lower() in names:
            raise ValueError(f"two props are named {prop['name']}")
        names.add(prop["name"].lower())
        if len(prop.get("path") or []) > MAX_PROP_KEYS:
            raise ValueError(f"{prop['name']}: its path has more than {MAX_PROP_KEYS} keys")
    leave_out_of(guide)
    return frames, len(people)


# ---- what a guide leaves out of its set -----------------------------------------------------

def leave_out_of(guide):
    """The names a guide leaves out of its set (set.leave_out), in the guide's order: () when it names none.

    They are top-level objects of the set's plan, left out of this guide's own render and of nothing else.
    The list is at most MAX_LEAVE_OUT names, each once, each held to the pattern a plan object's own name is
    held to (LEAVE_OUT_NAME: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a
    digit), so a name no plan could have is refused before a plan is read. Only
    the list's shape is checked here: whether the plan has an object of each name is asked where there is a
    plan (plan_without). A mask-in reads a guide's camera and its take card and draws no set, so it checks
    the shape with the rest of the guide and never reads the names.
    """
    named = guide.get("set")
    if not isinstance(named, dict) or "leave_out" not in named:
        return ()
    names = named["leave_out"]
    if not isinstance(names, list) or len(names) > MAX_LEAVE_OUT:
        raise ValueError(f"set.leave_out is not a list of at most {MAX_LEAVE_OUT} names")
    out = []
    for name in names:
        # fullmatch: `$` alone would pass a name that ends in a line break
        if not isinstance(name, str) or not re.fullmatch(LEAVE_OUT_NAME, name, re.ASCII):
            raise ValueError("set.leave_out holds a name that is not an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit")
        if name in out:
            raise ValueError(f"set.leave_out names {_quoted(name)} twice")
        out.append(name)
    return tuple(out)


def _quoted(name):
    return '"' + "".join(c if c.isprintable() and c != '"' else "?" for c in str(name)) + '"'


def _holds_named(node, name, depth=0):
    """Whether an object of this name is somewhere under a plan node: in a group's children or a repeat's child."""
    if not isinstance(node, dict) or depth > 12:
        return False
    children = node.get("children")
    under = [*(children if isinstance(children, list) else []), node.get("child")]
    return any(isinstance(inner, dict) and (inner.get("name") == name or _holds_named(inner, name, depth + 1)) for inner in under)


def plan_without(plan, names):
    """A checked plan with the named top-level objects left out: (the plan to draw, what was left out).

    Each name is the `name` of a top-level object of the plan, and a group or a repeat goes with everything
    it makes. Only this render draws the set without them: the plan it was handed is not changed, and with
    no names the very same plan comes back. A name no top-level object has stops the job, and every such
    name is listed: it is never passed over. When the name is an object inside a top-level one, the words say
    which to name instead. Leaving out every object stops it too.

    What was left out is {"names": [...], "objects": n}: `objects` is how many drawn objects that removed
    (set_geometry.drawn_objects), the number the scene's own count of the set falls by. With no names it is
    None.
    """
    if not names:
        return plan, None
    top = plan["objects"]
    missing = [name for name in names if not any(node.get("name") == name for node in top)]
    if missing:
        inside = ""
        for name in missing:
            holder = next((node for node in top if isinstance(node.get("name"), str) and _holds_named(node, name)), None)
            if holder is not None:
                inside += f" {_quoted(name)} is inside {_quoted(holder['name'])}: name that."
        raise ValueError(f"the guide leaves out {', '.join(_quoted(name) for name in missing)}, and the set's plan has no top-level object of "
                         f"{'that name' if len(missing) == 1 else 'those names'}.{inside} set.leave_out names top-level objects of the plan, each by its name")
    kept = [node for node in top if node.get("name") not in names]
    if not kept:
        raise ValueError("the guide leaves out every object of the set's plan: there would be no set to draw")
    out = dict(plan)
    out["objects"] = kept
    removed = sum(G.drawn_objects(node) for node in top if node.get("name") in names)
    return out, {"names": list(names), "objects": removed}


def left_out_words(left):
    """What a render says of the objects it left out, in one sentence (shotGuide.mjs leftOutWords)."""
    count = left["objects"]
    return f"Left out of this render, as the guide asks: {', '.join(left['names'])}. That is {count} drawn object{'' if count == 1 else 's'} fewer than the plan lays out. The plan is not changed."


# ---- values along keys ----------------------------------------------------------------------

def _slopes(frames, values, smooth):
    """The slope at each key, a frame: 0 at both ends (the move starts and ends at rest), and at a key in
    between the two neighbouring slopes weighed by the other side's length, so no key is a corner."""
    n = len(frames)
    width = len(values[0])
    if not smooth or n < 2:
        return None
    out = [tuple(0.0 for _ in range(width))]
    for i in range(1, n - 1):
        before, after = frames[i] - frames[i - 1], frames[i + 1] - frames[i]
        out.append(tuple(((values[i][k] - values[i - 1][k]) / before * after + (values[i + 1][k] - values[i][k]) / after * before) / (before + after) for k in range(width)))
    out.append(tuple(0.0 for _ in range(width)))
    return out


def along(frames, values, frame, smooth=False):
    """The value at `frame` of a list of keys: held before the first key and after the last, and between two
    keys a straight line (linear) or a curve with no corner at a key (smooth). At a key it is the key's value."""
    if frame <= frames[0]:
        return tuple(values[0])
    if frame >= frames[-1]:
        return tuple(values[-1])
    i = max(k for k in range(len(frames)) if frames[k] <= frame)
    if frames[i] == frame:
        return tuple(values[i])
    span = frames[i + 1] - frames[i]
    t = (frame - frames[i]) / span
    a, b = values[i], values[i + 1]
    if not smooth:
        return tuple(a[k] + (b[k] - a[k]) * t for k in range(len(a)))
    slopes = _slopes(frames, values, True)
    h00, h10, h01, h11 = 2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, -2 * t ** 3 + 3 * t ** 2, t ** 3 - t ** 2
    return tuple(h00 * a[k] + h10 * span * slopes[i][k] + h01 * b[k] + h11 * span * slopes[i + 1][k] for k in range(len(a)))


def read_keys(keys, frames, what):
    """Keys in order of frame, each frame once and inside the guide. Returns the frame numbers."""
    out = []
    for i, key in enumerate(keys):
        if not isinstance(key, dict):
            raise ValueError(f"{what} key {i + 1} is not a record")
        frame = _whole(key.get("frame"), f"{what} key {i + 1}: its frame", 1, frames)
        if out and frame <= out[-1]:
            raise ValueError(f"{what} key {i + 1}: its frame {frame} does not come after the key before it")
        out.append(frame)
    return out


# ---- the camera -----------------------------------------------------------------------------

def aim_of(heading, tilt):
    """The unit direction a camera looks along for a heading and a tilt (a positive tilt looks down)."""
    h, t = math.radians(heading), math.radians(tilt)
    return (math.sin(h) * math.cos(t), -math.cos(h) * math.cos(t), -math.sin(t))


def axes_of(aim, roll=0.0):
    """The camera's three axes in the world as rows (right, up, back), for a direction it looks along.
    With no roll its right is level. A camera looking straight up or down takes its right from +X."""
    fwd = _unit(aim)
    right = (1.0, 0.0, 0.0) if abs(fwd[2]) > VERTICAL else _unit(_cross(fwd, (0.0, 0.0, 1.0)))
    up = _cross(right, fwd)
    if roll:
        right, up = _turn(right, fwd, roll), _turn(up, fwd, roll)
    return (right, up, (-fwd[0], -fwd[1], -fwd[2]))


def _phase(seed, channel, wave):
    digest = hashlib.sha256(f"shot-guide shake {int(seed)} {channel} {wave}".encode()).digest()
    return int.from_bytes(digest[:8], "big") / float(1 << 64)


def shake_at(shake, frame):
    """The handheld shake on one frame: (pan, tilt, roll) in degrees. The same seed gives the same shake.

    Each is a sum of three slow waves whose shares add up to 1, so a pan or a tilt never passes the
    amplitude and the roll never passes half of it. The camera turns; it does not move.
    """
    if not shake:
        return (0.0, 0.0, 0.0)
    amplitude = _number(shake.get("amplitude"), "shake.amplitude", 0.0, SHAKE_MAX)
    seed = _whole(shake.get("seed", 0), "shake.seed", 0, 2 ** 31 - 1)
    seconds = (frame - 1) / FPS
    out = []
    for channel in range(3):
        value = sum(share * math.sin(2.0 * math.pi * (rate * seconds + _phase(seed, channel, wave))) for wave, (rate, share) in enumerate(SHAKE_WAVES))
        out.append(value * amplitude * (SHAKE_ROLL if channel == 2 else 1.0))
    return tuple(out)


def camera_track(guide):
    """The camera on every frame: a list of {"at", "aim", "rotation", "focal", "shake"}, frame 1 first.

    `aim` is the unit direction it looks along and `rotation` its axes (right, up, back), both with the
    shake in them. `focal` is millimetres on a frame 36 mm high. Every key looks at a point (`look_at`) or
    every key gives a `heading` and a `tilt`: the two are not mixed in one move. A heading is read as a
    number, so 350 to 370 turns 20 degrees on and 350 to 10 turns 340 back.
    """
    frames, _people = check_guide(guide)
    camera = guide["camera"]
    keys = camera["keys"]
    at_frames = read_keys(keys, frames, "camera")
    smooth = camera.get("interpolation", "linear") == "smooth"
    places = [_point(key.get("at"), f"camera key {i + 1}: at") for i, key in enumerate(keys)]
    focals = [(_number(key.get("focal"), f"camera key {i + 1}: focal", FOCAL[0], FOCAL[1]),) for i, key in enumerate(keys)]
    looking = [key.get("look_at") is not None for key in keys]
    if any(looking) and not all(looking):
        raise ValueError("the camera's keys mix look_at with heading and tilt: every key gives one or the other")
    if all(looking):
        targets = [_point(key["look_at"], f"camera key {i + 1}: look_at") for i, key in enumerate(keys)]
        for i, (place, target) in enumerate(zip(places, targets)):
            if _length(_sub(target, place)) < 1e-6:
                raise ValueError(f"camera key {i + 1}: it looks at the point it stands on")
    else:
        turns = [(_number(key.get("heading"), f"camera key {i + 1}: heading", -36000.0, 36000.0), _number(key.get("tilt", 0.0), f"camera key {i + 1}: tilt", -90.0, 90.0)) for i, key in enumerate(keys)]
    shake = camera.get("shake")
    out = []
    for frame in range(1, frames + 1):
        place = along(at_frames, places, frame, smooth)
        if all(looking):
            target = along(at_frames, targets, frame, smooth)
            toward = _sub(target, place)
            # two keys can each look at a point away from the camera and still pass through each other between them
            aim = _unit(toward) if _length(toward) >= 1e-6 else out[-1]["aim"] if out else (0.0, -1.0, 0.0)
        else:
            heading, tilt = along(at_frames, turns, frame, smooth)
            aim = aim_of(heading, max(-90.0, min(90.0, tilt)))
        pan, tilt_by, roll = shake_at(shake, frame)
        right, up, _back = axes_of(aim)
        if pan or tilt_by:
            aim = _unit(_turn(_turn(aim, up, -pan), right, -tilt_by))
        out.append({"at": place, "aim": aim, "rotation": axes_of(aim, roll), "focal": along(at_frames, focals, frame, smooth)[0], "shake": (pan, tilt_by, roll)})
    return out


def focal_pixels(focal, frame_height):
    """A focal length in millimetres on a frame 36 mm high, in pixels of this frame."""
    return float(focal) * float(frame_height) / SENSOR


def project(point, at, rotation, focal_px, width, height):
    """Where a point of the world lands in the frame: (column, row, depth). Rows count from the top, and the
    depth is metres along the lens: at or under 0 the point is not in front of the camera."""
    right, up, back = rotation
    rel = _sub(point, at)
    depth = -_dot(rel, back)
    if depth <= 1e-9:
        return (None, None, depth)
    return (width / 2.0 + focal_px * _dot(rel, right) / depth, height / 2.0 - focal_px * _dot(rel, up) / depth, depth)


# ---- people ---------------------------------------------------------------------------------

def person_track(person, frames):
    """Where one person is on every frame: a list of (x, y, z, heading), frame 1 first.

    A person stands at `at`, or moves along `path`: keys of {"frame", "at"} and optionally "heading", joined
    by straight lines and held before the first key and after the last. Only the place and the heading
    change: a stand-in's limbs do not move, so someone on a path slides in their pose.
    """
    name = person.get("name")
    heading = _number(person.get("heading", 0.0), f"{name}: heading", -36000.0, 36000.0)
    path = person.get("path")
    if path is None:
        if person.get("at") is None and person.get("mark"):
            raise ValueError(f"{name}: it names mark \"{person['mark']}\" and was not given that mark's place. The guide reads the set plan's marks before it is drawn")
        place = _point(person.get("at"), f"{name}: at")
        return [(place[0], place[1], place[2], heading)] * frames
    if person.get("at") is not None:
        raise ValueError(f"{name}: it gives both at and path: a person stands at one place or moves along a path")
    if person.get("kind") != "stand_in":
        raise ValueError(f"{name}: only a stand_in moves along a path")
    if not isinstance(path, list) or len(path) < 2:
        raise ValueError(f"{name}: a path needs at least two keys")
    at_frames = read_keys(path, frames, f"{name}: path")
    values = []
    for i, key in enumerate(path):
        place = _point(key.get("at"), f"{name}: path key {i + 1}: at")
        values.append((place[0], place[1], place[2], heading if key.get("heading") is None else _number(key["heading"], f"{name}: path key {i + 1}: heading", -36000.0, 36000.0)))
    return [along(at_frames, values, frame) for frame in range(1, frames + 1)]


def _limb(p0, p1, r0, r1, sides=10):
    """A tapered round bar from p0 to p1, closed at both ends, faces wound to face outward."""
    axis = _unit(_sub(p1, p0))
    u = (1.0, 0.0, 0.0) if abs(axis[2]) > 0.999 else _unit(_cross(axis, (0.0, 0.0, 1.0)))
    v = _cross(axis, u)
    verts = []
    for centre, radius in ((p0, r0), (p1, r1)):
        for i in range(sides):
            ang = 2.0 * math.pi * i / sides
            verts.append(_add(centre, _add(_mul(u, radius * math.cos(ang)), _mul(v, radius * math.sin(ang)))))
    faces = [(i, (i + 1) % sides, sides + (i + 1) % sides, sides + i) for i in range(sides)]
    faces.append(tuple(range(sides - 1, -1, -1)))
    faces.append(tuple(range(sides, 2 * sides)))
    return verts, faces


def _ball(centre, radii, segments=12):
    verts, faces = G.sphere_mesh(1.0, segments)
    return [(centre[0] + v[0] * radii[0], centre[1] + v[1] * radii[1], centre[2] + v[2] * radii[2]) for v in verts], faces


def _block(lo, hi, top_scale=1.0):
    """A box from lo to hi; top_scale widens or narrows its top on X."""
    cx = (lo[0] + hi[0]) / 2.0
    hx = (hi[0] - lo[0]) / 2.0
    verts = [(cx - hx, lo[1], lo[2]), (cx + hx, lo[1], lo[2]), (cx + hx, hi[1], lo[2]), (cx - hx, hi[1], lo[2]),
             (cx - hx * top_scale, lo[1], hi[2]), (cx + hx * top_scale, lo[1], hi[2]), (cx + hx * top_scale, hi[1], hi[2]), (cx - hx * top_scale, hi[1], hi[2])]
    faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return verts, faces


def stand_in_parts(pose, height):
    """A plain figure as closed solids: a list of (part, verts, faces), in the figure's own metres.

    It stands or sits on Z 0 at its own origin and faces -Y (heading 0). `height` is the person's standing
    height. Standing, the crown is at `height`. Seated cross-legged, the crown is SEATED_TOP of it above
    where the figure sits, as a person's is. Lying, it is the standing figure laid face down along the way it
    faces: its middle is on its own origin, its head toward -Y (heading 0), its lowest point on Z 0. A nose and feet say which way it faces, from any side. The
    limbs are fixed: this is a figure to place, not one to animate.
    """
    if pose not in POSES:
        raise ValueError(f"a stand-in's pose is one of {', '.join(POSES)}")
    h = _number(height, "a stand-in's height", HEIGHT[0], HEIGHT[1])
    if pose == "lying":
        return _lying(stand_in_parts("standing", h), h)
    parts = []

    def add(name, mesh):
        parts.append((name, mesh[0], mesh[1]))

    crown = h if pose == "standing" else SEATED_TOP * h
    head = crown - 0.070 * h
    add("head", _ball((0.0, 0.0, head), (0.047 * h, 0.055 * h, 0.070 * h)))
    add("nose", _block((-0.008 * h, -0.070 * h, head - 0.022 * h), (0.008 * h, -0.045 * h, head + 0.008 * h)))
    add("neck", _limb((0.0, 0.0, crown - 0.190 * h), (0.0, 0.0, crown - 0.120 * h), 0.028 * h, 0.028 * h))
    shoulder = crown - 0.180 * h
    if pose == "standing":
        add("torso", _block((-0.095 * h, -0.060 * h, 0.470 * h), (0.095 * h, 0.060 * h, shoulder), 1.32))
        for side, sign in (("left", 1.0), ("right", -1.0)):
            add(f"leg_{side}", _limb((sign * 0.050 * h, 0.0, 0.040 * h), (sign * 0.050 * h, 0.0, 0.490 * h), 0.026 * h, 0.042 * h))
            add(f"foot_{side}", _block((sign * 0.050 * h - 0.026 * h, -0.110 * h, 0.0), (sign * 0.050 * h + 0.026 * h, 0.035 * h, 0.040 * h)))
            add(f"arm_{side}", _limb((sign * 0.170 * h, 0.0, 0.470 * h), (sign * 0.150 * h, 0.0, shoulder - 0.020 * h), 0.020 * h, 0.029 * h))
            add(f"hand_{side}", _ball((sign * 0.172 * h, 0.0, 0.445 * h), (0.020 * h, 0.026 * h, 0.032 * h), 8))
    else:
        add("torso", _block((-0.095 * h, -0.060 * h, 0.0), (0.095 * h, 0.060 * h, shoulder), 1.32))
        for side, sign in (("left", 1.0), ("right", -1.0)):
            hip, knee, ankle = (sign * 0.060 * h, -0.020 * h, 0.050 * h), (sign * 0.215 * h, -0.170 * h, 0.050 * h), (-sign * 0.050 * h, -0.215 * h, 0.040 * h)
            add(f"thigh_{side}", _limb(hip, knee, 0.046 * h, 0.036 * h))
            add(f"shin_{side}", _limb(knee, ankle, 0.036 * h, 0.026 * h))
            add(f"foot_{side}", _ball(ankle, (0.045 * h, 0.028 * h, 0.026 * h), 8))
            elbow, wrist = (sign * 0.175 * h, -0.030 * h, shoulder - 0.190 * h), (sign * 0.180 * h, -0.140 * h, 0.105 * h)
            add(f"arm_{side}", _limb(elbow, (sign * 0.150 * h, 0.0, shoulder - 0.020 * h), 0.024 * h, 0.029 * h))
            add(f"forearm_{side}", _limb(elbow, wrist, 0.024 * h, 0.020 * h))
            add(f"hand_{side}", _ball(wrist, (0.024 * h, 0.030 * h, 0.020 * h), 8))
    return parts


LYING_LIFT = 0.110           # a lying figure is lifted by its toes' reach (the standing figure's front edge), as a share of its height


def _lying(parts, h):
    """The standing figure turned a quarter turn about X so that it lies face down, head toward -Y, middle on
    the origin, lowest point (the toes) on Z 0. A turn, not a mirror: every part stays wound to face out."""
    def turn(v):
        return (v[0], h / 2.0 - v[2], v[1] + LYING_LIFT * h)
    return [(name, [turn(v) for v in verts], faces) for name, verts, faces in parts]


def placed(point, place):
    """A point of a figure's own space where the figure stands: turned by its heading, then moved to its place."""
    x, y, z, heading = place
    c, s = math.cos(math.radians(heading)), math.sin(math.radians(heading))
    return (x + point[0] * c - point[1] * s, y + point[0] * s + point[1] * c, z + point[2])


def parts_box(parts, place=(0.0, 0.0, 0.0, 0.0)):
    """The lowest and highest corner of a figure where it stands."""
    points = [placed(v, place) for _name, verts, _faces in parts for v in verts]
    return tuple(min(p[i] for p in points) for i in range(3)), tuple(max(p[i] for p in points) for i in range(3))


def facing_of(heading):
    """The level unit direction a person or a card faces for a heading."""
    return aim_of(heading, 0.0)


def card_corners(at, heading, height, aspect, anchor=(0.5, 1.0)):
    """An upright card: its four corners (bottom left, bottom right, top right, top left, as seen from in
    front), the middle of it and the direction it faces.

    `height` is the card's own height in metres and `aspect` its picture's width over its height. `anchor`
    is the point of the picture that stands on `at`, as shares from its left and from its top: (0.5, 1) is
    the middle of its bottom edge. Seen from in front the picture reads the right way round.
    """
    normal = facing_of(heading)
    across = _cross(_mul(normal, -1.0), (0.0, 0.0, 1.0))   # the viewer's right, standing in front of the card
    tall = float(height)
    wide = tall * float(aspect)

    def at_share(u, v):
        return _add(_add(at, _mul(across, (u - anchor[0]) * wide)), (0.0, 0.0, (anchor[1] - v) * tall))

    return {"corners": [at_share(0.0, 1.0), at_share(1.0, 1.0), at_share(1.0, 0.0), at_share(0.0, 0.0)], "centre": at_share(0.5, 0.5), "normal": normal,
            "across": across, "width": wide, "height": tall, "point": at_share}


def card_angle(camera_at, card):
    """Degrees between the way a card faces and the line from its middle to the camera: 0 is square-on,
    90 is edge-on, and past 90 the camera is behind the card and sees its picture mirrored."""
    toward = _sub(camera_at, card["centre"])
    if _length(toward) < 1e-9:
        return 0.0
    return math.degrees(math.acos(max(-1.0, min(1.0, _dot(_unit(toward), card["normal"])))))


# ---- the face in a take frame ---------------------------------------------------------------

def head_box(alpha):
    """An estimate of the head in a take frame's matte: {"u0", "u1", "v0", "v1", "found"} as shares of the
    frame from its left and its top, or None when the matte is empty.

    `alpha` is rows of numbers, top row first (a numpy array): 0.5 and above is him. Each row's width is its
    longest unbroken run of matte. From the top of the outline down, the head is the rows before the outline
    first narrows to HEAD_NECK of its widest row so far (the neck). When no neck shows in the top HEAD_SEARCH
    of the outline (a hood, a beard on a collar), the head is taken as the top HEAD_NO_NECK of it and
    `found` says so. A hand raised above the head is read as the head: this is an estimate.
    """
    import numpy as np

    mask = np.asarray(alpha) >= 0.5
    if mask.ndim != 2 or not mask.any():
        return None
    rows = np.flatnonzero(mask.any(axis=1))
    top, bottom = int(rows[0]), int(rows[-1])
    tall = bottom - top + 1
    runs = []
    for r in range(top, bottom + 1):
        line = np.concatenate(([0], mask[r].astype(np.int8), [0]))
        edges = np.flatnonzero(np.diff(line))
        starts, ends = edges[0::2], edges[1::2]
        if len(starts) == 0:
            runs.append((0, 0, 0))
            continue
        k = int(np.argmax(ends - starts))
        runs.append((int(ends[k] - starts[k]), int(starts[k]), int(ends[k])))
    widths = np.array([run[0] for run in runs], dtype=np.float64)
    window = max(1, int(round(0.02 * tall)))
    smooth = np.convolve(widths, np.ones(window) / window, mode="same") if window > 1 else widths
    limit = max(1, int(HEAD_SEARCH * tall))
    past_crown = max(1, int(math.ceil(0.04 * tall)))
    widest, widest_at, neck = 0.0, 0, None
    for i in range(min(limit, tall)):
        if smooth[i] > widest:
            widest, widest_at = float(smooth[i]), i
        elif i >= past_crown and smooth[i] <= HEAD_NECK * widest:
            neck = i
            break
    found = "the neck"
    if neck is None:
        neck = max(1, int(round(HEAD_NO_NECK * tall)))
        widest_at = int(np.argmax(smooth[:neck]))
        widest = float(smooth[widest_at])
        found = "the top of the outline: no neck was found"
    _run, start, end = runs[widest_at]
    middle = (start + end) / 2.0
    height, width = mask.shape
    return {"u0": (middle - widest / 2.0) / width, "u1": (middle + widest / 2.0) / width, "v0": top / height, "v1": (top + neck) / height, "found": found}


def face_width_px(card, box, share, at, rotation, focal_px, width, height):
    """How wide a face comes out in the rendered frame, in pixels, or None when it is not in front of the
    camera. `box` is head_box()'s; `share` is the face's width as a share of the CARD's width. The face is
    taken across the middle of the head, and its two ends are put through the camera."""
    u = (box["u0"] + box["u1"]) / 2.0
    v = (box["v0"] + box["v1"]) / 2.0
    ends = [project(card["point"](u + side * share / 2.0, v), at, rotation, focal_px, width, height) for side in (-1.0, 1.0)]
    if ends[0][0] is None or ends[1][0] is None:
        return None
    return math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1])


def face_share(box, stated=None):
    """The face's width as a share of the card's width, and where the number came from."""
    if stated is not None:
        return float(stated), "the guide's own face_width"
    return FACE_OF_HEAD * (box["u1"] - box["u0"]), f"the head's outline in the take's matte ({box['found']}), times {FACE_OF_HEAD}"


# ---- props ----------------------------------------------------------------------------------

def _turns(value, what):
    if value is None:
        return (0.0, 0.0, 0.0)
    if not isinstance(value, (list, tuple)) or len(value) != 3:
        raise ValueError(f"{what} is not three numbers")
    return tuple(_number(v, what, -36000.0, 36000.0) for v in value)


def prop_mesh(prop):
    """A prop as one closed solid: (verts, faces), centred on X and Y and standing on its base at Z 0, the way
    a box of the set's plan stands (set_geometry.box_mesh). So a prop's `at` is the centre of its bottom face,
    and it turns about that point."""
    name = prop.get("name")
    if prop.get("kind") == "box":
        size = prop.get("size")
        if not isinstance(size, (list, tuple)) or len(size) != 3:
            raise ValueError(f"{name}: its size is not three numbers")
        return G.box_mesh([_number(v, f"{name}: size", PROP_SIZE[0], PROP_SIZE[1]) for v in size])
    if prop.get("kind") == "cylinder":
        radius = _number(prop.get("radius"), f"{name}: radius", PROP_RADIUS[0], PROP_RADIUS[1])
        height = _number(prop.get("height"), f"{name}: height", PROP_SIZE[0], PROP_SIZE[1])
        return G.cylinder_mesh(radius, height, 24)
    raise ValueError(f"{name}: a prop is a box or a cylinder")


def _prop_values(prop, frames):
    """(key frames, (x, y, z, rx, ry, rz) at each key, smooth). A prop that stands still is one key."""
    name = prop.get("name")
    path = prop.get("path")
    if path is None:
        place = _point(prop.get("at"), f"{name}: at")
        return [1], [place + _turns(prop.get("rotate"), f"{name}: rotate")], False
    if prop.get("at") is not None or prop.get("rotate") is not None:
        raise ValueError(f"{name}: it gives at or rotate and a path: a prop stands at one place or moves along a path")
    if not isinstance(path, list) or len(path) < 2:
        raise ValueError(f"{name}: a path needs at least two keys")
    if prop.get("interpolation", "linear") not in INTERPOLATIONS:
        raise ValueError(f"{name}: its interpolation is not one of {', '.join(INTERPOLATIONS)}")
    at_frames = read_keys(path, frames, f"{name}: path")
    values = [_point(key.get("at"), f"{name}: path key {i + 1}: at") + _turns(key.get("rotate"), f"{name}: path key {i + 1}: rotate") for i, key in enumerate(path)]
    return at_frames, values, prop.get("interpolation", "linear") == "smooth"


def prop_track(prop, frames):
    """Where one prop is on every frame: a list of (x, y, z, rx, ry, rz), frame 1 first, the turns in degrees
    about X, Y and Z (Blender's XYZ order). Held before the first key and after the last; between keys a straight
    line (linear, the default) or the same curve with no corner a smooth camera move takes (along)."""
    at_frames, values, smooth = _prop_values(prop, frames)
    return [along(at_frames, values, frame, smooth) for frame in range(1, frames + 1)]


def prop_keys(prop, frames):
    """A prop's keys as Blender keys: {"smooth", "keys": [{"frame", "value", "left", "right"}]}.

    `value` is (x, y, z, rx, ry, rz) with the turns in degrees. For a smooth path `left` and `right` are each
    channel's two bezier handles as (frame, value): a third of the way to the key before and the key after, along
    the slope `along` gives that key. A bezier with its handles there is the very curve `along` draws, so Blender
    holds the prop where prop_track says on every frame. A linear path has no handles (None).
    """
    at_frames, values, smooth = _prop_values(prop, frames)
    slopes = _slopes(at_frames, values, True) if smooth and len(at_frames) > 1 else None
    out = []
    for i, (frame, value) in enumerate(zip(at_frames, values)):
        left = right = None
        if slopes is not None:
            before = (frame - at_frames[i - 1]) if i > 0 else (at_frames[1] - frame)
            after = (at_frames[i + 1] - frame) if i < len(at_frames) - 1 else (frame - at_frames[i - 1])
            left = tuple((frame - before / 3.0, value[k] - slopes[i][k] * before / 3.0) for k in range(6))
            right = tuple((frame + after / 3.0, value[k] + slopes[i][k] * after / 3.0) for k in range(6))
        out.append({"frame": frame, "value": tuple(value), "left": left, "right": right})
    return {"smooth": smooth, "keys": out}
