"""Build a set as real geometry from a plan (method "set-build"). $0. Runs inside Blender, headless.

  blender --python-exit-code 1 -b --factory-startup -P set_build.py -- --plan plan.json --out DIR
          [--textures textures.json] [--pct 50] [--samples 16] [--no-render]

--textures names a JSON record: for each texture file a pbr material names (its path in AVT's
Storage), the file on this disk that the worker downloaded for this job. A pbr material whose file is
not in that record, is not on disk or is not a picture stops the build: no flat colour stands in.

The plan is version 1 (README.md, "A built set"): metres, Z up. Every object in it becomes a mesh in
the scene, so a camera can stand anywhere. Nothing about one video is written here: the plan is the
set. The maths is set_geometry.py, which has no Blender in it and its own tests.

Three things a plan may ask for and none does unless it says so (README.md): a paving of hand-laid
stones (`irregular`), haze by distance (`sky.haze`, laid over every material in ONE colour that is
worked out once a build, before any material is made) and the bright sky round the sun
(`sky.sun.glow`, in the world). None of them changes what is counted.

It writes, into DIR:
  set.blend                 the scene: every object, the ground, the sky and sun, one camera per view
                            and one keyed camera per orbit
  view_<name>.png           a check still from each named view
  orbit_<name>/f_0001.png…  the frames of each orbit (the worker makes the clip)
  report.json               what was built, and for every rendered frame the EXACT number of void
                            pixels: pixels where the camera saw no object and no sky

Void is counted from a second render of the same frame with the world left out: a pixel nothing
covers, whose ray points below the horizon, saw nothing at all. The ground (a disc out to
ground.radius and a band at its edge up to ground.horizon_top) is what makes that count 0.

stdout: "PROGRESS <0..1> <words>" lines, then one JSON line. On a failure the last line on stderr is
a plain sentence and the exit code is 1.

The render settings are the ones the terrace set uses: EEVEE, the Standard view transform, PNG. No
Cycles and no device setting: Cycles on Metal hangs on the Studio.
"""
import argparse
import hashlib
import json
import math
import os
import sys
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Euler, Matrix, Vector  # noqa: E402

import set_geometry as G  # noqa: E402

REPORT_VERSION = 1
SOLID_KINDS = ("box", "cylinder", "sphere", "lathe", "extrude", "paving")
NEAR = 0.05                  # every camera's near plane, metres
PROBES = (Vector((0.1234, 0.4567, 0.8811)).normalized(), Vector((-0.3711, 0.2113, -0.9042)).normalized())
MESH_NOT_LOADED = "a mesh file from Storage is not loaded by this build yet"
PBR_NO_PICTURE = "a pbr material that names no base_colour file is drawn as its flat colour"
TEXTURE_FIELDS = ("base_colour", "roughness_map", "normal", "displacement")
# every object carries its own size here, so a picture laid in metres is not stretched by a scaled group
SCALE_PROP = "set_scale3"
SHIFT_PROP = "set_shift3"      # where this object's texture picture starts, a part of one repeat on each axis
HEIGHT_METRES = 0.02           # a height file shades as if the surface rose this far, per metre of picture, at bump 1
BOX_BLEND = 0.15             # how far two sides of the box projection fade into each other at an edge
TONE_SHIFT = (17.31, 29.17, 7.73)   # metres one paving flag's picture is moved from its neighbour's, per unit of tone
HAZE_SKY_ELEVATION = 2.0     # degrees above the horizon at which the haze reads the sky's colour
HAZE_RING = 72               # directions round the horizon that colour is the average of, evenly spaced
HAZE_PROBE_SIDE = 128        # the measuring render of a physical sky: pixels a side
HAZE_PROBE_FOCAL = 2.0       # and its focal length in pixels: the ring 2 degrees up is the circle 57 pixels from the middle
HAZE_NEARLY = 3.0            # at sky.haze.full the haze is 1 - e^-3 of its strength: 95%, "nearly whole"


def say(progress, words):
    print(f"PROGRESS {max(0.0, min(1.0, progress)):.3f} {words}", flush=True)


def lin(colour, default=(0.5, 0.5, 0.5)):
    c = colour if isinstance(colour, (list, tuple)) and len(colour) == 3 else default
    return (G.srgb_to_linear(c[0]), G.srgb_to_linear(c[1]), G.srgb_to_linear(c[2]), 1.0)


def shade(colour, by):
    return (min(1.0, colour[0] * by), min(1.0, colour[1] * by), min(1.0, colour[2] * by), 1.0)


# ---- shader nodes ---------------------------------------------------------------------------

class Nodes:
    """A node tree, with the few node kinds the materials use. Sockets are found by name, and by
    position only where one node has several sockets of one name (the Mix node)."""

    def __init__(self, tree):
        self.tree = tree
        tree.nodes.clear()

    def new(self, kind, **props):
        node = self.tree.nodes.new(kind)
        for key, value in props.items():
            setattr(node, key, value)
        return node

    def put(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        else:
            socket.default_value = value

    def math(self, operation, a, b=None, clamp=False):
        node = self.new("ShaderNodeMath", operation=operation)
        node.use_clamp = clamp
        self.put(node.inputs[0], a)
        if b is not None:
            self.put(node.inputs[1], b)
        return node.outputs[0]

    def mix(self, factor, a, b):
        node = self.new("ShaderNodeMix")
        node.data_type = "RGBA"
        self.put(node.inputs[0], factor)
        self.put(node.inputs[6], a)
        self.put(node.inputs[7], b)
        return node.outputs[2]

    def noise(self, size, detail=4.0, seed=0, stretch=(1.0, 1.0, 1.0)):
        """Noise whose blobs are about `size` metres across, fixed to the object."""
        coords = self.new("ShaderNodeTexCoord")
        mapping = self.new("ShaderNodeMapping")
        self.tree.links.new(coords.outputs["Object"], mapping.inputs["Vector"])
        mapping.inputs["Location"].default_value = (seed * 7.13, seed * 3.71, seed * 1.37)
        mapping.inputs["Scale"].default_value = stretch
        node = self.new("ShaderNodeTexNoise")
        self.tree.links.new(mapping.outputs["Vector"], node.inputs["Vector"])
        node.inputs["Scale"].default_value = 1.0 / max(1e-6, float(size))
        node.inputs["Detail"].default_value = detail
        return node.outputs[0]

    def bump(self, height, strength, distance):
        node = self.new("ShaderNodeBump")
        self.tree.links.new(height, node.inputs["Height"])
        node.inputs["Strength"].default_value = strength
        node.inputs["Distance"].default_value = distance
        return node.outputs["Normal"]

    def axis(self, vector, name):
        node = self.new("ShaderNodeSeparateXYZ")
        self.tree.links.new(vector, node.inputs[0])
        return node.outputs[name]

    def vmath(self, operation, a, b=None, scale=None):
        """Vector maths. DOT_PRODUCT answers a number; every other operation here answers a vector."""
        node = self.new("ShaderNodeVectorMath", operation=operation)
        self.put(node.inputs[0], a)
        if b is not None:
            self.put(node.inputs[1], b)
        if scale is not None:
            self.put(node.inputs["Scale"], scale)
        return node.outputs["Value" if operation == "DOT_PRODUCT" else "Vector"]

    def mixv(self, factor, a, b):
        node = self.new("ShaderNodeMix")
        node.data_type = "VECTOR"
        self.put(node.inputs[0], factor)
        self.put(node.inputs[4], a)
        self.put(node.inputs[5], b)
        return node.outputs[1]

    def turn(self, vector, kind, source, target):
        node = self.new("ShaderNodeVectorTransform", vector_type=kind, convert_from=source, convert_to=target)
        # by name: on Blender 5.3 this node's first socket is not its vector
        self.tree.links.new(vector, node.inputs["Vector"])
        return node.outputs[0]


def set_input(node, names, value, nodes=None):
    """Set the first input the node has under one of these names. Names differ between Blender versions."""
    for name in names:
        if name in node.inputs:
            if nodes is not None:
                nodes.put(node.inputs[name], value)
            else:
                node.inputs[name].default_value = value
            return True
    return False


def use_nodes(block):
    if block.node_tree is None:
        try:
            block.use_nodes = True  # older Blender; a newer one gives every material its nodes
        except Exception:
            pass
    if block.node_tree is None:
        raise ValueError(f"Blender gave {block.name} no node tree")
    return Nodes(block.node_tree)


class Pictures:
    """The texture files handed to this build: Storage path to a file on this disk. Each is read once per use
    (colour or data), checked to be a picture of a size this build can hold, and packed into the scene so
    set.blend holds it. A file used both as colour and as data is read and packed twice: Blender keeps one
    colour space a picture, so the two uses are two pictures. Each use is counted against the totals."""

    def __init__(self, files=None):
        self.files = dict(files or {})
        self.loaded = {}
        self.read = {}
        self.pixels = 0
        self.bytes = 0

    @staticmethod
    def fault(local, data, opened=None):
        """Why a picture file cannot be read to its last row, or "" when it can. Blender itself opens a JPEG that
        was cut short and draws the missing part grey, without a word; this reads every row with the picture
        library Blender ships (OpenImageIO) and takes its error. Without that library, the file's own end is
        checked instead. `opened(width, height, deep)` is called with what the library reads from the file
        before any row is read, and may raise."""
        try:
            import OpenImageIO as oiio
        except Exception:  # noqa: BLE001
            return "" if G.picture_ends_whole(data) else "the file ends before the picture does"
        source = oiio.ImageInput.open(local)
        if source is None:
            return "it could not be opened as a picture"

        def said():
            words = str(source.geterror() or "").split(' ("')[0].split("\n")[0].strip()
            return words[:100] or "a row could not be read"
        try:
            spec = source.spec()
            if opened is not None:
                opened(int(spec.width), int(spec.height), str(spec.format) not in ("uint8", "int8"))
            last = spec.y + spec.height
            for row in range(spec.y, last, 256):
                rows = source.read_scanlines(row, min(row + 256, last), 0, 0, spec.nchannels, "uint8")
                if rows is None or source.has_error:
                    return said()
            return said() if source.has_error else ""
        finally:
            source.close()

    def sized(self, who, width, height):
        """Refuse a picture too large to hold, by the file's name."""
        if width < 1 or height < 1:
            raise ValueError(f"{who} could not be read as a picture: it has to be a JPEG or a PNG")
        if width > G.MAX_TEXTURE_SIDE or height > G.MAX_TEXTURE_SIDE:
            raise ValueError(f"{who} is {width} by {height} pixels; {G.MAX_TEXTURE_SIDE} is the longest side a texture file may have. Use a smaller picture (4K is enough for a set)")

    def same(self, who, declared, width, height):
        """What a reader opened against what the header declared. The opened size is the one that counts, so it
        is held to the longest side first; then the two have to agree. A file that says one size in its header and
        opens as another was written to pass the first check, or is damaged: either way it is not taken."""
        self.sized(who, width, height)
        if (width, height) != tuple(declared):
            raise ValueError(f"{who} says {declared[0]} by {declared[1]} pixels in its header and is {width} by {height} when it is opened. Save it again as a plain JPEG or PNG, upload it, then build again")

    def room(self, who, width, height, weight):
        """Refuse a picture that takes this build's pictures past what one build holds in memory."""
        if self.pixels + width * height * weight > G.MAX_TEXTURE_PIXELS_TOTAL:
            raise ValueError(f"{who} takes this build's pictures past {G.MAX_TEXTURE_PIXELS_TOTAL // 1000000} million pixels together, the most one build holds in memory (64 pictures of 4096 by 4096; a file used as colour and as data counts twice, a picture of 16 bits a channel four times). Use smaller pictures, or texture fewer materials")

    def load(self, material, field, path, data):
        key = (path, data)
        if key in self.loaded:
            return self.loaded[key]
        who = f"material {material}: its {field} file {path}"
        local = self.files.get(path)
        if not isinstance(local, str) or not local:
            raise ValueError(f"{who} was not handed to this build. Put the file in the project's textures in AVT, then build again")
        if not os.path.isfile(local):
            raise ValueError(f"{who} is not in this build's folder: the download did not arrive")
        # the size the file's own header declares, before Blender decodes a pixel of it: a file of a few
        # kilobytes can declare a picture that takes gigabytes of memory to open
        with open(local, "rb") as fh:
            held = fh.read()
        declared = G.picture_size(held)
        if declared is None:
            if held[:8] == G.PNG_MAGIC or held[:3] == G.JPEG_MAGIC:
                raise ValueError(f"{who} is a picture whose size in pixels could not be read from its header: the header is damaged, or is not written the plain way. Save it again as a plain JPEG or PNG, upload it, then build again")
            raise ValueError(f"{who} could not be read as a picture: it has to be a JPEG or a PNG")
        self.sized(who, *declared)
        size = os.path.getsize(local)
        self.room(who, declared[0], declared[1], G.picture_weight(held))
        if self.bytes + size > G.MAX_TEXTURE_BYTES_TOTAL:
            raise ValueError(f"{who} takes this build's texture files past {G.MAX_TEXTURE_BYTES_TOTAL // (1024 * 1024)} MB together, the most one scene file packs (a file used as colour and as data is packed twice). Use smaller pictures, or texture fewer materials")
        # What the picture library reads from the file's own header, before it reads a row: the size has to be
        # one this build can hold and the size the header declared, and a picture of more than 8 bits a channel
        # counts four times. Then every row of it: a file cut short would otherwise be drawn with grey in it.
        def opened(width, height, deep):
            self.same(who, declared, width, height)
            self.room(who, width, height, G.pixel_weight(deep))
        fault = self.fault(local, held, opened)
        if fault:
            raise ValueError(f"{who} is cut short or damaged and cannot be read to its last row ({fault}). Upload the file again, then build again")
        try:
            image = bpy.data.images.load(local, check_existing=False)
        except Exception as e:  # noqa: BLE001
            raise ValueError(f"{who} could not be read as a picture: it has to be a JPEG or a PNG") from e
        width, height = int(image.size[0]), int(image.size[1])
        try:
            # again on what Blender read, before it is packed: its reader is the one that counts
            self.same(who, declared, width, height)
            if not image.has_data:
                raise ValueError(f"{who} could not be read as a picture: Blender opened it and holds no pixels of it")
            # a picture Blender holds as floats (16 bits a channel in the file) takes four times the memory
            weight = G.pixel_weight(bool(image.is_float))
            self.room(who, width, height, weight)
        except ValueError:
            bpy.data.images.remove(image)
            raise
        # A picture with an alpha channel is read as its colour alone: Blender would otherwise multiply the
        # colour by the alpha, and a see-through part of a base colour would be drawn black.
        image.alpha_mode = "NONE"
        self.pixels += width * height * weight
        self.bytes += size
        image.name = f'{os.path.basename(path)}{".data" if data else ""}'
        # a picture of colour is sRGB; roughness, normal and height are numbers, read as written
        image.colorspace_settings.name = "Non-Color" if data else "sRGB"
        image.pack()
        self.loaded[key] = image
        row = self.read.setdefault(path, {"path": path, "width": width, "height": height, "bytes": size, "sha256": hashlib.sha256(held).hexdigest(), "loads": 0})
        row["loads"] += 1
        return image


def pbr_surface(n, bsdf, name, spec, pictures):
    """A surface from picture files, laid on in metres from three sides (a box projection), so no object needs
    a UV map. Returns (base colour, normal or None, whether roughness has a file, the files used).

    Where a point falls on the picture: its place in its own object, in metres (the object's own size is carried
    on the object, SCALE_PROP), moved by a paving flag's own tone, so two flags of one paving do not show the same
    patch, and started at the object's own place in the repeat (SHIFT_PROP, from the object's name), so two
    objects do not either. The start is a part of one repeat, not the object's place in the set: two posts that
    stand a whole number of repeats apart would otherwise show the identical patch. Every part of this is fixed to
    the object, so the picture does not move when the camera or the object does.

    The nodes a test reads are named: "object scale", "object shift", "flag tone", "picture <field>",
    "relief right", "relief up", "height"."""
    size = float(spec.get("scale", 1.0))
    relief = float(spec.get("bump", 1.0))
    own = n.new("ShaderNodeTexCoord").outputs["Object"]
    scale = n.new("ShaderNodeAttribute", name="object scale", attribute_type="OBJECT", attribute_name=SCALE_PROP).outputs["Vector"]
    shift = n.new("ShaderNodeAttribute", name="object shift", attribute_type="OBJECT", attribute_name=SHIFT_PROP).outputs["Vector"]
    tone = n.new("ShaderNodeAttribute", name="flag tone", attribute_name="tone").outputs["Fac"]
    metres = n.vmath("ADD", n.vmath("MULTIPLY", own, scale), n.vmath("SCALE", TONE_SHIFT, scale=tone))
    where = n.vmath("ADD", n.vmath("SCALE", metres, scale=1.0 / size), shift)
    files = {}

    def picture(field, data):
        path = spec.get(field)
        if path is None:
            return None
        image = pictures.load(name, field, path, data)
        node = n.new("ShaderNodeTexImage", name=f"picture {field}", image=image, projection="BOX", projection_blend=BOX_BLEND, extension="REPEAT")
        n.tree.links.new(where, node.inputs["Vector"])
        files[field] = path
        # the colour alone: a picture's alpha is not read (Pictures.load)
        return node.outputs["Color"]

    base = n.vmath("MULTIPLY", picture("base_colour", False), lin(spec.get("tint"), (1.0, 1.0, 1.0))[:3])
    rough = picture("roughness_map", True)
    if rough is not None:
        n.tree.links.new(rough, bsdf.inputs["Roughness"])
    normal = None
    bend = picture("normal", True)
    if bend is not None:
        # A normal map leans the surface along the picture's own two directions. With no UV map Blender does not
        # know them, so they are worked out here the way the box projection lays the picture (held by
        # set_build_test.RendersATexturedSet): on a side face the picture's up is the object's Z; on a top or
        # bottom face it is the object's X; the picture's right is up x normal.
        facing = n.vmath("NORMALIZE", n.turn(n.new("ShaderNodeNewGeometry").outputs["Normal"], "NORMAL", "WORLD", "OBJECT"))
        size_of = n.vmath("ABSOLUTE", facing)
        flat_face = n.math("GREATER_THAN", n.axis(size_of, "Z"), n.math("MAXIMUM", n.axis(size_of, "X"), n.axis(size_of, "Y")))
        axis = n.mixv(flat_face, (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))
        up = n.vmath("NORMALIZE", n.vmath("SUBTRACT", axis, n.vmath("SCALE", facing, scale=n.vmath("DOT_PRODUCT", axis, facing))))
        right = n.vmath("CROSS_PRODUCT", up, facing)
        lean = n.vmath("SUBTRACT", n.vmath("SCALE", bend, scale=2.0), (1.0, 1.0, 1.0))
        along_right = n.math("MULTIPLY", n.axis(lean, "X"), relief)
        along_up = n.math("MULTIPLY", n.axis(lean, "Y"), relief)
        along_right.node.name, along_up.node.name = "relief right", "relief up"
        bent = n.vmath("ADD", n.vmath("ADD", n.vmath("SCALE", right, scale=along_right), n.vmath("SCALE", up, scale=along_up)),
                       n.vmath("SCALE", facing, scale=n.axis(lean, "Z")))
        normal = n.vmath("NORMALIZE", n.turn(n.vmath("NORMALIZE", bent), "NORMAL", "OBJECT", "WORLD"))
    height = picture("displacement", True)
    if height is not None:
        # The height file moves no point: it shades the surface as if it rose and fell by up to 2 cm a metre of
        # picture, times `bump`. The node's own Strength stops at 1, so `bump` is carried by the distance, where
        # 2 is twice the relief of 1 and 0 is none: the same meaning it has for the normal map above.
        node = n.new("ShaderNodeBump", name="height")
        n.tree.links.new(height, node.inputs["Height"])
        node.inputs["Strength"].default_value = 1.0
        node.inputs["Distance"].default_value = HEIGHT_METRES * size * relief
        if normal is not None:
            n.tree.links.new(normal, node.inputs["Normal"])
        normal = node.outputs["Normal"]
    return base, normal, rough is not None, files


def asset_key(asset_id):
    """The key the worker writes for a downloaded project image asset."""
    return f"asset:{str(asset_id).lower()}"


def image_surface(n, bsdf, name, spec, pictures):
    """A surface from a project image asset: mapping uv, box or planar, with scale, offset and rotation.
    Optional roughness from a second asset, and a bump taken from the colour picture (normal_from_image)."""
    mapping = spec.get("mapping") or "box"
    size = float(spec.get("scale", 1.0))
    offset = spec.get("offset") or (0.0, 0.0)
    rotation = math.radians(float(spec.get("rotation", 0.0)))
    files = {}
    colour_id = spec["asset_id"]
    image = pictures.load(name, "asset_id", asset_key(colour_id), False)
    files["asset_id"] = asset_key(colour_id)

    coords = n.new("ShaderNodeTexCoord")
    mapping_node = n.new("ShaderNodeMapping", name="image mapping")
    mapping_node.inputs["Scale"].default_value = (1.0 / max(size, 1e-6), 1.0 / max(size, 1e-6), 1.0 / max(size, 1e-6))
    mapping_node.inputs["Location"].default_value = (float(offset[0]), float(offset[1]), 0.0)
    mapping_node.inputs["Rotation"].default_value = (0.0, 0.0, rotation)
    if mapping == "uv":
        n.tree.links.new(coords.outputs["UV"], mapping_node.inputs["Vector"])
        projection = "FLAT"
    elif mapping == "planar":
        n.tree.links.new(coords.outputs["Object"], mapping_node.inputs["Vector"])
        projection = "FLAT"
    else:
        n.tree.links.new(coords.outputs["Object"], mapping_node.inputs["Vector"])
        projection = "BOX"
    node = n.new("ShaderNodeTexImage", name="picture asset_id", image=image, projection=projection, projection_blend=BOX_BLEND if projection == "BOX" else 0.0, extension="REPEAT")
    n.tree.links.new(mapping_node.outputs["Vector"], node.inputs["Vector"])
    base = node.outputs["Color"]

    has_rough = False
    if spec.get("roughness_asset_id"):
        rid = spec["roughness_asset_id"]
        rough_image = pictures.load(name, "roughness_asset_id", asset_key(rid), True)
        files["roughness_asset_id"] = asset_key(rid)
        rough_node = n.new("ShaderNodeTexImage", name="picture roughness_asset_id", image=rough_image, projection=projection, projection_blend=BOX_BLEND if projection == "BOX" else 0.0, extension="REPEAT")
        n.tree.links.new(mapping_node.outputs["Vector"], rough_node.inputs["Vector"])
        n.tree.links.new(rough_node.outputs["Color"], bsdf.inputs["Roughness"])
        has_rough = True

    normal = None
    strength = float(spec.get("normal_from_image", 0.0))
    if strength > 0:
        bump = n.new("ShaderNodeBump", name="normal from image")
        n.tree.links.new(base, bump.inputs["Height"])
        bump.inputs["Strength"].default_value = min(1.0, strength)
        bump.inputs["Distance"].default_value = HEIGHT_METRES * size * strength
        normal = bump.outputs["Normal"]
    return base, normal, has_rough, files


def ensure_uvs(obj):
    """Give a mesh a UV map when an image material asks for uv mapping and the mesh has none."""
    mesh = obj.data
    if mesh.uv_layers:
        return
    mesh.uv_layers.new(name="UVMap")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    try:
        bpy.ops.uv.cube_project(cube_size=1.0)
    except Exception:
        bpy.ops.uv.smart_project()
    bpy.ops.object.mode_set(mode="OBJECT")
    obj.select_set(False)


def cutter_mesh(cutter):
    kind = cutter["kind"]
    if kind == "box":
        return new_mesh("cutter", *G.box_mesh(cutter["size"], 0.0), None)
    if kind == "cylinder":
        verts, faces = G.cylinder_mesh(cutter["radius"], cutter["height"], 24, None)
        return new_mesh("cutter", verts, faces, None, smooth=True)
    return new_mesh("cutter", *G.sphere_mesh(cutter["radius"], 16), None, smooth=True)


def outline_mesh(outline):
    """A prism of the polygon, cut through the piece along `through`."""
    points = outline["points"]
    through = outline.get("through") or "y"
    depth = float(outline.get("depth") or 1000.0)
    axis = {"x": 0, "y": 1, "z": 2}[through]
    half = depth / 2.0
    verts = []
    for ring in (-half, half):
        for p in points:
            v = [0.0, 0.0, 0.0]
            if through == "y":
                v[0], v[1], v[2] = float(p[0]), ring, float(p[1])
            elif through == "x":
                v[0], v[1], v[2] = ring, float(p[0]), float(p[1])
            else:
                v[0], v[1], v[2] = float(p[0]), float(p[1]), ring
            verts.append(tuple(v))
    n = len(points)
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    return new_mesh("outline", verts, faces, None)


def apply_boolean(target, cutter_obj, name):
    """Subtract cutter_obj from target and apply the modifier. The cutter is removed afterwards."""
    bpy.context.view_layer.objects.active = target
    target.select_set(True)
    mod = target.modifiers.new(name=name, type="BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.object = cutter_obj
    if hasattr(mod, "solver"):
        try:
            mod.solver = "EXACT"
        except TypeError:
            pass
    try:
        bpy.ops.object.modifier_apply(modifier=mod.name)
    except Exception as e:  # noqa: BLE001
        raise ValueError(f"{target.get('set_node')}: the boolean cut did not apply ({e})") from e
    target.select_set(False)
    bpy.data.objects.remove(cutter_obj, do_unlink=True)


def place_cutter(cutter, parent):
    mesh = cutter_mesh(cutter)
    obj = bpy.data.objects.new("cutter", mesh)
    at = cutter.get("at") or (0.0, 0.0, 0.0)
    rot = cutter.get("rotate") or (0.0, 0.0, 0.0)
    local = Matrix.Translation([float(v) for v in at]) @ Euler([math.radians(float(v)) for v in rot], "XYZ").to_matrix().to_4x4()
    obj.matrix_world = parent @ local
    bpy.context.scene.collection.objects.link(obj)
    return obj


def apply_cuts(objects, node, parent):
    """Cut holes in the placed meshes of one piece: cutter solids, then a polygon outline."""
    cutters = node.get("cutters") or []
    outline = node.get("cut_outline")
    if not cutters and not outline:
        return
    for obj in objects:
        if obj.type != "MESH":
            continue
        for i, cutter in enumerate(cutters):
            apply_boolean(obj, place_cutter(cutter, parent), f"cut{i}")
        if outline:
            mesh = outline_mesh(outline)
            cutter_obj = bpy.data.objects.new("outline", mesh)
            cutter_obj.matrix_world = parent
            bpy.context.scene.collection.objects.link(cutter_obj)
            apply_boolean(obj, cutter_obj, "outline")


def projection_camera_matrix(cam):
    at = cam["at"]
    rot = cam["rotate"]
    return Matrix.Translation([float(v) for v in at]) @ Euler([math.radians(float(v)) for v in rot], "XYZ").to_matrix().to_4x4()


def image_aspect(image):
    """The picture's pixel aspect: width / height. Never a 16:9 or square stand-in."""
    width, height = int(image.size[0]), int(image.size[1])
    if width < 1 or height < 1:
        raise ValueError("a projected picture has no size in pixels")
    return width, height, width / height


def fit_projection_camera(data, cam, image):
    """Frame the plan camera the way Blender frames this picture: horizontal fit for a landscape
    image, vertical fit for a portrait one, sensor from the plan, lens from the plan's focal.
    The vertical field of view then follows the picture's own pixel aspect."""
    width, height, _aspect = image_aspect(image)
    sensor = float(cam.get("sensor") or 36.0)
    data.lens = float(cam["focal"])
    if width >= height:
        data.sensor_fit = "HORIZONTAL"
        data.sensor_width = sensor
        data.sensor_height = sensor * height / width
    else:
        data.sensor_fit = "VERTICAL"
        data.sensor_height = sensor
        data.sensor_width = sensor * width / height
    data["project_image_width"] = width
    data["project_image_height"] = height


def place_projection_cameras(plan):
    """Projection cameras as camera objects, not rendered as check stills. Sensor fit is set
    when a picture is projected, from that picture's pixel size."""
    placed = {}
    for cam in plan.get("cameras") or []:
        data = bpy.data.cameras.new(f"project_{cam['name']}")
        data.lens = float(cam["focal"])
        data.sensor_width = float(cam.get("sensor") or 36.0)
        data["plan_focal"] = float(cam["focal"])
        data["plan_sensor"] = float(cam.get("sensor") or 36.0)
        obj = bpy.data.objects.new(f"project_{cam['name']}", data)
        obj.matrix_world = projection_camera_matrix(cam)
        obj.hide_render = True
        obj["plan_camera"] = json.dumps({"focal": float(cam["focal"]), "sensor": float(cam.get("sensor") or 36.0)})
        bpy.context.scene.collection.objects.link(obj)
        placed[cam["name"]] = obj
    return placed


def camera_uv(world, cam_inv, focal, sensor_w, sensor_h):
    """A world point as camera-space UV. None when the point is behind the camera.
    u and v are 0 at the left and bottom of the picture and 1 at the right and top."""
    p = cam_inv @ world
    if p.z >= -1e-8:
        return None
    x = p.x / -p.z
    y = p.y / -p.z
    return (0.5 + x * focal / sensor_w, 0.5 + y * focal / sensor_h)


def write_project_uvs(obj, camera):
    """Write camera-space UVs onto this piece, from the projector's focal, sensor and fit."""
    mesh = obj.data
    uv = mesh.uv_layers.get("project") or mesh.uv_layers.new(name="project")
    mesh.uv_layers.active = uv
    cam_inv = camera.matrix_world.inverted()
    data = camera.data
    focal = float(data.lens)
    sensor_w = float(data.sensor_width)
    sensor_h = float(data.sensor_height)
    mw = obj.matrix_world
    for poly in mesh.polygons:
        for loop_index in poly.loop_indices:
            vert = mesh.vertices[mesh.loops[loop_index].vertex_index]
            got = camera_uv(mw @ vert.co, cam_inv, focal, sensor_w, sensor_h)
            uv.data[loop_index].uv = (0.0, 0.0) if got is None else got
    mesh.update()


def point_visible_from(obj, camera, point, normal):
    """Whether this point looks toward the camera and a ray from it reaches the camera unblocked."""
    to_cam = camera.matrix_world.translation - point
    if to_cam.length < 1e-8:
        return False
    direction = to_cam.normalized()
    if normal.dot(direction) <= 0.05:
        return False
    origin = point + normal * 1e-4
    depsgraph = bpy.context.evaluated_depsgraph_get()
    hit, _loc, _n, _i, hit_obj, _m = bpy.context.scene.ray_cast(depsgraph, origin, direction, distance=to_cam.length - 1e-4)
    if not hit:
        return True
    return hit_obj == obj


def face_sample_points(obj, face):
    """Points on this face used for visibility: each corner, each edge midpoint, the centre, and a 3 by 3 grid.
    One ray from the centre alone marks a whole backdrop card hidden when a wall covers only that centre."""
    mw = obj.matrix_world
    mesh = obj.data
    corners = [mw @ mesh.vertices[i].co for i in face.vertices]
    points = list(corners)
    n = len(corners)
    for i in range(n):
        points.append((corners[i] + corners[(i + 1) % n]) * 0.5)
    centre = mw @ face.center
    points.append(centre)
    if n >= 3:
        # a coarse grid in the face plane, from the first corner
        a, b, c = corners[0], corners[1], corners[2]
        for u in (0.25, 0.5, 0.75):
            for v in (0.25, 0.5, 0.75):
                if u + v >= 0.95:
                    continue
                points.append(a + (b - a) * u + (c - a) * v)
    return points


def face_visible_from(obj, camera, face):
    """Whether any sample on this face is seen by the camera. A face whose centre is blocked
    but whose edge shows through a hole stays visible, so the projected picture is kept there."""
    mw = obj.matrix_world
    normal = (mw.to_3x3() @ face.normal).normalized()
    for point in face_sample_points(obj, face):
        if point_visible_from(obj, camera, point, normal):
            return True
    return False


def write_project_visibility(obj, camera):
    """Per face: 1 when any sample on the face is seen by the camera, 0 when every sample is
    back-facing or occluded. Partly visible faces keep the projected picture."""
    mesh = obj.data
    attr = mesh.attributes.get("project_vis") or mesh.attributes.new(name="project_vis", type="FLOAT", domain="FACE")
    for face in mesh.polygons:
        attr.data[face.index].value = 1.0 if face_visible_from(obj, camera, face) else 0.0
    mesh.update()


def mix_projection_onto(obj, image, fallback_material):
    """Mix the projected picture with this piece's own material. Out of frustum, out of image,
    back-facing and occluded areas keep the piece's material."""
    if fallback_material is None:
        raise ValueError(f"{obj.get('set_node')}: a projection needs the piece's own material as its fallback")
    mat = fallback_material.copy()
    mat.name = f"{obj.name}_project"
    tree = mat.node_tree
    out = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
    if not out.inputs["Surface"].links:
        raise ValueError(f"{obj.get('set_node')}: the fallback material has no surface to mix with")
    fallback_socket = out.inputs["Surface"].links[0].from_socket
    # the plate is a picture, shown as itself: emission, so the scene's light does not recolour it
    projected = tree.nodes.new("ShaderNodeEmission")
    projected.name = "projected"
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.name = "projected picture"
    tex.image = image
    tex.extension = "CLIP"
    uv = tree.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "project"
    tree.links.new(uv.outputs["UV"], tex.inputs["Vector"])
    tree.links.new(tex.outputs["Color"], projected.inputs["Color"])
    sep = tree.nodes.new("ShaderNodeSeparateXYZ")
    tree.links.new(uv.outputs["UV"], sep.inputs[0])
    def math(op, a, b=None):
        node = tree.nodes.new("ShaderNodeMath")
        node.operation = op
        if hasattr(a, "links") or hasattr(a, "node"):
            tree.links.new(a, node.inputs[0])
        else:
            node.inputs[0].default_value = a
        if b is not None:
            if hasattr(b, "node"):
                tree.links.new(b, node.inputs[1])
            else:
                node.inputs[1].default_value = b
        return node.outputs[0]
    inside_u = math("MULTIPLY", math("GREATER_THAN", sep.outputs["X"], 0.0), math("LESS_THAN", sep.outputs["X"], 1.0))
    inside_v = math("MULTIPLY", math("GREATER_THAN", sep.outputs["Y"], 0.0), math("LESS_THAN", sep.outputs["Y"], 1.0))
    inside = math("MULTIPLY", inside_u, inside_v)
    vis = tree.nodes.new("ShaderNodeAttribute")
    vis.attribute_name = "project_vis"
    factor = math("MULTIPLY", inside, vis.outputs["Fac"])
    mix = tree.nodes.new("ShaderNodeMixShader")
    mix.name = "project mix"
    tree.links.new(factor, mix.inputs[0])
    tree.links.new(fallback_socket, mix.inputs[1])
    tree.links.new(projected.outputs["Emission"], mix.inputs[2])
    tree.links.new(mix.outputs[0], out.inputs["Surface"])
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


def apply_projection(obj, camera, image, fallback_material):
    """Project `image` from `camera` onto `obj`. Faces the camera cannot see, and areas outside
    the picture, keep `fallback_material`."""
    plan = json.loads(camera.get("plan_camera") or "{}")
    fit_projection_camera(camera.data, {"focal": plan.get("focal", camera.data.lens), "sensor": plan.get("sensor", 36.0)}, image)
    write_project_uvs(obj, camera)
    write_project_visibility(obj, camera)
    mix_projection_onto(obj, image, fallback_material)


def place_marks(plan, collection):
    """Named empties a guide or a mask-in can read: position and facing."""
    rows = []
    for mark in plan.get("marks") or []:
        empty = bpy.data.objects.new(f"mark_{mark['name']}", None)
        empty.empty_display_type = "ARROWS"
        empty.empty_display_size = 0.4
        empty.location = [float(v) for v in mark["at"]]
        empty.rotation_euler = (0.0, 0.0, math.radians(float(mark["facing"])))
        empty["set_mark"] = mark["name"]
        collection.objects.link(empty)
        rows.append({"name": mark["name"], "at": [float(v) for v in mark["at"]], "facing": float(mark["facing"])})
    return rows


def sun_direction(sun):
    """The way to the sun from anywhere in the set, as a unit vector."""
    elevation, azimuth = math.radians(float(sun["elevation"])), math.radians(float(sun["azimuth"]))
    return Vector((math.cos(elevation) * math.cos(azimuth), math.cos(elevation) * math.sin(azimuth), math.sin(elevation)))


def glow_share(angle, size):
    """The share of the sun's glow at `angle` degrees from the sun: 1 / (1 + (angle / size)^2). The rule glow_light builds in nodes."""
    return 1.0 / (1.0 + (float(angle) / float(size)) ** 2)


def glow_tint(sun):
    """The glow's colour as light: its own, or the sun's when it gives none."""
    glow = sun["glow"]
    return lin(glow.get("colour") if glow.get("colour") is not None else sun.get("colour"), (1.0, 1.0, 1.0))[:3]


def glow_light(n, sun, direction):
    """The sun's glow in one direction (sky.sun.glow): (its share, its colour as light, its strength).

    The share is 1 toward the sun and falls with the angle from it: 1 / (1 + (angle / size)^2). So it is a
    half at `size` degrees from the sun, a fifth at twice that and a tenth at three times. The colour is the
    glow's own, or the sun's when it gives none."""
    glow = sun["glow"]
    cosine = n.vmath("DOT_PRODUCT", n.vmath("NORMALIZE", direction), tuple(sun_direction(sun)))
    angle = n.math("ARCCOSINE", n.math("MAXIMUM", n.math("MINIMUM", cosine, 1.0), -1.0))
    ratio = n.math("DIVIDE", angle, math.radians(float(glow["size"])))
    share = n.math("DIVIDE", 1.0, n.math("ADD", n.math("MULTIPLY", ratio, ratio), 1.0))
    share.node.name = "glow share"
    return share, glow_tint(sun), float(glow["strength"])


def horizon_ring():
    """HAZE_RING directions, HAZE_SKY_ELEVATION degrees above the horizon, evenly spaced all the way round."""
    lift = math.radians(HAZE_SKY_ELEVATION)
    turns = [2.0 * math.pi * i / HAZE_RING for i in range(HAZE_RING)]
    return [Vector((math.cos(lift) * math.cos(t), math.cos(lift) * math.sin(t), math.sin(lift))) for t in turns]


def two_colour_horizon(sky):
    """The two-colour sky as light, 2 degrees above the horizon, averaged all the way round: worked out, no render.

    The sky's own two colours give the same light in every direction at one height (sky_colour), times
    sky.strength. The sun's glow does not: its share is averaged over the ring of directions."""
    low, high = lin(sky.get("horizon_colour"), (0.74, 0.8, 0.88)), lin(sky.get("colour"), (0.25, 0.45, 0.85))
    up = min(1.0, max(0.0, math.sin(math.radians(HAZE_SKY_ELEVATION)) * 2.5))
    strength = float(sky.get("strength", 1.0))
    colour = [(low[i] + (high[i] - low[i]) * up) * strength for i in range(3)]
    sun = sky["sun"]
    if sun.get("glow") is not None:
        to_sun = sun_direction(sun)
        share = sum(glow_share(math.degrees(to_sun.angle(way)), sun["glow"]["size"]) for way in horizon_ring()) / HAZE_RING
        tint = glow_tint(sun)
        colour = [colour[i] + tint[i] * share * float(sun["glow"]["strength"]) for i in range(3)]
    return colour


def measured_horizon(sky, scratch):
    """The sky as a camera sees it 2 degrees above the horizon, averaged all the way round: read off one small render.

    The world alone is rendered once, looking straight up through a lens so wide that the ring 2 degrees
    above the horizon is inside the frame: a focal length of HAZE_PROBE_FOCAL pixels in a frame of
    HAZE_PROBE_SIDE, where that ring is the circle 57 pixels from the middle. One sample at each pixel's
    middle. Whatever the sky is made of is in it as a camera sees it (the physical sky, the sun's glow,
    sky.strength). It is written as light (OpenEXR: no film is applied to it), read and removed.

    It has to be made before anything is built: an object in the scene would stand in front of the sky.
    Everything it sets on the scene is put back."""
    import numpy as np

    scene = bpy.context.scene
    if any(o.type != "CAMERA" for o in scene.objects):
        raise ValueError("the sky can only be measured before anything is built")
    render, settings = scene.render, scene.render.image_settings
    kept = {"engine": render.engine, "x": render.resolution_x, "y": render.resolution_y, "pct": render.resolution_percentage, "film": render.film_transparent,
            "filter": render.filter_size, "path": render.filepath, "format": settings.file_format, "mode": settings.color_mode, "depth": settings.color_depth,
            "samples": scene.eevee.taa_render_samples, "camera": scene.camera, "world": scene.world}
    world = sky_world(sky, "Set sky (measured)")
    data = bpy.data.cameras.new("cam_sky_measure")
    data.sensor_fit, data.sensor_width = "HORIZONTAL", 64.0
    data.lens = 64.0 * HAZE_PROBE_FOCAL / HAZE_PROBE_SIDE
    data.clip_start, data.clip_end = NEAR, 1000.0
    obj = bpy.data.objects.new("cam_sky_measure", data)
    scene.collection.objects.link(obj)
    obj.matrix_world = Matrix.Rotation(math.pi, 4, "X")     # a camera looks along its own -Z: turned over, straight up
    image = None
    try:
        for name in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
            try:
                render.engine = name
                break
            except TypeError:
                continue
        scene.world, scene.camera = world, obj
        render.resolution_x = render.resolution_y = HAZE_PROBE_SIDE
        render.resolution_percentage = 100
        render.film_transparent = False
        render.filter_size = 0.01
        scene.eevee.taa_render_samples = 1
        settings.file_format, settings.color_mode, settings.color_depth = "OPEN_EXR", "RGB", "32"
        render.filepath = scratch
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(scratch, check_existing=False)
        if tuple(image.size) != (HAZE_PROBE_SIDE, HAZE_PROBE_SIDE):
            raise ValueError("the measuring render of the sky came back the wrong size")
        buffer = np.empty(HAZE_PROBE_SIDE * HAZE_PROBE_SIDE * image.channels, dtype=np.float32)
        image.pixels.foreach_get(buffer)
        light = buffer.reshape(HAZE_PROBE_SIDE, HAZE_PROBE_SIDE, image.channels)[:, :, :3].astype(np.float64)
    finally:
        if image is not None:
            bpy.data.images.remove(image)
        scene.world, scene.camera = kept["world"], kept["camera"]
        render.engine, render.resolution_x, render.resolution_y, render.resolution_percentage = kept["engine"], kept["x"], kept["y"], kept["pct"]
        render.film_transparent, render.filter_size, render.filepath = kept["film"], kept["filter"], kept["path"]
        settings.file_format = kept["format"]
        settings.color_mode, settings.color_depth = kept["mode"], kept["depth"]
        scene.eevee.taa_render_samples = kept["samples"]
        bpy.data.objects.remove(obj)
        bpy.data.cameras.remove(data)
        bpy.data.worlds.remove(world)
        if os.path.exists(scratch):
            os.remove(scratch)
    # a direction (x, y, z) with z up lands focal x (x, y) / z pixels from the middle; which way round the frame
    # is turned does not matter to an average over the whole ring
    middle = HAZE_PROBE_SIDE / 2.0
    picked = [light[int(middle + HAZE_PROBE_FOCAL * way.y / way.z), int(middle + HAZE_PROBE_FOCAL * way.x / way.z)] for way in horizon_ring()]
    colour = [float(v) for v in np.mean(picked, axis=0)]
    if not all(math.isfinite(v) and v >= 0.0 for v in colour):
        raise ValueError("the measuring render of the sky could not be read")
    return colour


def haze_colour(sky, scratch):
    """The one colour a build's haze is, as light, and where it came from. Worked out once, before any material.

    The plan's own colour when it gives one. Otherwise the sky 2 degrees above the horizon, averaged all
    the way round, with the sun's glow and sky.strength in it: worked out for the two-colour sky
    (two_colour_horizon), read off one small render for a physical sky (measured_horizon)."""
    haze = sky["haze"]
    if haze.get("colour") is not None:
        return list(lin(haze["colour"])[:3]), "the plan's"
    if sky.get("kind", "gradient") == "physical":
        return measured_horizon(sky, scratch), "the sky at the horizon, measured once"
    return two_colour_horizon(sky), "the sky at the horizon, worked out"


def haze_over(n, out, haze, colour):
    """Haze by distance (sky.haze), laid over whatever surface this material already is.

    The surface is mixed with plain light of the haze's colour, by how far the point is from the camera
    that is looking (Camera Data, View Distance: the straight line, not the depth along the lens): nothing
    nearer than `start`, then strength x (1 - e^(-3 x (distance - start) / (full - start))), which is 95%
    of `strength` at `full`.

    `colour` is one plain colour for the whole build, as light (haze_colour): a value, with no node behind
    it. So a material costs the same to draw whichever sky the colour came from.

    It changes no geometry and makes nothing see-through: the surface was opaque and plain light is opaque,
    so the coverage picture that is counted reads the same with it as without.

    The nodes a test reads are named: "haze distance", "haze amount", "haze air", "haze"."""
    start, full, strength = float(haze["start"]), float(haze["full"]), float(haze["strength"])
    if not full > start:
        raise ValueError("sky.haze.full must be further than sky.haze.start")
    surface = out.inputs["Surface"].links[0].from_socket
    distance = n.new("ShaderNodeCameraData", name="haze distance").outputs["View Distance"]
    along = n.math("DIVIDE", n.math("MAXIMUM", n.math("SUBTRACT", distance, start), 0.0), full - start)
    amount = n.math("MULTIPLY", n.math("SUBTRACT", 1.0, n.math("EXPONENT", n.math("MULTIPLY", along, -HAZE_NEARLY))), strength)
    amount.node.name = "haze amount"
    air = n.new("ShaderNodeEmission", name="haze air")
    air.inputs["Color"].default_value = (float(colour[0]), float(colour[1]), float(colour[2]), 1.0)
    air.inputs["Strength"].default_value = 1.0
    mix = n.new("ShaderNodeMixShader", name="haze")
    n.put(mix.inputs[0], amount)
    n.tree.links.new(surface, mix.inputs[1])
    n.tree.links.new(air.outputs[0], mix.inputs[2])
    n.tree.links.new(mix.outputs[0], out.inputs["Surface"])


def make_material(name, spec, flat, pictures=None, textured=None, air=None):
    """One of the plan's materials. Procedural, but for a pbr material, which reads its picture files.
    `air` is (the plan's sky.haze, its one colour as light) when the plan asks for haze by distance: the haze is then laid over the material."""
    kind = spec.get("kind")
    mat = bpy.data.materials.new(name)
    mat["set_kind"] = str(kind)
    n = use_nodes(mat)
    out = n.new("ShaderNodeOutputMaterial")
    bsdf = n.new("ShaderNodeBsdfPrincipled")
    n.tree.links.new(bsdf.outputs[0], out.inputs["Surface"])
    colour = lin(spec.get("colour"))
    rough = float(spec.get("roughness", 0.7))
    size = float(spec.get("scale", 1.0))
    seed = int(spec.get("seed", 0))
    base, normal, metallic = colour, None, 0.0

    if kind == "stone_flags":
        # every flag of a paving carries its own tone (0 to 1): no two flags are one shade
        tone = n.new("ShaderNodeAttribute", attribute_name="tone").outputs["Fac"]
        grain = n.noise(size, 5.0, seed)
        factor = n.math("ADD", n.math("MULTIPLY", tone, float(spec.get("variation", 0.5))), n.math("MULTIPLY", grain, 0.35), clamp=True)
        base = n.mix(factor, colour, lin(spec.get("colour2"), (0.35, 0.35, 0.35)))
        normal = n.bump(grain, 0.35, 0.004)
    elif kind == "whitewash":
        stain = n.math("MULTIPLY", n.noise(size, 3.0, seed), float(spec.get("stain", 0.3)), clamp=True)
        base = n.mix(stain, colour, shade(colour, 0.66))
        normal = n.bump(n.noise(size / 25.0, 2.0, seed + 1), 0.2, 0.003)
    elif kind == "aged_wood":
        # the grain runs along the object's own Z: a post's grain runs up it
        grain = n.noise(size / 6.0, 6.0, seed, stretch=(1.0, 1.0, 0.06))
        base = n.mix(n.math("MULTIPLY", grain, float(spec.get("grain", 0.6)), clamp=True), colour, shade(colour, 0.4))
        normal = n.bump(grain, 0.3, 0.002)
    elif kind == "painted_wood":
        # paint, worn through in patches to the wood under it
        patch = n.noise(size, 5.0, seed)
        edge = 0.75 - 0.5 * float(spec.get("wear", 0.3))
        worn = n.math("MULTIPLY", n.math("SUBTRACT", patch, edge), 8.0, clamp=True)
        base = n.mix(worn, colour, lin(spec.get("colour2"), (0.3, 0.2, 0.13)))
        normal = n.bump(patch, 0.15, 0.002)
    elif kind == "cloth":
        set_input(bsdf, ("Sheen Weight", "Sheen"), float(spec.get("sheen", 0.3)))
        normal = n.bump(n.noise(size, 2.0, seed), 0.25, 0.001)
    elif kind == "rock_snow":
        geometry = n.new("ShaderNodeNewGeometry")
        height = n.axis(geometry.outputs["Position"], "Z")
        up = n.axis(geometry.outputs["Normal"], "Z")
        rock = n.noise(size, 6.0, seed)
        blend = max(1e-3, float(spec.get("snow_blend", 200.0)))
        ragged = n.math("ADD", height, n.math("MULTIPLY", n.math("SUBTRACT", rock, 0.5), blend))
        high = n.math("DIVIDE", n.math("SUBTRACT", ragged, float(spec.get("snow_line", 1000.0))), blend, clamp=True)
        # snow_slope is how steep a face may be and still hold snow: 0 holds it only on the flat, 1 on a cliff
        flat_enough = n.math("MULTIPLY", n.math("SUBTRACT", up, 1.0 - float(spec.get("snow_slope", 0.5))), 6.0, clamp=True)
        base = n.mix(n.math("MULTIPLY", high, flat_enough), n.mix(rock, shade(colour, 0.7), shade(colour, 1.15)), lin(spec.get("snow_colour"), (0.93, 0.94, 0.96)))
        normal = n.bump(rock, 0.4, max(0.01, size / 40.0))
    elif kind == "metal":
        metallic = float(spec.get("metallic", 1.0))
        rough_var = n.math("ADD", rough, n.math("MULTIPLY", n.noise(size, 3.0, seed), 0.12), clamp=True)
        n.put(bsdf.inputs["Roughness"], rough_var)
        rough = None
    elif kind == "plain":
        metallic = float(spec.get("metallic", 0.0))
        glow = float(spec.get("emission", 0.0))
        if glow > 0:
            set_input(bsdf, ("Emission Color", "Emission"), colour)
            set_input(bsdf, ("Emission Strength",), glow)
    elif kind == "pbr":
        if spec.get("base_colour") is None:
            flat.append({"name": name, "why": PBR_NO_PICTURE})
        else:
            base, normal, has_rough, files = pbr_surface(n, bsdf, name, spec, pictures if pictures is not None else Pictures())
            if has_rough:
                rough = None
            if textured is not None:
                textured.append({"name": name, "scale": float(spec.get("scale", 1.0)), "files": files})
    elif kind == "image":
        if spec.get("asset_id") is None:
            raise ValueError(f"material {name}: an image material names a project asset id")
        base, normal, has_rough, files = image_surface(n, bsdf, name, spec, pictures if pictures is not None else Pictures())
        if has_rough:
            rough = None
        if textured is not None:
            textured.append({"name": name, "scale": float(spec.get("scale", 1.0)), "files": files})
    else:
        raise ValueError(f'material {name}: the build does not know the kind "{kind}"')

    n.put(bsdf.inputs["Base Color"], base)
    if rough is not None:
        bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    if normal is not None:
        n.tree.links.new(normal, bsdf.inputs["Normal"])
    if air is not None:
        haze_over(n, out, air[0], air[1])
    # what the viewport shows before its shaders are ready
    mat.diffuse_color = colour
    return mat


# ---- the set --------------------------------------------------------------------------------

def local_matrix(node):
    at = node.get("at") or (0.0, 0.0, 0.0)
    rot = node.get("rotate") or (0.0, 0.0, 0.0)
    scale = node.get("scale", 1.0)
    if not isinstance(scale, (list, tuple)):
        scale = (scale, scale, scale)
    turn = Euler([math.radians(float(v)) for v in rot], "XYZ").to_matrix().to_4x4()
    return Matrix.Translation([float(v) for v in at]) @ turn @ Matrix.Diagonal((float(scale[0]), float(scale[1]), float(scale[2]), 1.0))


def new_mesh(name, verts, faces, material, smooth=False):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    mesh.update()
    if smooth and len(mesh.polygons):
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        if hasattr(mesh, "set_sharp_from_angle"):
            mesh.set_sharp_from_angle(angle=math.radians(40.0))
        mesh.update()
    if material is not None:
        mesh.materials.append(material)
    return mesh


class SetBuilder:
    def __init__(self, plan, pictures=None):
        self.plan = plan
        self.materials = {}
        self.flat_materials = []
        self.textured_materials = []
        self.pictures = pictures if pictures is not None else Pictures()
        self.skipped = []
        self.marks = []
        self.parts = {}          # one node's meshes, made once however often it is repeated
        self.used = {}
        self.collection = bpy.data.collections.new("Set")
        bpy.context.scene.collection.children.link(self.collection)

    def material(self, node, field="material"):
        name = node.get(field)
        if name not in self.materials:
            raise ValueError(f'{node.get("name")}: {field} names a material the plan does not have: {name!r}')
        return self.materials[name]

    def place(self, node, top, suffix, mesh, matrix, kind=None):
        name = f'{node["name"]}{suffix}'
        self.used[name] = self.used.get(name, 0) + 1
        obj = bpy.data.objects.new(name if self.used[name] == 1 else f"{name}.{self.used[name]:03d}", mesh)
        obj.matrix_world = matrix
        # read by a pbr material: a picture is laid in metres whatever size a group gives this object
        obj[SCALE_PROP] = [abs(float(v)) for v in matrix.to_scale()]
        # and started at this object's own place in the repeat: no two objects show the same patch
        obj[SHIFT_PROP] = list(G.picture_shift(obj.name))
        obj["set_node"] = node["name"]
        obj["set_kind"] = kind or node["kind"]
        obj["set_top"] = top
        self.collection.objects.link(obj)
        return obj

    def parts_of(self, node):
        """The meshes one leaf node is made of: (suffix, mesh, where it sits inside the node)."""
        key = id(node)
        if key in self.parts:
            return self.parts[key]
        kind, name = node["kind"], node["name"]
        same = Matrix.Identity(4)
        parts = []
        if kind == "box":
            parts.append(("", new_mesh(name, *G.box_mesh(node["size"], float(node.get("bevel", 0.0))), self.material(node)), same))
        elif kind == "cylinder":
            verts, faces = G.cylinder_mesh(node["radius"], node["height"], int(node.get("segments", 24)), node.get("radius_top"))
            parts.append(("", new_mesh(name, verts, faces, self.material(node), smooth=True), same))
        elif kind == "sphere":
            parts.append(("", new_mesh(name, *G.sphere_mesh(node["radius"], int(node.get("segments", 24))), self.material(node), smooth=True), same))
        elif kind == "lathe":
            parts.append(("", new_mesh(name, *G.lathe_mesh(node["profile"], int(node.get("segments", 24))), self.material(node), smooth=True), same))
        elif kind == "extrude":
            parts.append(("", new_mesh(name, *G.extrude_mesh(node["footprint"], node["height"]), self.material(node)), same))
        elif kind == "paving":
            flag = node["flag"]
            thickness = float(node["thickness"])
            worn = float(node.get("irregular", 0.0))
            if worn > 0:
                # hand-laid stones: stepped courses, cut corners, a small rolled edge, tops a little tilted (set_geometry.irregular_layout)
                flags = G.flagstone_layout(node["region"], flag[0], flag[1], node["joint"], int(node.get("seed", 0)), float(node.get("angle", 0.0)), irregular=worn)
                verts, faces, tones, normals = G.worn_paving_mesh(flags, thickness, float(node.get("height_jitter", 0.0)), float(node.get("bevel", 0.0)), int(node.get("seed", 0)), worn)
                mesh = new_mesh(name, verts, faces, self.material(node))
                # shaded by each stone's own normals: a flat top, an edge that turns round with no hard line
                mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
                mesh.normals_split_custom_set_from_vertices([tuple(v) for v in normals])
                mesh.update()
                mesh["set_irregular"] = worn
            else:
                flags = G.flagstone_layout(node["region"], flag[0], flag[1], node["joint"], int(node.get("seed", 0)), float(node.get("angle", 0.0)))
                verts, faces, tones = G.paving_mesh(flags, thickness, float(node.get("height_jitter", 0.0)), float(node.get("bevel", 0.0)), int(node.get("seed", 0)))
                mesh = new_mesh(name, verts, faces, self.material(node))
            if len(mesh.polygons) == len(tones):
                mesh.attributes.new("tone", "FLOAT", "FACE").data.foreach_set("value", tones)
            mesh["set_flags"] = len(flags)
            parts.append(("", mesh, same))
            if node.get("joint_material") is not None:
                # the bed the flags sit in: it shows in every joint, a little below the flags' tops
                # (a fifth of the thickness below, or joint_depth when the plan gives it)
                fill = thickness * 0.8
                if node.get("joint_depth") is not None:
                    depth = float(node["joint_depth"])
                    if not 0.0 <= depth < thickness:
                        raise ValueError("joint_depth has to be 0 or more and less than the thickness")
                    fill = thickness - depth
                bed = new_mesh(f"{name}.bed", *G.extrude_mesh(node["region"], fill), self.material(node, "joint_material"))
                parts.append((".bed", bed, same))
        elif kind == "flagline":
            line = G.catenary_points(node["from"], node["to"], node["sag"], 32)
            radius = float(node.get("line_radius", 0.004))
            parts.append(("", new_mesh(name, *G.tube_mesh(line, radius), self.material(node, "line_material")), same))
            width, height = node["pennant"]
            colours = node["colours"]
            cloth = {}
            for i, (point, heading) in enumerate(G.pennants_along(line, int(node["pennants"]))):
                colour = colours[i % len(colours)]
                if colour not in self.materials:
                    raise ValueError(f"{name}: colours names a material the plan does not have: {colour!r}")
                if colour not in cloth:
                    cloth[colour] = new_mesh(f"{name}.{colour}", *G.pennant_mesh(width, height), self.materials[colour])
                where = Matrix.Translation((point[0], point[1], point[2] - radius)) @ Matrix.Rotation(math.radians(heading), 4, "Z")
                parts.append((f".p{i + 1:03d}", cloth[colour], where))
        elif kind == "terrain":
            around, outward = node.get("segments") or (96, 24)
            verts, faces = G.terrain_mesh(node["distance"], node["height"], node["arc"], int(node.get("seed", 0)), tuple(node.get("centre") or (0.0, 0.0)), int(around), int(outward), float(node.get("ridge", 2500.0)))
            parts.append(("", new_mesh(name, verts, faces, self.material(node), smooth=True), same))
        elif kind == "mesh":
            self.skipped.append({"name": name, "why": MESH_NOT_LOADED})
        else:
            raise ValueError(f'{name}: the build does not know the kind "{kind}"')
        self.parts[key] = parts
        return parts

    def meshes_of(self, node_name):
        return [obj for obj in self.collection.objects if obj.get("set_node") == node_name and obj.type == "MESH"]

    def descendants(self, node):
        names = [node.get("name")]
        if node.get("kind") == "group":
            for child in node.get("children") or []:
                names.extend(self.descendants(child))
        elif node.get("kind") == "repeat" and isinstance(node.get("child"), dict):
            names.extend(self.descendants(node["child"]))
        return names

    def build(self, node, parent, top=None):
        name = node.get("name")
        top = top or name
        try:
            here = parent @ local_matrix(node)
            kind = node.get("kind")
            if kind == "group":
                for child in node["children"]:
                    self.build(child, here, top)
            elif kind == "repeat":
                places = G.repeat_positions(node["from"], node["to"], node.get("count"), node.get("spacing"), node.get("ends", "both"))
                for place in places:
                    self.build(node["child"], here @ Matrix.Translation(place), top)
            else:
                for suffix, mesh, inside in self.parts_of(node):
                    placed = self.place(node, top, suffix, mesh, here @ inside, "pennant" if suffix.startswith(".p") else None)
                    mat_name = node.get("material")
                    spec = (self.plan.get("materials") or {}).get(mat_name) if mat_name else None
                    if isinstance(spec, dict) and spec.get("kind") == "image" and (spec.get("mapping") or "box") == "uv":
                        ensure_uvs(placed)
            if node.get("cutters") or node.get("cut_outline"):
                targets = []
                for piece in self.descendants(node):
                    targets.extend(self.meshes_of(piece))
                apply_cuts(targets, node, here)
        except KeyError as e:
            raise ValueError(f"{name}: the plan does not give {e.args[0]}") from e
        except (TypeError, IndexError) as e:
            raise ValueError(f"{name}: a field is not the shape the plan format asks for ({e})") from e
        except ValueError as e:
            text = str(e)
            raise ValueError(text if text.startswith(f"{name}:") or ":" in text.split(" ")[0] else f"{name}: {text}") from e

    def ground(self, ground):
        """What lies under and beyond the set: a disc, and a band at its edge that rises above every camera."""
        level, radius, top = float(ground["level"]), float(ground["radius"]), float(ground["horizon_top"])
        n = 128
        ring = [(radius * math.cos(2 * math.pi * i / n), radius * math.sin(2 * math.pi * i / n)) for i in range(n)]
        node = {"name": "set_ground", "kind": "ground"}
        if ground.get("material") not in self.materials or ground.get("horizon_material") not in self.materials:
            raise ValueError("ground: material and horizon_material must each name one of the plan's materials")
        disc = new_mesh("set_ground", [(x, y, level) for x, y in ring], [tuple(range(n))], self.materials[ground["material"]])
        self.place(node, "ground", "", disc, Matrix.Identity(4))
        verts = [(x, y, level) for x, y in ring] + [(x, y, top) for x, y in ring]
        faces = [((i + 1) % n, i, n + i, n + (i + 1) % n) for i in range(n)]
        band = new_mesh("set_horizon", verts, faces, self.materials[ground["horizon_material"]], smooth=True)
        self.place({"name": "set_horizon", "kind": "ground"}, "ground", "", band, Matrix.Identity(4))


def build_sky(sky):
    bpy.context.scene.world = sky_world(sky)
    return place_sun(sky["sun"])


def sky_world(sky, name="Set sky"):
    """The plan's sky as a world: its colours or the physical sky, and the sun's glow when the plan asks for one."""
    world = bpy.data.worlds.new(name)
    n = use_nodes(world)
    out = n.new("ShaderNodeOutputWorld")
    background = n.new("ShaderNodeBackground")
    n.tree.links.new(background.outputs[0], out.inputs["Surface"])
    n.put(background.inputs["Color"], sky_colour(n, sky))
    background.inputs["Strength"].default_value = float(sky.get("strength", 1.0))
    if sky["sun"].get("glow") is not None:
        sun_glow(n, out, background, sky["sun"])
    return world


def sky_colour(n, sky):
    """The sky's colour in the direction the world is looked at in, before sky.strength, as nodes in the world's tree."""
    if sky.get("kind", "gradient") == "physical":
        return physical_sky(n, sky).outputs[0]
    # the colour runs from the horizon's up to the sky's, by how far up the eye looks
    up = n.axis(n.new("ShaderNodeTexCoord").outputs["Generated"], "Z")
    return n.mix(n.math("MULTIPLY", up, 2.5, clamp=True), lin(sky.get("horizon_colour"), (0.74, 0.8, 0.88)), lin(sky.get("colour"), (0.25, 0.45, 0.85)))


def sun_glow(n, out, background, sun):
    """The bright sky round the sun (sky.sun.glow), added to the sky the camera sees.

    A second background is added to the sky's own, only on the rays the camera looks along (Light Path, Is
    Camera Ray): it is a picture in the sky and lights nothing. The lamp is not touched, so the shadows are
    the lamp's. The coverage picture is rendered with the world left out, so the glow is sky to the count,
    as the sky under it is. The nodes a test reads are named: "sun glow", "glow share"."""
    seen = n.new("ShaderNodeLightPath").outputs["Is Camera Ray"]
    share, colour, strength = glow_light(n, sun, n.new("ShaderNodeTexCoord").outputs["Generated"])
    halo = n.new("ShaderNodeBackground", name="sun glow")
    halo.inputs["Color"].default_value = (colour[0], colour[1], colour[2], 1.0)
    n.put(halo.inputs["Strength"], n.math("MULTIPLY", n.math("MULTIPLY", share, seen), strength))
    both = n.new("ShaderNodeAddShader")
    n.tree.links.new(background.outputs[0], both.inputs[0])
    n.tree.links.new(halo.outputs[0], both.inputs[1])
    n.tree.links.new(both.outputs[0], out.inputs["Surface"])


# the same model under the name each Blender gives it; all three take the sun's height and the air
SKY_MODELS = ("MULTIPLE_SCATTERING", "NISHITA", "SINGLE_SCATTERING")


def physical_sky(n, sky):
    """A sky worked out from the sun's height and the air, as one node. The sun's own disc is left to the lamp, which casts the shadows."""
    node = n.new("ShaderNodeTexSky")
    model = None
    for name in SKY_MODELS:
        try:
            node.sky_type = name
            model = name
            break
        except TypeError:
            continue
    if model is None:
        raise ValueError("this Blender has no physical sky the build knows")
    sun = sky["sun"]
    elevation, azimuth = math.radians(float(sun["elevation"])), math.radians(float(sun["azimuth"]))
    node.sun_disc = False
    node.sun_elevation = elevation
    # the node turns clockwise from +Y as seen from above; the plan's azimuth turns anticlockwise from +X.
    # Held by set_build_test.RendersAPhysicalSkyAndALook for a sun in +X and a sun in +Y.
    node.sun_rotation = math.pi / 2.0 - azimuth
    node.altitude = float(sky.get("altitude", 0.0))
    node.air_density = float(sky.get("air", 1.0))
    node.aerosol_density = float(sky.get("dust", 1.0))
    node.ozone_density = float(sky.get("ozone", 1.0))
    # read back by run() for the report: which sky a frame was lit by
    bpy.context.scene["set_sky_model"] = model
    return node


def place_sun(sun):
    scene = bpy.context.scene
    lamp = bpy.data.lights.new("Set sun", "SUN")
    lamp.energy = float(sun.get("strength", 4.0))
    lamp.angle = math.radians(float(sun.get("angle", 0.53)))
    lamp.color = lin(sun.get("colour"), (1.0, 1.0, 1.0))[:3]
    obj = bpy.data.objects.new("Set sun", lamp)
    # a sun lamp shines along its own -Z, so its +Z points at the sun
    to_sun = sun_direction(sun)
    obj.rotation_euler = to_sun.to_track_quat("Z", "Y").to_euler()
    obj.location = to_sun * 50.0
    obj["set_kind"] = "sun"
    scene.collection.objects.link(obj)
    return obj


# ---- cameras --------------------------------------------------------------------------------

def frame_of(camera, pct):
    """The plan's frame at this size, both sides even."""
    width, height = camera.get("frame") or (1080, 1920)
    even = lambda v: max(2, int(round(float(v) * pct / 100.0 / 2.0)) * 2)
    return even(width), even(height), int(width), int(height)


def camera_matrix(rotation, position):
    right, up, back = rotation
    return Matrix(((right[0], up[0], back[0], position[0]), (right[1], up[1], back[1], position[1]), (right[2], up[2], back[2], position[2]), (0.0, 0.0, 0.0, 1.0)))


def make_camera(spec, pct, far):
    """A camera set the way terrace_set2.py sets its own: fitted to the frame's height, the lens axis on horizon_row."""
    width, height, plan_width, plan_height = frame_of(spec, pct)
    focal_px = G.focal_pixels(spec["focal"], spec.get("focal_width") or plan_width, width)
    row = None if spec.get("horizon_row") is None else float(spec["horizon_row"]) * height / plan_height
    cam = bpy.data.cameras.new(f'cam_{spec["name"]}')
    cam.sensor_fit = "VERTICAL"
    cam.sensor_height = 36.0
    wanted = G.lens_of(focal_px, height)
    cam.lens = wanted
    if abs(cam.lens - wanted) > 1e-4 * max(1.0, wanted):
        raise ValueError(f'{spec["name"]}: this lens is {wanted:.3f} mm on a 36 mm frame and Blender holds it at {cam.lens:.3f}; the picture would not match the count. Use a longer focal')
    cam.shift_y = G.shift_y_of(row, height)
    cam.clip_start = NEAR
    cam.clip_end = far
    obj = bpy.data.objects.new(f'cam_{spec["name"]}', cam)
    obj["set_kind"] = "camera"
    obj["set_node"] = spec["name"]
    bpy.context.scene.collection.objects.link(obj)
    return {"name": spec["name"], "object": obj, "width": width, "height": height, "focal_px": focal_px, "row": row}


def view_rotation(view):
    if view.get("look_at") is not None:
        return G.camera_rotation(position=view["at"], look_at=view["look_at"])
    return G.camera_rotation(heading=float(view.get("heading", 0.0)), tilt=float(view.get("tilt", 0.0)))


def build_cameras(plan, pct):
    far = max(1000.0, 2.5 * float(plan["ground"]["radius"]))
    views, orbits = [], []
    for view in plan.get("views") or []:
        cam = make_camera(view, pct, far)
        cam["rotation"] = view_rotation(view)
        cam["position"] = tuple(float(v) for v in view["at"])
        cam["object"].matrix_world = camera_matrix(cam["rotation"], cam["position"])
        views.append(cam)
    for orbit in plan.get("orbits") or []:
        cam = make_camera(orbit, pct, far)
        centre = orbit["centre"]
        target = (float(centre[0]), float(centre[1]), float(orbit["look_at_height"]))
        places = G.orbit_positions(centre, orbit["radius"], orbit["height"], orbit["frames"], float(orbit.get("start", 0.0)), float(orbit.get("arc", 360.0)))
        cam["frames"] = [(place, G.camera_rotation(position=place, look_at=target)) for place in places]
        # the orbit is keyed on the camera, one key a frame, so the saved scene plays it
        obj, last = cam["object"], None
        for i, (place, rotation) in enumerate(cam["frames"]):
            matrix = camera_matrix(rotation, place)
            obj.location = place
            last = matrix.to_euler("XYZ", last) if last is not None else matrix.to_euler("XYZ")
            obj.rotation_euler = last
            obj.keyframe_insert("location", frame=i + 1)
            obj.keyframe_insert("rotation_euler", frame=i + 1)
        orbits.append(cam)
    return views, orbits


# ---- what was built, read back from the scene -----------------------------------------------

def world_box(obj):
    corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    return [min(c[i] for c in corners) for i in range(3)], [max(c[i] for c in corners) for i in range(3)]


def scene_record(plan):
    """Counts and bounds read from the scene's own objects, not from what the builder meant to make."""
    by_kind, by_node, lowest, low_name = {}, {}, None, None
    lo, hi = [math.inf] * 3, [-math.inf] * 3
    solids, count = [], 0
    for obj in bpy.data.objects:
        kind = obj.get("set_kind")
        if obj.type != "MESH" or kind is None:
            continue
        if kind == "ground":
            continue
        count += 1
        by_kind[kind] = by_kind.get(kind, 0) + 1
        by_node[obj["set_node"]] = by_node.get(obj["set_node"], 0) + 1
        box_lo, box_hi = world_box(obj)
        for i in range(3):
            lo[i], hi[i] = min(lo[i], box_lo[i]), max(hi[i], box_hi[i])
        if lowest is None or box_lo[2] < lowest:
            lowest, low_name = box_lo[2], obj["set_node"]
        if kind in SOLID_KINDS:
            solids.append({"object": obj, "top": obj["set_top"], "lo": box_lo, "hi": box_hi, "kind": kind})
        elif kind == "terrain":
            solids.append({"object": obj, "top": obj["set_top"], "lo": box_lo, "hi": box_hi, "kind": kind})
    flags = sum(int(m.get("set_flags", 0)) for m in bpy.data.meshes if m.users)
    record = {
        "objects": count,
        "by_kind": dict(sorted(by_kind.items())),
        "by_node": dict(sorted(by_node.items())),
        "flags": flags,
        "meshes": sum(1 for m in bpy.data.meshes if m.users),
        "materials": sorted(m.name for m in bpy.data.materials if m.get("set_kind") is not None),
        "bounds": {"min": [round(v, 4) for v in lo], "max": [round(v, 4) for v in hi]} if count else None,
        "ground_level": float(plan["ground"]["level"]),
        "lowest_z": None if lowest is None else round(lowest, 4),
        "lowest": low_name,
    }
    return record, solids


def crossings_of(obj, origin, direction, depsgraph):
    """How many times a ray leaves or enters one object. None when it cannot be counted."""
    at, crossings = origin.copy(), 0
    for _ in range(256):
        hit, where, _normal, _index = obj.ray_cast(at, direction, depsgraph=depsgraph)
        if not hit:
            return crossings
        crossings += 1
        # the step past a hit has to survive the 32-bit numbers Blender keeps a point in: far from the
        # object's own origin a fixed 1e-5 is lost, the same face is hit again, and the count is wrong
        at = where + direction * max(1e-5, max(abs(c) for c in where) * 2e-6)
    return None


def near_points(cam, position, rotation):
    """The camera's own position, then nine points across its near plane (corners, edges, middle).

    A picture shows an object's inside when the camera stands in it, and also when the near plane
    reaches into it: a camera a few millimetres in front of a wall, looking at the wall. A camera
    that is merely close and looks another way cuts nothing, and is not named.
    """
    right, up, back = rotation
    width, height, focal = cam["width"], cam["height"], cam["focal_px"]
    cy = height / 2.0 if cam["row"] is None else cam["row"]
    points = [tuple(float(v) for v in position)]
    for col in (0.0, width / 2.0, float(width)):
        for row in (0.0, height / 2.0, float(height)):
            u, v = (col - width / 2.0) / focal, (cy - row) / focal
            points.append(tuple(position[i] + NEAR * (-back[i] + right[i] * u + up[i] * v) for i in range(3)))
    return points


def inside_of(points, solids, depsgraph):
    """The plan object the camera is inside or under, or that its near plane cuts into; or "".

    `points` is near_points(): the camera's position first. A ray from inside a closed solid leaves
    it an odd number of times, whichever way it goes; two rays must agree. A count that cannot be
    made is read as inside, never as outside. A terrain is a surface and not a solid: the camera is
    under it when a ray straight up from the camera meets it.
    """
    here = points[0]
    for solid in solids:
        obj = solid["object"]
        inverse = obj.matrix_world.inverted()
        if solid["kind"] == "terrain":
            if solid["lo"][0] <= here[0] <= solid["hi"][0] and solid["lo"][1] <= here[1] <= solid["hi"][1] and here[2] <= solid["hi"][2]:
                up = (inverse.to_3x3() @ Vector((0.0, 0.0, 1.0))).normalized()
                hit, _w, _n, _i = obj.ray_cast(inverse @ Vector(here), up, depsgraph=depsgraph)
                if hit:
                    return solid["top"]
            continue
        for point in points:
            if any(point[i] < solid["lo"][i] or point[i] > solid["hi"][i] for i in range(3)):
                continue
            origin = inverse @ Vector(point)
            agree = 0
            for probe in PROBES:
                direction = (inverse.to_3x3() @ probe).normalized()
                crossings = crossings_of(obj, origin, direction, depsgraph)
                agree += 1 if crossings is None else crossings % 2
            if agree == len(PROBES):
                return solid["top"]
    return ""


# ---- rendering ------------------------------------------------------------------------------

FILM = {"standard": "Standard", "agx": "AgX", "filmic": "Filmic"}
CONTRAST = {
    "AgX": {"none": "None", "low": "AgX - Medium Low Contrast", "medium": "AgX - Base Contrast", "high": "AgX - Medium High Contrast"},
    "Filmic": {"none": "None", "low": "Medium Low Contrast", "medium": "Medium Contrast", "high": "Medium High Contrast"},
}


def apply_look(look):
    """How the frames are developed, and whether light bounces. It changes no object and nothing that is counted."""
    scene = bpy.context.scene
    look = look or {}
    film = FILM[look.get("film", "standard")]
    try:
        scene.view_settings.view_transform = film
    except TypeError:
        raise ValueError(f'this Blender cannot develop a frame as "{look.get("film")}"')
    wanted = CONTRAST.get(film, {}).get(look.get("contrast", "none"), "None")
    try:
        scene.view_settings.look = wanted
    except TypeError:
        if wanted != "None":
            raise ValueError(f'this Blender has no "{look.get("contrast")}" contrast for the film "{look.get("film")}"')
    scene.view_settings.exposure = float(look.get("exposure", 0.0))
    bounce = []
    if look.get("bounce"):
        # Eevee's screen-space ray tracing and bounce light, and a soft edge on the sun's shadows. Screen-space:
        # only what the frame can see bounces. A Blender without it is refused, so "bounce" never silently does nothing.
        if not hasattr(scene.eevee, "use_raytracing"):
            raise ValueError("this Blender's EEVEE cannot bounce light: take look.bounce out of the plan")
        scene.eevee.use_raytracing = True
        bounce.append("ray tracing")
        if hasattr(scene.eevee, "use_fast_gi"):
            scene.eevee.use_fast_gi = True
            bounce.append("fast bounce light")
        for lamp in bpy.data.lights:
            if hasattr(lamp, "use_shadow_jitter"):
                lamp.use_shadow_jitter = True
                if "soft shadow edges" not in bounce:
                    bounce.append("soft shadow edges")
    return {"film": film, "contrast": wanted, "exposure": float(scene.view_settings.exposure), "bounce": bounce,
            "sky": str(scene.get("set_sky_model", "gradient"))}


def render_setup(samples, look=None):
    scene = bpy.context.scene
    engine = None
    for name in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = name
            engine = name
            break
        except TypeError:
            continue
    if engine is None:
        raise ValueError("this Blender has no EEVEE render engine")
    applied = apply_look(look)
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_percentage = 100
    scene.eevee.taa_render_samples = samples
    return engine, applied


def read_coverage(path):
    """The alpha of a rendered PNG, top row first: 1 where an object covers the pixel."""
    import numpy as np

    image = bpy.data.images.load(path, check_existing=False)
    try:
        width, height = image.size
        buffer = np.empty(width * height * 4, dtype=np.float32)
        image.pixels.foreach_get(buffer)
    finally:
        bpy.data.images.remove(image)
    return buffer.reshape(height, width, 4)[::-1, :, 3]


def render_frame(cam, rotation, picture, scratch, samples):
    """One frame twice: the picture, then the same frame with the world left out, which is counted."""
    scene = bpy.context.scene
    render = scene.render
    scene.camera = cam["object"]
    render.resolution_x, render.resolution_y = cam["width"], cam["height"]
    render.film_transparent = False
    render.image_settings.color_mode = "RGB"
    scene.eevee.taa_render_samples = samples
    render.filepath = picture
    bpy.ops.render.render(write_still=True)

    alpha = coverage_pass(scratch, samples)
    if alpha.shape != (cam["height"], cam["width"]):
        raise ValueError(f"a frame came back {alpha.shape[1]} by {alpha.shape[0]} and not {cam['width']} by {cam['height']}")
    G.check_coverage(alpha, cam["name"])
    return G.void_stats(alpha, rotation, cam["focal_px"], cam["row"])


def coverage_pass(scratch, samples):
    """The scene's current camera and size rendered with the world left out; its alpha, top row first."""
    scene = bpy.context.scene
    render = scene.render
    width_was = render.filter_size
    render.film_transparent = True
    render.image_settings.color_mode = "RGBA"
    scene.eevee.taa_render_samples = 1
    render.filter_size = 0.01   # one sample at the pixel's middle: a pixel is covered or it is not
    render.filepath = scratch
    try:
        bpy.ops.render.render(write_still=True)
    finally:
        render.filter_size = width_was
        render.film_transparent = False
        render.image_settings.color_mode = "RGB"
        scene.eevee.taa_render_samples = samples
    return read_coverage(scratch)


def check_measurement(record, plan, scratch, samples):
    """Prove the coverage picture can read "nothing" before any frame is counted.

    A camera is stood above everything the plan built and pointed up at the open sky. Every pixel
    of its coverage picture has to read empty. If the pass came back opaque (no alpha, or a film
    that is not transparent) every frame of the build would read "no void" and a set with holes
    would be stored as complete; this stops the job instead. A coverage pass that reads everything
    as empty needs no check of its own: it makes every frame show void, never a false "complete".
    """
    scene = bpy.context.scene
    bounds = record["bounds"]
    top = max(bounds["max"][2], float(plan["ground"]["horizon_top"]), float(plan["ground"]["level"])) + 100.0
    place = ((bounds["min"][0] + bounds["max"][0]) / 2.0, (bounds["min"][1] + bounds["max"][1]) / 2.0, top)
    data = bpy.data.cameras.new("cam_measure_check")
    data.clip_start, data.clip_end = NEAR, 1000.0
    obj = bpy.data.objects.new("cam_measure_check", data)
    scene.collection.objects.link(obj)
    obj.matrix_world = camera_matrix(G.camera_rotation(heading=0.0, tilt=-60.0), place)
    camera_was, size_was = scene.camera, (scene.render.resolution_x, scene.render.resolution_y)
    scene.camera = obj
    scene.render.resolution_x, scene.render.resolution_y = 64, 64
    try:
        alpha = coverage_pass(scratch, samples)
    finally:
        scene.camera = camera_was
        scene.render.resolution_x, scene.render.resolution_y = size_was
        bpy.data.objects.remove(obj)
        bpy.data.cameras.remove(data)
    G.check_coverage(alpha, "the check of the measurement")
    covered = int((alpha >= 0.5).sum())
    if covered:
        raise ValueError(f"the coverage measurement is not working: a camera above the whole set, looking up at open sky, read {covered} of {alpha.size} pixels as covered. "
                         "No void count from this build could be trusted, so nothing is counted")


def render_all(views, orbits, checks, out_dir, samples, record, plan):
    """Every picture, counted. Where each camera stands was worked out before the first render
    (`checks`), on a scene no render had touched; it is read from there and not worked out again."""
    scene = bpy.context.scene
    view_inside = {row["name"]: row["inside"] for row in checks["views"]}
    orbit_inside = {row["name"]: row["inside_frames"] for row in checks["orbits"]}
    scratch = os.path.join(out_dir, "tmp_coverage.png")
    if views or orbits:
        check_measurement(record, plan, scratch, samples)
    total = len(views) + sum(len(o["frames"]) for o in orbits)
    done = 0
    view_rows, orbit_rows = [], []
    for cam in views:
        file = f'view_{cam["name"]}.png'
        stats = render_frame(cam, cam["rotation"], os.path.join(out_dir, file), scratch, samples)
        done += 1
        say(0.2 + 0.78 * done / max(1, total), f'view {cam["name"]} rendered')
        view_rows.append({"name": cam["name"], "file": file, "width": cam["width"], "height": cam["height"], **stats, "inside": view_inside[cam["name"]]})
    for cam in orbits:
        folder = f'orbit_{cam["name"]}'
        os.makedirs(os.path.join(out_dir, folder), exist_ok=True)
        void_frames, inside_frames, void_pixels = [], orbit_inside[cam["name"]], 0
        for i, (place, rotation) in enumerate(cam["frames"]):
            scene.frame_set(i + 1)
            stats = render_frame(cam, rotation, os.path.join(out_dir, folder, f"f_{i + 1:04d}.png"), scratch, samples)
            if stats["void"] > 0:
                void_frames.append({"frame": i + 1, "void": stats["void"], "void_share": round(stats["void_share"], 6)})
                void_pixels += stats["void"]
            done += 1
            say(0.2 + 0.78 * done / max(1, total), f'orbit {cam["name"]} frame {i + 1} of {len(cam["frames"])}')
        worst = max(void_frames, key=lambda f: f["void"]) if void_frames else None
        orbit_rows.append({"name": cam["name"], "dir": folder, "pattern": "f_%04d.png", "start": 1, "frames": len(cam["frames"]), "width": cam["width"], "height": cam["height"],
                           "pixels": cam["width"] * cam["height"], "void_pixels": void_pixels, "void_frames": void_frames, "worst": worst, "inside_frames": inside_frames})
    if os.path.exists(scratch):
        os.remove(scratch)
    return view_rows, orbit_rows


def camera_checks(views, orbits, solids):
    """Where each camera stands, checked without a render: is it inside something?"""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    rows = {"views": [], "orbits": []}
    for cam in views:
        heading, tilt = G.heading_tilt_of(cam["rotation"])
        rows["views"].append({"name": cam["name"], "at": [round(v, 4) for v in cam["position"]], "heading": round(heading, 4), "tilt": round(tilt, 4),
                              "width": cam["width"], "height": cam["height"], "lens_mm": round(cam["object"].data.lens, 5), "shift_y": round(cam["object"].data.shift_y, 6),
                              "inside": inside_of(near_points(cam, cam["position"], cam["rotation"]), solids, depsgraph)})
    for cam in orbits:
        inside = [{"frame": i + 1, "object": hit} for i, (place, turn) in enumerate(cam["frames"]) for hit in [inside_of(near_points(cam, place, turn), solids, depsgraph)] if hit]
        rows["orbits"].append({"name": cam["name"], "frames": len(cam["frames"]), "width": cam["width"], "height": cam["height"], "inside_frames": inside})
    return rows


# ---- the job --------------------------------------------------------------------------------

def clear_scene():
    for group in (bpy.data.objects, bpy.data.meshes, bpy.data.lights, bpy.data.cameras, bpy.data.materials, bpy.data.worlds):
        for block in list(group):
            group.remove(block)
    for collection in list(bpy.data.collections):
        bpy.data.collections.remove(collection)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0


def air_record(sky, hazed=None):
    """What a build did about the air, for the report: the haze by distance and the sun's glow, or None for each.
    `hazed` is (the haze's one colour as light, where it came from) when the plan asks for haze."""
    haze, glow = sky.get("haze"), sky["sun"].get("glow")
    return {
        "haze": None if haze is None else {"start": float(haze["start"]), "full": float(haze["full"]), "strength": float(haze["strength"]),
                                           "colour": hazed[1], "light": [round(float(v), 5) for v in hazed[0]]},
        "glow": None if glow is None else {"size": float(glow["size"]), "strength": float(glow["strength"])},
    }


def read_textures(path):
    """The record the worker wrote: a texture's path in Storage to the file it downloaded. No file, no textures."""
    if not path:
        return {}
    try:
        with open(path) as fh:
            record = json.load(fh)
    except (OSError, ValueError) as e:
        raise ValueError(f"the list of texture files handed to this build could not be read ({type(e).__name__})") from e
    if not isinstance(record, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in record.items()):
        raise ValueError("the list of texture files handed to this build is not a record of path to file")
    return record


def check_whole_plan(plan):
    """The plan's shape, and the three records every build reads. Returns (nodes, instances)."""
    nodes, instances = G.check_plan(plan)
    for key in ("materials", "sky", "ground"):
        if not isinstance(plan.get(key), dict):
            raise ValueError(f"the plan has no {key}")
    if not isinstance(plan["sky"].get("sun"), dict):
        raise ValueError("the plan's sky has no sun")
    return nodes, instances


def build_set(plan, pictures, out, progress=say):
    """Everything a plan lays out, built into an emptied scene: its materials, its objects, its ground, its sky
    and its sun. No camera and no render. Returns (the builder, the haze's colour or None). A shot guide
    (shot_guide.py) builds its set through here, so a guide and a set build draw one plan the same way."""
    clear_scene()
    builder = SetBuilder(plan, pictures)
    sky = plan["sky"]
    if sky.get("haze") is not None and not isinstance(sky["haze"], dict):
        raise ValueError("sky.haze is not a record")
    if sky["sun"].get("glow") is not None and not isinstance(sky["sun"]["glow"], dict):
        raise ValueError("sky.sun.glow is not a record")
    # the haze's one colour, worked out here once: every material is handed the same plain value
    hazed = haze_colour(sky, os.path.join(out, "tmp_sky.exr")) if sky.get("haze") is not None else None
    air = (sky["haze"], hazed[0]) if hazed else None
    for name, spec in plan["materials"].items():
        builder.materials[name] = make_material(name, spec, builder.flat_materials, builder.pictures, builder.textured_materials, air)
    progress(0.04, f"{len(builder.materials)} materials made, {len(builder.textured_materials)} of them from {len(builder.pictures.read)} picture files")
    top_level = plan["objects"]
    for i, node in enumerate(top_level):
        builder.build(node, Matrix.Identity(4))
        progress(0.04 + 0.1 * (i + 1) / len(top_level), f'{node.get("name")} built')
    builder.ground(plan["ground"])
    build_sky(plan["sky"])
    cameras = place_projection_cameras(plan)
    apply_plan_projections(plan, builder, cameras)
    builder.marks = place_marks(plan, builder.collection)
    return builder, hazed


def walk_nodes(nodes):
    for node in nodes or []:
        if not isinstance(node, dict):
            continue
        yield node
        if node.get("kind") == "group":
            yield from walk_nodes(node.get("children"))
        elif node.get("kind") == "repeat" and isinstance(node.get("child"), dict):
            yield from walk_nodes([node["child"]])


def apply_plan_projections(plan, builder, cameras):
    """Project each named picture from its plan camera onto the pieces that ask for it."""
    pictures = builder.pictures
    for node in walk_nodes(plan.get("objects")):
        project = node.get("project")
        if not isinstance(project, dict):
            continue
        camera = cameras.get(project.get("camera"))
        if camera is None:
            raise ValueError(f'{node.get("name")}: project.camera names a camera the plan does not have')
        image = pictures.load(node.get("name"), "project", asset_key(project["asset_id"]), False)
        targets = []
        for piece in builder.descendants(node):
            targets.extend(builder.meshes_of(piece))
        for obj in targets:
            fallback = obj.data.materials[0] if obj.data.materials else None
            if fallback is None:
                mat_name = node.get("material")
                fallback = builder.materials.get(mat_name) if mat_name else None
            apply_projection(obj, camera, image, fallback)


def run(args):
    started = time.time()
    with open(args.plan) as fh:
        plan = json.load(fh)
    nodes, instances = check_whole_plan(plan)
    if not 10 <= args.pct <= 200:
        raise ValueError("--pct must be between 10 and 200")
    if not 1 <= args.samples <= 256:
        raise ValueError("--samples must be between 1 and 256")
    os.makedirs(args.out, exist_ok=True)

    say(0.01, f"building {instances} objects from {nodes} in the plan")
    builder, hazed = build_set(plan, Pictures(read_textures(args.textures)), args.out)
    sky = plan["sky"]
    views, orbits = build_cameras(plan, args.pct)
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = max([len(o["frames"]) for o in orbits] or [1])
    scene.render.fps = 24
    if views or orbits:
        scene.camera = (views or orbits)[0]["object"]
    engine, look = render_setup(args.samples, plan.get("look"))
    bpy.context.view_layer.update()

    record, solids = scene_record(plan)
    if not record["objects"]:
        raise ValueError("the plan builds no object: everything in it is skipped or lays out nothing")
    checks = camera_checks(views, orbits, solids)
    blend = os.path.join(args.out, "set.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True, check_existing=False)
    say(0.2, "the scene is saved")

    view_rows, orbit_rows = [], []
    if not args.no_render:
        view_rows, orbit_rows = render_all(views, orbits, checks, args.out, args.samples, record, plan)
        for row in checks["orbits"]:
            # the same list is in the orbit's own row below; a long orbit's report stays inside what AVT stores
            row["inside_count"] = len(row.pop("inside_frames"))
    report = {
        "version": REPORT_VERSION,
        "plan_name": str(plan.get("name", ""))[:80],
        "rendered": not args.no_render,
        "pct": args.pct,
        "samples": args.samples,
        "engine": engine,
        "look": look,
        "air": air_record(sky, hazed),
        "blender": bpy.app.version_string,
        "planned": {"objects": nodes, "instances": instances},
        "scene": record,
        "skipped": builder.skipped,
        "flat_materials": builder.flat_materials,
        "textured_materials": builder.textured_materials,
        "marks": getattr(builder, "marks", []),
        "textures": sorted(builder.pictures.read.values(), key=lambda t: t["path"]),
        "texture_loads": sum(t["loads"] for t in builder.pictures.read.values()),
        "texture_bytes_packed": builder.pictures.bytes,
        "checks": checks,
        "views": view_rows,
        "orbits": orbit_rows,
        "blend_bytes": os.path.getsize(blend),
        "seconds": round(time.time() - started, 1),
    }
    with open(os.path.join(args.out, "report.json"), "w") as fh:
        json.dump(report, fh, indent=1)
        fh.write("\n")
    say(1.0, "done")
    print(json.dumps({
        "ok": True,
        "blend": "set.blend",
        "report": "report.json",
        "views": [{"name": v["name"], "file": v["file"]} for v in view_rows],
        "orbits": [{"name": o["name"], "dir": o["dir"], "pattern": o["pattern"], "start": o["start"], "frames": o["frames"]} for o in orbit_rows],
    }), flush=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(prog="set_build.py")
    parser.add_argument("--plan", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--textures", default="")
    parser.add_argument("--pct", type=float, default=50.0)
    parser.add_argument("--samples", type=int, default=16)
    parser.add_argument("--no-render", action="store_true")
    args = parser.parse_args(argv)
    try:
        run(args)
    except ValueError as e:
        print(f"The set was not built: {e}. Change the plan on Setup, save it and build again.", file=sys.stderr, flush=True)
        sys.exit(1)
    except Exception as e:  # noqa: BLE001
        traceback.print_exc()
        print(f"The set was not built: Blender stopped on {type(e).__name__} ({str(e)[:200]}). Read the worker's log on the Studio, then build again.", file=sys.stderr, flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
