"""Writes the Meditate palace plan (built-set plan format 1) from the terrace plan.

usage: palace_plan.py <terrace_plan.json> <out.json> [--stills-only] [--textures]

One set, one set of metres. Z is up, the terrace floor is Z 0, he sits at about (0, 0.38) and faces +Y.
The terrace is fitted to the approved picture of camera 6547. Everything else is the layout recorded in
docs/videos/meditate/CONTEXT.md (10 Dec 2026): approach, gatehouse and lane, courtyard, guards' hall, terrace steps.
"""
import json
import math
import sys

SRC, OUT = sys.argv[1], sys.argv[2]
plan = json.load(open(SRC))
M = plan["materials"]
base = {o["name"]: o for o in plan["objects"]}
O = []

# ---- small makers ---------------------------------------------------------------------------

def r4(v):
    return [round(float(x), 4) for x in v]


def node(kind, name, at=None, rotate=None, **kw):
    n = {"name": name, "kind": kind}
    if at is not None:
        n["at"] = r4(at)
    if rotate is not None:
        n["rotate"] = r4(rotate)
    for k, v in kw.items():
        if v is not None:
            n[k] = v
    return n


def box(name, size, at, mat, rotate=None, bevel=None):
    return node("box", name, at, rotate, size=r4(size), material=mat, bevel=bevel)


def cyl(name, radius, height, at, mat, rotate=None, segments=16, radius_top=None):
    return node("cylinder", name, at, rotate, radius=radius, height=height, material=mat, segments=segments, radius_top=radius_top)


def lathe(name, profile, at, mat, rotate=None, segments=20, scale=None):
    return node("lathe", name, at, rotate, profile=[r4(p) for p in profile], material=mat, segments=segments, scale=scale)


def extrude(name, footprint, z0, height, mat, rotate=None, at_xy=(0, 0)):
    return node("extrude", name, [at_xy[0], at_xy[1], z0], rotate, footprint=[r4(p) for p in footprint], height=round(height, 4), material=mat)


def group(name, children, at=None, rotate=None):
    return node("group", name, at, rotate, children=children)


def repeat(name, child, a, b, count=None, spacing=None, ends=None, at=None, rotate=None):
    n = node("repeat", name, at, rotate, child=child, count=count, spacing=spacing, ends=ends)
    n["from"], n["to"] = r4(a), r4(b)
    return n


def paving(name, region, top, mat, flag, seed, angle=0, joint=0.014, thickness=0.06, jitter=0.006, bevel=0.006, joint_mat="joint_sand"):
    return node("paving", name, [0, 0, top - thickness], None, region=[r4(p) for p in region], flag=flag, joint=joint, thickness=thickness,
                material=mat, joint_material=joint_mat, height_jitter=jitter, bevel=bevel, seed=seed, angle=angle)


def rect(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


def flagline(name, a, b, sag, pennants, pennant=(0.16, 0.2)):
    n = node("flagline", name, sag=sag, pennants=pennants, pennant=list(pennant),
             colours=["flag_blue", "flag_white", "flag_red", "flag_green", "flag_yellow"], line_material="flag_line", line_radius=0.004)
    n["from"], n["to"] = r4(a), r4(b)
    return n


# ---- materials ------------------------------------------------------------------------------

M.update({
    "court_flag": {"kind": "stone_flags", "colour": [0.6, 0.57, 0.52], "colour2": [0.44, 0.42, 0.39], "roughness": 0.85, "scale": 0.6, "seed": 21, "variation": 0.55},
    "hall_slab": {"kind": "stone_flags", "colour": [0.5, 0.5, 0.5], "colour2": [0.68, 0.66, 0.62], "roughness": 0.7, "scale": 0.8, "seed": 22, "variation": 0.8},
    "step_stone": {"kind": "stone_flags", "colour": [0.5, 0.46, 0.4], "colour2": [0.36, 0.33, 0.29], "roughness": 0.9, "scale": 0.5, "seed": 23, "variation": 0.6},
    "rampart": {"kind": "stone_flags", "colour": [0.62, 0.58, 0.5], "colour2": [0.45, 0.41, 0.35], "roughness": 0.92, "scale": 0.9, "seed": 24, "variation": 0.6},
    "mud_wall": {"kind": "whitewash", "colour": [0.66, 0.57, 0.44], "roughness": 0.95, "scale": 1.2, "seed": 25, "stain": 0.5},
    "rock_near": {"kind": "rock_snow", "colour": [0.4, 0.36, 0.3], "snow_colour": [0.93, 0.94, 0.96], "roughness": 0.95, "scale": 6, "seed": 26, "snow_line": 5000, "snow_blend": 200, "snow_slope": 0.5},
    "red_lacquer": {"kind": "painted_wood", "colour": [0.5, 0.07, 0.05], "colour2": [0.3, 0.16, 0.1], "roughness": 0.45, "scale": 0.4, "seed": 27, "wear": 0.2},
    "lattice_red": {"kind": "painted_wood", "colour": [0.4, 0.1, 0.07], "colour2": [0.27, 0.16, 0.1], "roughness": 0.55, "scale": 0.2, "seed": 28, "wear": 0.3},
    "gold_backing": {"kind": "plain", "colour": [0.78, 0.6, 0.24], "roughness": 0.5, "metallic": 0.4},
    "beam_paint": {"kind": "painted_wood", "colour": [0.1, 0.16, 0.17], "colour2": [0.2, 0.13, 0.08], "roughness": 0.7, "scale": 0.3, "seed": 29, "wear": 0.45},
    "roof_tile": {"kind": "stone_flags", "colour": [0.2, 0.2, 0.21], "colour2": [0.13, 0.13, 0.14], "roughness": 0.8, "scale": 0.25, "seed": 30, "variation": 0.4},
    "lantern_paper": {"kind": "plain", "colour": [0.8, 0.08, 0.05], "roughness": 0.6, "emission": 0.35},
    "drum_skin": {"kind": "cloth", "colour": [0.82, 0.76, 0.62], "roughness": 0.6, "scale": 0.01, "seed": 3, "sheen": 0.1},
    "dais_wood": {"kind": "aged_wood", "colour": [0.33, 0.24, 0.17], "roughness": 0.8, "scale": 0.3, "seed": 31, "grain": 0.8},
    "joint_earth": {"kind": "plain", "colour": [0.3, 0.26, 0.21], "roughness": 0.97},
    "iron": {"kind": "plain", "colour": [0.3, 0.29, 0.28], "roughness": 0.55, "metallic": 0.5},
    "rack_wood": {"kind": "aged_wood", "colour": [0.55, 0.46, 0.36], "roughness": 0.85, "scale": 0.22, "seed": 12, "grain": 0.8},
    "cushion_white": {"kind": "cloth", "colour": [0.88, 0.87, 0.84], "roughness": 0.7, "scale": 0.004, "seed": 6, "sheen": 0.2},
})

# the terrace's stone and railing as the approved picture has them: pale flags, pale weathered wood
M["flagstone"].update({"colour": [0.72, 0.68, 0.6], "colour2": [0.58, 0.54, 0.47], "roughness": 0.92})
M["railing_wood"].update({"colour": [0.6, 0.5, 0.38], "roughness": 0.85})
# the far range is paler than rock so its shaded faces do not read black. It was set so before the tool had haze
# by distance; with --textures the plan now asks for haze too (below) and this has not been re-tuned against it
M["rock_and_snow"].update({"colour": [0.55, 0.52, 0.5], "snow_line": 1900, "snow_blend": 500})
M["crimson_silk"].update({"roughness": 0.9, "sheen": 0.05})
M["valley_floor"]["colour"] = [0.6, 0.57, 0.5]

TEX = "3ca10935-8c3d-4479-9a0c-8bfe8050840c/295ebf3f-3d92-449c-be13-e2b0f8b3fbc3/textures/"


def pbr(stem, size, scale, tint=None, bump=1.0, rough=None):
    """A scanned surface from the project's texture folder (Poly Haven, CC0): colour, roughness and an OpenGL normal.

    rough, when given, is one roughness for the whole surface in place of the scan's roughness picture: dry stone in
    low sun reads polished with the scan's own (mean 0.63)."""
    m = {"kind": "pbr", "base_colour": f"{TEX}{stem}_colour_{size}.jpg", "normal": f"{TEX}{stem}_normal_{size}.jpg",
         "scale": scale, "bump": bump}
    if rough is None:
        m["roughness_map"] = f"{TEX}{stem}_rough_{size}.jpg"
    else:
        m["roughness"] = rough
    if tint:
        m["tint"] = tint
    return m


if "--textures" in sys.argv:
    # scanned surfaces in place of the worked-out ones, where a scan is the same kind of surface
    M["flagstone"] = pbr("rock_boulder_dry", "4k", 1.0, [0.93, 0.9, 0.84], bump=1.6, rough=0.93)
    M["court_flag"] = pbr("rock_boulder_dry", "4k", 1.3, [0.86, 0.83, 0.78], bump=1.6, rough=0.93)
    # warmer than the scan: the approved picture's wall is a warm white (stills-only revision 16, job 93f0f710)
    M["whitewash"] = pbr("white_rough_plaster", "4k", 1.4, [1.0, 0.95, 0.87])
    M["red_band"] = pbr("red_plaster_weathered", "2k", 2.0, [0.8, 0.62, 0.6])
    # The racks and the railing: the two wood scans read grey (rough_wood, job 877fe898) and near black
    # (weathered_brown_planks with no tint, job 6878f6b3) beside the approved picture's warm weathered brown, and a
    # tint can only darken a scan. So the worked-out wood, in a warm brown read off that picture by the agent
    # (job 93f0f710). OBSERVED: the tone is closer; the surface is plainer than the picture's. Not judged by Fendi.
    M["railing_wood"] = {"kind": "aged_wood", "colour": [0.66, 0.5, 0.35], "roughness": 0.85, "scale": 0.22, "seed": 14, "grain": 0.8}
    M["rack_wood"] = {"kind": "aged_wood", "colour": [0.62, 0.47, 0.33], "roughness": 0.85, "scale": 0.22, "seed": 12, "grain": 0.8}
    M["timber"] = pbr("weathered_brown_planks", "4k", 1.2, [0.7, 0.62, 0.55])
    M["dais_wood"] = pbr("weathered_brown_planks", "4k", 1.6)
    M["crimson_silk"] = pbr("velour_velvet", "2k", 0.5, [0.62, 0.07, 0.08])
    # the earth in the terrace's joints: sandy and a little darker than the stones in the approved picture. The scan
    # (dry_ground_rocks) under a pale tint, small so its pebbles read at joint size; a plain colour read as a flat
    # band (job 877fe898). OBSERVED on job 93f0f710: sandy and textured, still a touch warm. Not judged by Fendi.
    M["joint_earth"] = pbr("dry_ground_rocks", "2k", 0.5, [0.8, 0.77, 0.72], rough=0.95)

# ---- the terrace, fitted to the approved terrace picture of camera 6547 ----------------------------
#
# Fitted 10 Dec 2026 by projecting these lines through camera 6547 (lens 1564.45 px on 1080, horizon at row 926 of
# 1920, 1.0 m above the floor) onto the approved still, and checked against the rack guides of cameras 6548 and
# 6549. The racks face camera 6547. The railing is low: its top rail is half the racks' top rail in that picture.

T_END = 4.0                      # the top of the steps: the terrace floor stops here
BACK_Y = -6.82                   # the back railing
RAIL_C = (1.80, BACK_Y)          # the valley railing's back corner
RAIL_SLOPE = -0.0434             # the valley railing closes in toward the steps: X per metre of Y
WALL_A = (-2.33, -7.8)           # the monastery's back corner, a metre beyond the back railing
SLOPE_A = 0.124                  # the wall line: X gained per metre of Y
A_END_Y = -0.6                   # the first block ends here; the second block's face stands back
B_X = -1.75                      # the second block's face: clear of cameras 6548 and 6549
COURT_Z = -2.4                   # the courtyard, 15 risers of 0.16 below the terrace
TOP = 7.0                        # the monastery's roof line above the terrace
RACK_Y = -3.72                   # both racks' line


def rail_x(y):
    return RAIL_C[0] + RAIL_SLOPE * (y - RAIL_C[1])


def wall_x(y):
    return WALL_A[0] + SLOPE_A * (y - WALL_A[1])


A_END_X = wall_x(A_END_Y)

for keep in ("cushion", "lower_building_2", "lower_building_3", "river_channel_1", "river_channel_2", "river_channel_3",
             "river_channel_4"):
    O.append(base[keep])
base["lower_building_2"]["at"][2] = -30.5
base["lower_building_3"]["at"][2] = -30.5
lb1 = base["lower_building_1"]
lb1["at"] = [-4.0, -22.0, -22]
O.append(lb1)
mountains = base["mountains"]
mountains["arc"] = [0, 360]
# the approved picture has the range far off: its peaks stand about ten degrees above the horizon
mountains.update({"distance": [9000, 24000], "height": [-420, 3200], "ridge": 4500, "segments": [160, 40]})
mountains["note"] = "Snow mountains all round: a camera behind him looks toward +Y too."
O.append(mountains)

door = base["door"]
DOOR_Y = -2.5
door["at"] = r4([wall_x(DOOR_Y), DOOR_Y, 0.0])
door["rotate"] = r4([0, 0, math.degrees(math.atan2(1, SLOPE_A))])
door["note"] = "A double door 1.1 m wide and 2.0 m tall in the terrace wall, where the approved picture has its dark opening."
O.append(door)

stupas = base["stupas"]
stupas["from"], stupas["to"] = [1.15, -5.9, 0], [-1.85, -5.9, 0]
stupas["note"] = "Two whitewashed stupas, 1.65 m tall with a spire, in front of the back railing as the approved picture has them."
O.append(stupas)

TERRACE_FLOORS = [("terrace_floor_back", [[rail_x(BACK_Y), BACK_Y], [rail_x(A_END_Y), A_END_Y], [A_END_X, A_END_Y], [wall_x(BACK_Y), BACK_Y]], 11),
                  ("terrace_floor_front", [[B_X, A_END_Y], [rail_x(A_END_Y), A_END_Y], [rail_x(T_END), T_END], [B_X, T_END]], 12)]
for floor_name, floor_region, floor_seed in TERRACE_FLOORS:
    if "--textures" in sys.argv:
        # the approved picture's floor: hand-laid angular slabs in courses across the terrace, 0.26 to 0.6 m along
        # the course and some two courses deep, corners cut and broken, joints of pale earth from 18 mm that open in
        # places, the earth 6 mm under the stones. Tops within 4 mm under and 9 mm over the floor's Z 0 (README, "Irregular paving").
        # Set by the agent beside that picture on a half-size render with plain materials (no scans); not judged by
        # Fendi.
        slabs = paving(floor_name, floor_region, 0, "flagstone", [0.26, 0.6], floor_seed, joint=0.018, jitter=0.005, bevel=0.004, joint_mat="joint_earth")
        slabs.update({"irregular": 1.0, "joint_depth": 0.006})
        O.append(slabs)
    else:
        O.append(paving(floor_name, floor_region, 0, "flagstone", [0.35, 0.7], floor_seed, joint=0.04, jitter=0.01, bevel=0.012, joint_mat="joint_earth"))

RAIL_TOP = 0.50                  # the top of the top rail
BALUSTER = [[0.02, 0], [0.02, 0.03], [0.032, 0.09], [0.018, 0.17], [0.028, 0.22], [0.018, 0.27], [0.032, 0.32], [0.02, 0.36], [0.02, 0.38]]


def railing(tag, a, b, ends="both"):
    """A low turned-baluster railing from a to b: posts with ball finials, a foot rail, a top rail."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = math.hypot(dx, dy)
    ang = math.degrees(math.atan2(dy, dx))
    mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    post = group(f"{tag}_post", [
        box(f"{tag}_post_shaft", [0.12, 0.12, 0.62], [0, 0, 0], "railing_wood", bevel=0.008),
        node("sphere", f"{tag}_post_finial", [0, 0, 0.68], radius=0.068, segments=16, material="railing_wood"),
    ], rotate=[0, 0, ang])
    out = [repeat(f"{tag}_posts", post, [a[0], a[1], 0], [b[0], b[1], 0], count=max(2, int(round(length / 0.95)) + 1), ends=ends)]
    out.append(repeat(f"{tag}_balusters", lathe(f"{tag}_baluster", BALUSTER, [0, 0, 0], "railing_wood", segments=10),
                      [a[0], a[1], 0.07], [b[0], b[1], 0.07], count=int(round(length / 0.148)) + 1))
    out.append(box(f"{tag}_top", [length, 0.075, 0.06], [mid[0], mid[1], RAIL_TOP - 0.06], "railing_wood", rotate=[0, 0, ang]))
    out.append(box(f"{tag}_foot", [length, 0.085, 0.075], [mid[0], mid[1], 0.0], "railing_wood", rotate=[0, 0, ang]))
    return out


RAIL_BACK = [rail_x(BACK_Y), BACK_Y]
O += railing("rail_left", RAIL_BACK, [rail_x(T_END), T_END])
O += railing("rail_back", RAIL_BACK, [wall_x(BACK_Y), BACK_Y], ends="end")

# prayer flags run along the rail tops and between the stupas, as in the approved pictures: no tall poles
O.append(flagline("flags_back", [1.15, -6.0, 0.92], [-1.85, -6.0, 0.92], 0.12, 20, pennant=(0.1, 0.13)))
for i, (y0, y1) in enumerate(((BACK_Y + 0.1, -4.4), (-3.0, -1.2), (-1.0, 1.6), (1.8, T_END - 0.1))):
    O.append(flagline(f"flags_left_{i + 1}", [rail_x(y0) - 0.02, y0, 0.66], [rail_x(y1) - 0.02, y1, 0.66], 0.07, int(round((y1 - y0) / 0.15)), pennant=(0.1, 0.13)))

SPEAR = [[0.012, 0], [0.03, 0.06], [0.018, 0.16], [0, 0.28]]
GLAIVE = [[0.012, 0], [0.05, 0.07], [0.046, 0.28], [0.02, 0.4], [0, 0.46]]
BROAD = [[0.014, 0], [0.07, 0.06], [0.066, 0.24], [0.03, 0.34], [0, 0.4]]
AXE = [[0, 0], [0.09, 0.05], [0.11, 0.12], [0.09, 0.19], [0, 0.24]]
FLAT = [1, 0.12, 1]              # a turned profile pressed flat: a blade


def weapon(tag, kind, dx, length, y=-0.07):
    """One polearm standing in a rack: its shaft from the floor, its head on top. length is the shaft's."""
    parts = [cyl(f"{tag}_shaft", 0.017, length, [dx, y, 0], "shaft_wood", segments=10)]
    if kind == "spear":
        parts.append(lathe(f"{tag}_head", SPEAR, [dx, y, length], "iron", segments=8))
    elif kind == "glaive":
        parts.append(box(f"{tag}_collar", [0.05, 0.03, 0.04], [dx, y, length - 0.02], "iron"))
        parts.append(lathe(f"{tag}_blade", GLAIVE, [dx + 0.02, y, length], "iron", segments=12, scale=FLAT))
    elif kind == "broad":
        parts.append(lathe(f"{tag}_blade", BROAD, [dx - 0.02, y, length - 0.03], "iron", segments=12, scale=FLAT))
    elif kind in ("halberd", "crescent"):
        side = 0.06 if kind == "halberd" else -0.06
        parts.append(lathe(f"{tag}_blade", AXE, [dx + side, y, length - 0.26], "iron", segments=12, scale=FLAT))
        parts.append(lathe(f"{tag}_spike", [[0.012, 0], [0, 0.3]], [dx, y, length], "iron", segments=8))
    elif kind == "trident":
        parts.append(box(f"{tag}_bar", [0.18, 0.02, 0.025], [dx, y, length - 0.02], "iron"))
        parts.append(repeat(f"{tag}_prongs", lathe(f"{tag}_prong", [[0.009, 0], [0.009, 0.26], [0, 0.33]], [0, 0, 0], "iron", segments=6),
                            [dx - 0.08, y, length], [dx + 0.08, y, length], count=3))
    else:                                                           # a plain staff with an iron cap
        parts.append(cyl(f"{tag}_cap", 0.022, 0.07, [dx, y, length], "iron", segments=10))
    return parts


def rack(name, at, width, weapons, rotate=0, sled=1.6, stars=5, post=0.13, tall=1.21):
    """A weapon rack as the approved picture has it: two heavy posts on long sleds with braces, a low rail and a
    thick top rail a metre up, throwing stars hung under it, the polearms standing behind the rails."""
    h = width / 2
    kids = []
    for s, x in (("a", -h), ("b", h)):
        kids.append(box(f"{name}_post_{s}", [post, post, tall], [x, 0, 0], "rack_wood", bevel=0.01))
        kids.append(box(f"{name}_sled_{s}", [post + 0.01, sled, 0.12 if sled > 1.0 else 0.08], [x, 0.05 if sled > 1.0 else 0, 0], "rack_wood", bevel=0.02))
        if sled > 1.0:
            kids.append(box(f"{name}_brace_front_{s}", [0.07, 0.07, 0.55], [x, 0.44, 0.08], "rack_wood", rotate=[40, 0, 0]))
            kids.append(box(f"{name}_brace_back_{s}", [0.07, 0.07, 0.55], [x, -0.44, 0.08], "rack_wood", rotate=[-40, 0, 0]))
    kids.append(box(f"{name}_rail_low", [width, 0.08, 0.09], [0, 0, 0.09], "rack_wood"))
    kids.append(box(f"{name}_rail_top", [width + 0.1, 0.09, 0.1], [0, 0, tall - 0.26], "rack_wood", bevel=0.008))
    for i in range(stars):
        x = -h + width * (i + 1) / (stars + 1)
        kids.append(cyl(f"{name}_star_cord_{i + 1}", 0.003, 0.1, [x, 0.03, tall - 0.36], "flag_line", segments=6))
        kids.append(cyl(f"{name}_star_{i + 1}", 0.045, 0.006, [x, 0.03, tall - 0.4], "iron", rotate=[90, 0, 0], segments=4))
    n = len(weapons)
    for i, (kind, length) in enumerate(weapons):
        pad = min(0.14, width / 4)
        dx = -h + pad + (width - 2 * pad) * (i / (n - 1) if n > 1 else 0.5)
        kids += weapon(f"{name}_{kind}_{i + 1}", kind, dx, length)
    return group(name, kids, at=at, rotate=[0, 0, rotate])


O.append(rack("rack_L", [1.06, RACK_Y, 0], 1.03, [("broad", 1.62), ("spear", 1.74), ("crescent", 1.78), ("trident", 1.66), ("glaive", 1.58), ("staff", 1.95)]))
O.append(rack("rack_R", [-1.21, RACK_Y, 0], 1.01, [("staff", 1.9), ("trident", 1.7), ("glaive", 1.56), ("halberd", 1.76), ("spear", 1.72), ("broad", 1.6)]))
# camera 6549's approved picture has a narrow stand of glaives against the valley railing beside him; cameras 6547,
# 6548 and 6550 do not see that stretch of the railing
SIDE_Y = 0.25
O.append(rack("rack_side", [rail_x(SIDE_Y) - 0.24, SIDE_Y, 0], 0.34, [("glaive", 1.6), ("broad", 1.78), ("glaive", 1.52)], rotate=90, sled=0.36, stars=2, post=0.08, tall=1.0))

# ---- buildings --------------------------------------------------------------------------------

def building(name, footprint, z0, top, faces, mat="whitewash"):
    """A whitewashed block. faces: (p, q, [window rows as (z, count)], door z or None); the outward side is on the left of p to q."""
    out = [extrude(name, footprint, z0, top - z0, mat)]
    for i, (p, q, rows, door) in enumerate(faces):
        dx, dy = q[0] - p[0], q[1] - p[1]
        length = math.hypot(dx, dy)
        nx, ny = -dy / length, dx / length
        ang = math.degrees(math.atan2(dy, dx))
        tag = f"{name}_f{i + 1}"

        def strip(t):
            return [p, q, [q[0] + nx * t, q[1] + ny * t], [p[0] + nx * t, p[1] + ny * t]]
        out.append(extrude(f"{tag}_band", strip(0.05), top - 1.0, 0.7, "red_band"))
        out.append(extrude(f"{tag}_eaves", strip(0.55), top - 0.3, 0.3, "timber"))
        for j, (z, count) in enumerate(rows):
            win = group(f"{tag}_w{j + 1}", [
                box(f"{tag}_w{j + 1}_frame", [0.8, 0.12, 1.1], [0, 0, 0], "timber"),
                box(f"{tag}_w{j + 1}_pane", [0.56, 0.13, 0.86], [0, 0, 0.12], "window_dark"),
                box(f"{tag}_w{j + 1}_lintel", [1.04, 0.2, 0.14], [0, 0, 1.1], "red_band"),
            ], rotate=[0, 0, ang])
            out.append(repeat(f"{tag}_row{j + 1}", win, [p[0], p[1], z], [q[0], q[1], z], count=count, ends="none"))
        if door is not None:
            mx, my = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
            out.append(group(f"{tag}_door", [
                box(f"{tag}_door_leaf", [1.1, 0.08, 2.0], [0, 0, 0], "door_wood"),
                box(f"{tag}_door_jamb_a", [0.14, 0.14, 2.0], [-0.62, 0, 0], "timber"),
                box(f"{tag}_door_jamb_b", [0.14, 0.14, 2.0], [0.62, 0, 0], "timber"),
                box(f"{tag}_door_lintel", [1.4, 0.18, 0.18], [0, 0, 2.0], "red_band"),
            ], at=[mx, my, door], rotate=[0, 0, ang]))
    return out


A_END = [A_END_X, A_END_Y]
O += building("monastery_a", [list(WALL_A), A_END, [-12, A_END_Y], [-12, WALL_A[1]]], COURT_Z, TOP, [
    (A_END, list(WALL_A), [(4.2, 2)], None),                       # the measured wall, facing the terrace
    (list(WALL_A), [-12, WALL_A[1]], [(1.0, 4), (4.2, 4)], None),  # facing the valley behind him
    ([B_X, A_END_Y], A_END, [], None),                             # the step between the two blocks
])
O += building("monastery_b", [[B_X, A_END_Y], [B_X, T_END], [-12, T_END], [-12, A_END_Y]], COURT_Z, TOP, [
    ([B_X, T_END], [B_X, A_END_Y], [(4.2, 2)], None),              # facing the terrace
    ([-7, T_END], [B_X, T_END], [(0.3, 3), (3.6, 3)], COURT_Z),    # facing the courtyard, beside the steps
])
O += building("west_range", rect(-12, T_END, -7, 24), COURT_Z, 6.2, [
    ([-7, 24], [-7, T_END], [(-0.9, 6), (2.6, 6)], COURT_Z),
])
O += building("west_gate_block", rect(-12, 24, -3.2, 34), COURT_Z, 4.8, [
    ([-3.2, 34], [-3.2, 24], [(-0.9, 3), (1.9, 3)], None),
    ([-3.2, 24], [-7, 24], [(-0.9, 1), (1.9, 1)], COURT_Z),
    ([-12, 34], [-3.2, 34], [(1.9, 3)], None),
])
O += building("east_gate_block", rect(3.2, 24, 15.8, 34), COURT_Z, 5.4, [
    ([3.2, 24], [3.2, 34], [(-0.9, 3), (2.2, 3)], None),
    ([15.8, 24], [3.2, 24], [(2.2, 4)], COURT_Z),
    ([3.2, 34], [15.8, 34], [(2.2, 4)], None),
    ([15.8, 34], [15.8, 24], [(2.2, 3)], None),
])

# ---- what it all stands on ----------------------------------------------------------------------

BASE_Z = -30.0
O.append(extrude("base_terrace", [[-12.2, BACK_Y - 0.12], [rail_x(BACK_Y) + 0.12, BACK_Y - 0.12], [rail_x(T_END) + 0.12, T_END], [-12.2, T_END]], BASE_Z, -0.06 - BASE_Z, "rampart"))
O.append(extrude("base_monastery_back", rect(-12.2, WALL_A[1] - 0.12, WALL_A[0] + 0.12, BACK_Y - 0.12), BASE_Z, -0.06 - BASE_Z, "rampart"))
O.append(extrude("base_palace", rect(-12.2, T_END, 15.8, 38), BASE_Z, COURT_Z - 0.06 - BASE_Z, "rampart"))
O.append(lathe("hill", [[640, -420], [250, -170], [90, -52], [30, -20], [22, -3.2], [0, -3.2]], [-14, 16, 0], "rock_near", segments=64, scale=[1, 1.25, 1]))
O.append(lathe("stair_ridge", [[640, -420], [220, -165], [62, -42], [34, -13.9], [24.5, -13.65], [0, -2.75]], [0, 41, 0], "rock_near", segments=64, scale=[0.5, 1, 1]))

# ---- the terrace steps ------------------------------------------------------------------------

RISE, TREAD, STEPS = 0.16, 0.35, 14
RUN = TREAD * STEPS
XL0, XL1, XR0, XR1 = B_X, -3.2, rail_x(T_END), 2.5


def flare(y):
    t = (y - T_END) / RUN
    return XL0 + (XL1 - XL0) * t, XR0 + (XR1 - XR0) * t


for i in range(STEPS):
    y0, y1 = T_END + TREAD * i, T_END + TREAD * (i + 1)
    (l0, r0), (l1, r1) = flare(y0), flare(y1)
    top = -RISE * (i + 1)
    O.append(extrude(f"terrace_step_{i + 1:02d}", [[l0, y0], [r0, y0], [r1, y1], [l1, y1]], COURT_Z, top - COURT_Z, "step_stone"))
run3 = math.hypot(RUN, XL1 - XL0)
pitch = math.degrees(math.atan2(-COURT_Z, run3))
for side, x0, x1 in (("a", XL0, XL1), ("b", XR0, XR1)):
    yaw = math.degrees(math.atan2(-(x1 - x0), RUN))
    length = math.sqrt(RUN ** 2 + (x1 - x0) ** 2 + COURT_Z ** 2)
    O.append(box(f"terrace_step_cheek_{side}", [0.32, length, 0.5], [(x0 + x1) / 2, T_END + RUN / 2, COURT_Z / 2 - 0.2], "whitewash", rotate=[-pitch, 0, yaw]))

# ---- the courtyard ------------------------------------------------------------------------------

O.append(paving("court_floor", rect(-7, T_END, 6.5, 24), COURT_Z, "court_flag", [0.5, 1.1], 31))
O.append(paving("lane_floor", rect(-3.2, 24, 3.2, 34), COURT_Z, "court_flag", [0.5, 1.1], 32))
O.append(paving("gate_floor", rect(-1.2, 34, 1.2, 38), COURT_Z, "court_flag", [0.45, 0.9], 33))
O.append(box("court_parapet", [10.15, 0.35, 0.9], [6.525, T_END + 0.175, COURT_Z], "whitewash"))
O.append(flagline("court_flags_a", [-7, 8, 6.0], [6.6, 9, 2.6], 0.9, 60))
O.append(flagline("court_flags_b", [-7, 17, 6.0], [6.6, 16, 2.6], 0.9, 60))
O.append(flagline("court_flags_c", [-3.2, 27, 4.6], [3.2, 30, 5.2], 0.5, 28))

# ---- the guards' hall (the red-pillar hall of the kept clips) -------------------------------------

HX0, HX1, HY0, HY1 = 6.5, 15.8, 5.0, 21.5
HZ = COURT_Z + 0.3                  # its floor, two steps above the courtyard
WALL_X = 11.6                       # the lattice wall between the hall and the cliff gallery
CEIL = 4.4                          # the beams' underside above the floor
hall_len, hall_mid = HY1 - HY0, (HY0 + HY1) / 2

O.append(extrude("hall_podium", rect(HX0, HY0 - 1.0, HX1, HY1), COURT_Z - 0.06, 0.3, "rampart"))
O.append(paving("hall_floor", rect(HX0, HY0, WALL_X, HY1), HZ, "hall_slab", [0.6, 1.5], 41, angle=90, jitter=0.002, bevel=0.004))
O.append(paving("gallery_floor", rect(WALL_X, HY0 - 1.0, HX1, HY1), HZ, "hall_slab", [0.6, 1.5], 42, angle=90, jitter=0.002, bevel=0.004))
O.append(box("hall_step_low", [0.7, hall_len, 0.15], [HX0 - 0.35, hall_mid, COURT_Z], "step_stone"))
O.append(box("hall_step_high", [0.35, hall_len, 0.3], [HX0 - 0.175, hall_mid, COURT_Z], "step_stone"))


def column(tag):
    return group(f"{tag}_col", [
        lathe(f"{tag}_col_base", [[0.34, 0], [0.34, 0.08], [0.27, 0.2], [0.24, 0.26]], [0, 0, 0], "step_stone", segments=20),
        cyl(f"{tag}_col_shaft", 0.2, CEIL - 0.26, [0, 0, 0.26], "red_lacquer", segments=24),
        box(f"{tag}_col_cap", [0.5, 0.5, 0.16], [0, 0, CEIL - 0.16], "beam_paint"),
    ])


for tag, x in (("hall_front", HX0 + 0.4), ("hall_mid", 9.2), ("gallery_edge", HX1 - 0.4)):
    O.append(repeat(f"{tag}_cols", column(tag), [x, HY0 + 0.3, HZ], [x, HY1 - 0.3, HZ], count=6))
    O.append(box(f"{tag}_beam", [0.3, hall_len + 0.6, 0.36], [x, hall_mid, HZ + CEIL], "beam_paint"))
O.append(repeat("hall_cross_beams", box("hall_cross_beam", [HX1 - HX0, 0.26, 0.3], [0, 0, 0], "beam_paint"),
                [(HX0 + HX1) / 2, HY0 + 0.3, HZ + CEIL + 0.36], [(HX0 + HX1) / 2, HY1 - 0.3, HZ + CEIL + 0.36], count=6))
O.append(repeat("hall_joists", box("hall_joist", [HX1 - HX0, 0.1, 0.14], [0, 0, 0], "beam_paint"),
                [(HX0 + HX1) / 2, HY0, HZ + CEIL + 0.66], [(HX0 + HX1) / 2, HY1, HZ + CEIL + 0.66], spacing=0.55))
O.append(box("hall_ceiling", [HX1 - HX0 + 0.4, hall_len + 0.4, 0.08], [(HX0 + HX1) / 2, hall_mid, HZ + CEIL + 0.8], "dais_wood"))

# the roof: two tiled slopes over a ridge that runs the hall's length, and a gable at each end
RIDGE_X, EAVE = (HX0 + HX1) / 2, 1.0
half = (HX1 - HX0) / 2 + EAVE
roof_z0, roof_rise = HZ + CEIL + 0.88, 2.3
slope = math.hypot(half, roof_rise)
tilt = math.degrees(math.atan2(roof_rise, half))
for side, sgn in (("court", -1), ("valley", 1)):
    O.append(box(f"hall_roof_{side}", [slope, hall_len + 2.0, 0.16], [RIDGE_X + sgn * half / 2, hall_mid, roof_z0 + roof_rise / 2], "roof_tile", rotate=[0, sgn * tilt, 0]))
O.append(box("hall_roof_ridge", [0.3, hall_len + 2.0, 0.26], [RIDGE_X, hall_mid, roof_z0 + roof_rise], "roof_tile"))
for end, y in (("south", HY0 - 0.05), ("north", HY1 + 0.2)):
    O.append(extrude(f"hall_gable_{end}", [[-(half - EAVE), 0], [half - EAVE, 0], [0, roof_rise * (half - EAVE) / half]], 0, 0.15, "whitewash", rotate=[90, 0, 0], at_xy=(RIDGE_X, y)))
    O[-1]["at"] = r4([RIDGE_X, y, roof_z0])

# the lattice wall: red lattice doors over gold backing below, whitewash above
PANEL_H, PANEL_W = 2.6, 1.1


def panel(tag):
    """One lattice door, 1.1 m wide, hinged at its own X 0 and running along +X."""
    w = PANEL_W
    return [
        box(f"{tag}_back", [w - 0.1, 0.02, PANEL_H - 0.1], [w / 2, 0, 0.05], "gold_backing"),
        box(f"{tag}_stile_a", [0.07, 0.07, PANEL_H], [0.035, 0, 0], "lattice_red"),
        box(f"{tag}_stile_b", [0.07, 0.07, PANEL_H], [w - 0.035, 0, 0], "lattice_red"),
        box(f"{tag}_rail_foot", [w, 0.07, 0.08], [w / 2, 0, 0], "lattice_red"),
        box(f"{tag}_rail_mid", [w, 0.07, 0.08], [w / 2, 0, 0.92], "lattice_red"),
        box(f"{tag}_rail_head", [w, 0.07, 0.08], [w / 2, 0, PANEL_H - 0.08], "lattice_red"),
        box(f"{tag}_kick", [w - 0.14, 0.05, 0.84], [w / 2, 0, 0.08], "lattice_red"),
        repeat(f"{tag}_uprights", box(f"{tag}_upright", [0.025, 0.04, PANEL_H - 1.08], [0, 0, 0], "lattice_red"),
               [0.07, 0, 1.0], [w - 0.07, 0, 1.0], count=6, ends="none"),
        repeat(f"{tag}_bars", box(f"{tag}_bar", [w - 0.14, 0.04, 0.025], [0, 0, 0], "lattice_red"),
               [w / 2, 0, 1.0], [w / 2, 0, PANEL_H - 0.08], count=8, ends="none"),
    ]


# fifteen door widths along the wall; the fifth and the eleventh pair stand open
wall_y = [HY0 + PANEL_W * k for k in range(16)]
runs = (("a", 0, 4), ("b", 6, 10), ("c", 12, 15))
for tag, k0, k1 in runs:
    O.append(repeat(f"lattice_{tag}", group(f"lattice_{tag}_door", panel(f"lattice_{tag}"), rotate=[0, 0, 90]),
                    [WALL_X, wall_y[k0], HZ], [WALL_X, wall_y[k1 - 1], HZ], count=k1 - k0))
for tag, k in (("open_1", 4), ("open_2", 10)):
    O.append(group(f"lattice_{tag}_a", panel(f"lattice_{tag}_a"), at=[WALL_X, wall_y[k], HZ], rotate=[0, 0, 12]))
    O.append(group(f"lattice_{tag}_b", panel(f"lattice_{tag}_b"), at=[WALL_X, wall_y[k + 2], HZ], rotate=[0, 0, -12]))
O.append(repeat("lattice_posts", box("lattice_post", [0.16, 0.16, CEIL], [0, 0, 0], "red_lacquer"),
                [WALL_X, wall_y[0], HZ], [WALL_X, wall_y[14], HZ], count=8))
O.append(box("lattice_post_end", [0.16, 0.16, CEIL], [WALL_X, HY1, HZ], "red_lacquer"))
O.append(box("lattice_wall_over", [0.14, hall_len, CEIL - PANEL_H], [WALL_X, hall_mid, HZ + PANEL_H], "whitewash"))
O.append(box("hall_wall_north", [WALL_X - HX0, 0.3, CEIL], [(HX0 + WALL_X) / 2, HY1 + 0.15, HZ], "whitewash"))
O.append(box("gallery_wall_north", [HX1 - WALL_X, 0.3, CEIL], [(WALL_X + HX1) / 2, HY1 + 0.15, HZ], "whitewash"))

# red paper lanterns under the front beam and along the gallery


def lantern(tag):
    return group(f"{tag}_lantern", [
        cyl(f"{tag}_cord", 0.006, 0.55, [0, 0, 0.5], "flag_line", segments=6),
        cyl(f"{tag}_cap_top", 0.07, 0.04, [0, 0, 0.46], "stupa_gold", segments=12),
        lathe(f"{tag}_body", [[0.07, 0], [0.16, 0.06], [0.21, 0.18], [0.21, 0.28], [0.16, 0.4], [0.07, 0.46]], [0, 0, 0], "lantern_paper", segments=16),
        cyl(f"{tag}_cap_foot", 0.07, 0.04, [0, 0, -0.04], "stupa_gold", segments=12),
        cyl(f"{tag}_tassel", 0.02, 0.3, [0, 0, -0.34], "flag_red", segments=8),
    ])


for tag, x in (("hall", HX0 + 0.95), ("gallery", HX1 - 0.95)):
    O.append(repeat(f"{tag}_lanterns", lantern(tag), [x, HY0 + 1.9, HZ + CEIL - 1.05], [x, HY1 - 1.9, HZ + CEIL - 1.05], count=5))

# the big drum on its stand, at the hall's north end
drum = [
    lathe("drum_barrel", [[0.52, 0], [0.63, 0.2], [0.67, 0.45], [0.63, 0.7], [0.52, 0.9]], [-0.45, 0, 1.55], "red_lacquer", rotate=[0, 90, 0], segments=28),
    cyl("drum_skin_a", 0.52, 0.02, [-0.47, 0, 1.55], "drum_skin", rotate=[0, 90, 0], segments=28),
    cyl("drum_skin_b", 0.52, 0.02, [0.45, 0, 1.55], "drum_skin", rotate=[0, 90, 0], segments=28),
]
for sx in (-1, 1):
    for sy in (-1, 1):
        drum.append(box(f"drum_leg_{'ab'[(sx + 1) // 2]}{'ab'[(sy + 1) // 2]}", [0.1, 0.1, 1.5], [0.4 * sx, 0.62 * sy, 0], "aged_stand"))
    drum.append(box(f"drum_stretcher_{'ab'[(sx + 1) // 2]}", [0.08, 1.34, 0.08], [0.4 * sx, 0, 0.25], "aged_stand"))
for sy in (-1, 1):
    drum.append(box(f"drum_cradle_{'ab'[(sy + 1) // 2]}", [0.9, 0.08, 0.1], [0, 0.62 * sy, 0.82], "aged_stand"))
M["aged_stand"] = {"kind": "aged_wood", "colour": [0.24, 0.14, 0.09], "roughness": 0.6, "scale": 0.2, "seed": 33, "grain": 0.6}
O.append(group("drum", drum, at=[8.3, HY1 - 2.2, HZ]))

# the weapon rack at the lattice wall, beside a red column (the kept pickup clip)
O.append(group("hall_rack", [
    box("hall_rack_upright_a", [0.07, 0.07, 1.15], [-0.75, 0, 0], "timber"),
    box("hall_rack_upright_b", [0.07, 0.07, 1.15], [0.75, 0, 0], "timber"),
    box("hall_rack_foot_a", [0.09, 0.45, 0.06], [-0.75, 0, 0], "timber"),
    box("hall_rack_foot_b", [0.09, 0.45, 0.06], [0.75, 0, 0], "timber"),
    box("hall_rack_rail_low", [1.57, 0.06, 0.06], [0, 0, 0.35], "timber"),
    box("hall_rack_rail_high", [1.57, 0.06, 0.06], [0, 0, 1.05], "timber"),
    repeat("hall_rack_staffs", cyl("hall_rack_staff", 0.017, 1.9, [0, 0, 0], "shaft_wood", rotate=[4, 0, 0], segments=10),
           [-0.62, 0.05, 0.02], [0.62, 0.05, 0.02], count=8),
], at=[WALL_X - 0.4, HY0 + 7.2, HZ], rotate=[0, 0, 90]))

# the cliff side of the gallery: a low wooden rail over the retaining wall, and the dais at its north end
gal_y0 = HY0 - 1.0
O.append(repeat("gallery_rail_posts", box("gallery_rail_post", [0.1, 0.1, 0.85], [0, 0, 0], "railing_wood"),
                [HX1 - 0.12, gal_y0, HZ], [HX1 - 0.12, HY1, HZ], spacing=1.65))
for nm, z in (("gallery_rail_top", 0.78), ("gallery_rail_mid", 0.4)):
    O.append(box(nm, [0.07, HY1 - gal_y0, 0.07], [HX1 - 0.12, (gal_y0 + HY1) / 2, HZ + z], "railing_wood"))
O.append(repeat("gallery_end_posts", box("gallery_end_post", [0.1, 0.1, 0.85], [0, 0, 0], "railing_wood"),
                [WALL_X + 0.3, gal_y0 + 0.1, HZ], [HX1 - 0.12, gal_y0 + 0.1, HZ], count=4))
O.append(box("gallery_end_rail", [HX1 - WALL_X - 0.4, 0.07, 0.07], [(WALL_X + HX1) / 2, gal_y0 + 0.1, HZ + 0.78], "railing_wood"))
O.append(box("dais", [3.2, 2.6, 0.32], [13.7, HY1 - 1.5, HZ], "dais_wood", bevel=0.01))
O.append(repeat("dais_planks", box("dais_plank_gap", [0.012, 2.6, 0.004], [0, 0, 0], "window_dark"),
                [12.3, HY1 - 1.5, HZ + 0.32], [15.1, HY1 - 1.5, HZ + 0.32], count=9))
O.append(box("dais_cushion", [0.75, 0.6, 0.1], [13.7, HY1 - 1.9, HZ + 0.32], "cushion_white", bevel=0.03))

# the lookout between the hall and the gate block, on the cliff edge
O.append(paving("lookout_floor", rect(6.5, HY1 + 0.3, 15.8, 24), COURT_Z, "court_flag", [0.5, 1.0], 43))
O.append(box("lookout_parapet", [0.4, 2.2, 1.0], [15.6, 22.9, COURT_Z], "whitewash"))

# ---- the gatehouse ------------------------------------------------------------------------------

GZ, G_OPEN, G_TOP = COURT_Z, 3.0, 4.4
O.append(extrude("gate_pier_west", rect(-3.2, 34, -1.2, 38), GZ, G_TOP - GZ, "whitewash"))
O.append(extrude("gate_pier_east", rect(1.2, 34, 3.2, 38), GZ, G_TOP - GZ, "whitewash"))
O.append(extrude("gate_over", rect(-1.2, 34, 1.2, 38), GZ + G_OPEN, G_TOP - GZ - G_OPEN, "whitewash"))
for face, y in (("in", 33.94), ("out", 38.06)):
    O.append(box(f"gate_lintel_{face}", [3.4, 0.14, 0.5], [0, y, GZ + G_OPEN], "red_band"))
    O.append(box(f"gate_band_{face}", [6.5, 0.1, 0.7], [0, y, G_TOP - 1.0], "red_band"))
    O.append(repeat(f"gate_jambs_{face}", box(f"gate_jamb_{face}", [0.22, 0.2, G_OPEN], [0, 0, 0], "timber"), [-1.2, y, GZ], [1.2, y, GZ], count=2))
O.append(box("gate_leaf_west", [1.2, 0.09, 2.9], [-1.14, 37.2, GZ], "door_wood", rotate=[0, 0, -80]))
O.append(box("gate_leaf_east", [1.2, 0.09, 2.9], [1.14, 37.2, GZ], "door_wood", rotate=[0, 0, 80]))
O.append(box("gate_roof_eaves", [7.4, 5.0, 0.25], [0, 36, G_TOP - 0.3], "timber"))
# the watch walk on the gatehouse roof: a parapet on the outer side and a post at each corner
O.append(box("watch_parapet_out", [6.4, 0.35, 0.9], [0, 37.8, G_TOP], "whitewash"))
O.append(box("watch_parapet_west", [0.35, 3.6, 0.9], [-3.0, 36, G_TOP], "whitewash"))
O.append(box("watch_parapet_east", [0.35, 3.6, 0.9], [3.0, 36, G_TOP], "whitewash"))
O.append(repeat("watch_posts", group("watch_post", [
    box("watch_post_body", [0.9, 0.9, 2.1], [0, 0, 0], "whitewash"),
    box("watch_post_band", [0.96, 0.96, 0.3], [0, 0, 1.75], "red_band"),
    box("watch_post_roof", [1.3, 1.3, 0.14], [0, 0, 2.1], "timber"),
    lathe("watch_post_finial", [[0.07, 0], [0.09, 0.12], [0.05, 0.3], [0, 0.42]], [0, 0, 2.24], "stupa_gold", segments=12),
]), [-2.55, 37.35, G_TOP], [2.55, 37.35, G_TOP], count=2))

# ---- the approach: the landing outside the gate and the mountain stair ----------------------------

LAND_Y, S_RISE, S_TREAD, S_STEPS = 41.0, 0.17, 0.38, 64
s_run, s_drop = S_TREAD * S_STEPS, S_RISE * S_STEPS
O.append(extrude("gate_landing", rect(-3.4, 38, 3.4, LAND_Y), -9.0, COURT_Z + 9.0, "step_stone"))
O.append(repeat("stair_steps", box("stair_step", [3.2, S_TREAD + 0.04, 3.0], [0, 0, -3.0], "step_stone", bevel=0.015),
                [0, LAND_Y + S_TREAD / 2, COURT_Z - S_RISE], [0, LAND_Y + s_run - S_TREAD / 2, COURT_Z - s_drop], count=S_STEPS))
s_pitch = math.degrees(math.atan2(s_drop, s_run))
s_len = math.hypot(s_run, s_drop)
for side, x in (("west", -1.85), ("east", 1.85)):
    O.append(box(f"stair_wall_{side}", [0.5, s_len, 2.2], [x, LAND_Y + s_run / 2, COURT_Z - s_drop / 2 - 1.65], "mud_wall", rotate=[-s_pitch, 0, 0]))
    O.append(box(f"landing_wall_{side}", [0.5, LAND_Y - 38, 0.9], [x * 1.7, (38 + LAND_Y) / 2, COURT_Z], "mud_wall"))
    O.append(repeat(f"stair_poles_{side}", cyl(f"stair_pole_{side}", 0.03, 2.6, [0, 0, 0], "railing_wood", segments=8),
                    [x * 1.35, LAND_Y + 0.5, COURT_Z - 0.4], [x * 1.35, LAND_Y + s_run - 0.5, COURT_Z - s_drop - 0.4], count=4))
    for k in range(3):
        ya = LAND_Y + 0.5 + (s_run - 1.0) * k / 3
        yb = LAND_Y + 0.5 + (s_run - 1.0) * (k + 1) / 3
        za = COURT_Z - 0.4 - s_drop * k / 3 + 2.5
        zb = COURT_Z - 0.4 - s_drop * (k + 1) / 3 + 2.5
        O.append(flagline(f"stair_flags_{side}_{k + 1}", [x * 1.35, ya, za], [x * 1.35, yb, zb], 0.5, 44))
O.append(extrude("stair_foot", rect(-4, LAND_Y + s_run, 4, LAND_Y + s_run + 6), COURT_Z - s_drop - 3.0, 3.0, "step_stone"))

# ---- sky, ground, cameras -----------------------------------------------------------------------

plan["objects"] = O
plan["ground"]["radius"] = 30000
views = {v["name"]: v for v in plan["views"]}


def look(name, at, target, focal=1000.0):
    return {"name": name, "at": r4(at), "look_at": r4(target), "focal": focal, "focal_width": 1080, "frame": [1080, 1920]}


plan["views"] = [views["6547"], views["6548"], views["6549"], views["6550"],
                 look("over_his_shoulder", [0.5, -1.3, 1.45], [0, 14, -2.2], 900),
                 look("court_to_terrace", [0.5, 21, -0.8], [0, 0.4, 0.5], 900),
                 look("court_to_gate", [-1.5, 11, -0.9], [0, 34, -0.6], 900),
                 look("hall_from_court", [3.6, 10, -0.8], [10.5, 17, -0.6], 800),
                 look("gallery_from_dais", [13.7, 20.9, -0.75], [13.5, 6, -1.3], 800),
                 look("stair_to_gate", [0.4, 62, -10.4], [0, 38, 0.5], 900),
                 look("cliff_and_gallery", [44, 2, -7], [15.8, 13, -8], 900),
                 look("whole_palace", [58, -26, 44], [2, 18, -2], 900)]
plan["orbits"] = [
    {"name": "seat", "centre": [0.0, 0.38], "radius": 0.85, "height": 1.15, "look_at_height": 0.8, "frames": 96, "focal": 782.225, "focal_width": 1080, "frame": [1080, 1920]},
    {"name": "courtyard", "centre": [0.0, 15.0], "radius": 5.5, "height": -0.8, "look_at_height": -1.0, "frames": 96, "focal": 782.225, "focal_width": 1080, "frame": [1080, 1920]},
    {"name": "palace", "centre": [2.0, 18.0], "radius": 62, "height": 34, "look_at_height": -2, "frames": 120, "focal": 900, "focal_width": 1080, "frame": [1080, 1920]},
]
plan["name"] = "Meditate palace"
plan["notes"] = {
    "space": "Metres. Z is up and the top of the terrace floor is Z 0. Camera 6547 looks toward -Y, so +X is frame-left. He sits at about (0, 0.38) and faces +Y, toward the steps and the courtyard. The valley is on +X and behind him (-Y).",
    "angles": "A heading is degrees about Z: 0 looks toward -Y and a positive heading turns toward +X. A tilt is positive looking down. The sun's azimuth and a terrain's arc are map angles: 0 is +X, 90 is +Y.",
    "layout": "The fight travels: the rock under the east wall and the mountain stair (Y 41 to 65) -> the gatehouse and lane (Y 24 to 38) -> the courtyard (Y 4 to 24, Z -2.4) -> the guards' hall on its east side (X 6.5 to 15.8, Y 5 to 21.5), whose far side is a gallery over the cliff -> the steps (Y 4 to 8.9) -> the terrace. Decided by the agent on Fendi's word of 10 Dec 2026 (docs/videos/meditate/CONTEXT.md).",
    "measured": "The terrace is fitted to the approved picture of camera 6547 (10 Dec 2026): the valley railing from (1.80, -6.82) closing to X 1.33 at the steps, the back railing at Y -6.82, the wall from (-2.33, -7.8) gaining 0.124 m of X per metre of Y, both racks on Y -3.72 facing camera 6547, the stupas at Y -5.9, the top rail 0.50 m up. Checked against the rack guides of cameras 6548 and 6549.",
    "decided": ["The approved pictures of the four cameras do not agree on the railing's height: 6547 has it at half the racks' top rail, 6548 and 6549 have it near a metre. The set follows 6547, the camera of the locked terrace shots.",
                "The racks face camera 6547. The earlier plan stood them side-on along Y; that was wrong against the picture and against camera 6548's own guide.",
                "Camera 6549's picture has a narrow stand of glaives against the valley railing beside him. It is built there (rack_side); cameras 6547, 6548 and 6550 do not see that stretch.",
                "Prayer flags run along the rail tops and between the stupas, as in the pictures. The tall poles of the earlier plan are gone.",
                "The wall's first block ends at Y -0.6 and the second block's face stands back at X -1.75, clear of cameras 6548 and 6549.",
                "The terrace floor ends at Y 4.0, at the top of the steps. Nothing past Y 3 was in any record.",
                "Views 6549 and 6550: their positions are in no record; each is placed 1.2 m from him back along its own heading. Views 6548 and 6549 use camera 6547's lens.",
                "The sun: the records put it 40 to 51 degrees up; 45 is used, behind him and slightly to frame right (bearing 264, so the monastery's shadow stays 0.6 m clear of him)."],
    "kept_clips": "The guards' hall is drawn from the kept clips: H crane ceb2051f, pickup 8264e7db, invasion 9f577ca5, the fight 134e82e8. Red columns on stone bases, banded slab floor, painted beams, red paper lanterns, the drum, lattice doors over gold under a whitewashed wall, a rack at the lattice, a low rail on the cliff side, a wooden dais with a white cushion.",
    "monks": {"say": "Seated monks are not modelled. Their places on the terrace, for later:", "row": [[0.21, -5.44], [-0.5, -5.44], [-1.23, -5.44]], "single": [[1.1, -1.73]], "pair": [[-1.4, -1.9], [-1.45, -1.5]]},
    "not_in_the_set": ["The performer.", "Monks, guards and the men in black.", "Trees.", "Ropes and grapples on the east wall."],
}
# The light. A physical sky, worked out from the sun the terrace was measured under, at a mountain monastery's
# height; frames developed on a film curve, with bounce light. Tuned on two stills-only builds (10 Dec 2026):
# at sun strength 4 against sky 0.2 the set read overcast (job 63ea8952); at 14 against 0.16 it reads as sunlight
# (job 57589007). Judged by the agent from half-size stills, not by Fendi.
# The sun's bearing: the record says behind him and slightly to frame right. At 258 the monastery's shadow edge ran
# along his shoulder; at 264 it falls 0.6 m clear of him. Still behind him, still slightly to frame right.
plan["sky"] = {"kind": "physical", "sun": dict(plan["sky"]["sun"], azimuth=264, strength=14, angle=1.5, colour=[1.0, 0.95, 0.86]),
               "strength": 0.16, "air": 1.0, "dust": 1.2, "ozone": 1.0, "altitude": 3600}
plan["look"] = {"film": "agx", "contrast": "high", "exposure": 0.0, "bounce": True}
if "--textures" in sys.argv:
    # The air. Camera 6547 faces the sun (bearing 264, 45 degrees up, above the top of its frame). In the approved
    # picture the far range is pale blue-grey and the top of the frame is a broad bright haze.
    # Haze by distance: nothing on the terrace or the palace (under 200 m), about a third at the range's near foot
    # (9 km) and 0.45 at its far peaks (24 km), toward a pale blue the plan names (the picture's far air).
    # The sun's glow: half its strength 14 degrees from the sun.
    # The reviewer's values of 10 Dec 2026, after the first ones (haze 0.85 with the sky's own colour, glow 18 and 4)
    # burnt the sky out and hid the range. Looked at by the agent on a half-size render with plain materials beside
    # the approved picture; not judged by Fendi (workers/blender/README.md, "Haze by distance", "The sun's glow").
    plan["sky"]["haze"] = {"start": 200, "full": 30000, "strength": 0.5, "colour": [0.66, 0.74, 0.84]}
    plan["sky"]["sun"]["glow"] = {"size": 14, "strength": 1.4}
    # with the scans the high-contrast curve crushed the shaded wood and wall; medium keeps them readable (job 93f0f710)
    plan["look"]["contrast"] = "medium"
    # The sun stays at the recorded bearing (264: behind him, slightly to frame right; build book 07_CONTINUITY,
    # Sun B). Tried and not kept, 10 Dec 2026: 240 puts the whole terrace in the monastery's shadow (job b1b3a4a9);
    # 300 lights the monastery wall and throws the rack shadows to frame right as the approved picture of camera
    # 6547 shows them (job 80a56ec1), but it is the other side of him from the record his locked shot was lit to.
    # A change of the sun's side is Fendi's call, not a tuning value.

if "--stills-only" in sys.argv:
    # a quick build for judging the light: the stills, no orbit
    plan["name"] = "Meditate palace, stills only"
    plan["orbits"] = []

json.dump(plan, open(OUT, "w"), indent=1)
print("objects", len(O), "chars", len(json.dumps(plan)))
