"""The Partnership material wall as a BUILT 3D set in Blender (Cycles). $0, deterministic (fixed seed).

Fendi, 20 Nov 2026: "we need to build the wall of fabrics and material ... DO NOT put me in the front of an AI
generated image we most likely will need to build the wall in blender ... The wall will be used for B role as well so
it's important that we do build the entire wall out now. we want colorful but fall colorful with burgandy, forest
greens, marigold yellow, mustard, olive etc. carbon fiber, gold and so on".

Nothing here is a generated picture: every panel is geometry (an upholstered or a hard slab standing off a backing
wall), every material is a shader written below (its patterns are computed: weave, ribs, quilting, grain), and the
light is the room's.

usage (Blender 5.3, headless):
  blender -b --factory-startup -P material_wall_build.py -- material_wall.json <out_dir>
        [--cam wide|perf|<name>] [--pct 100] [--samples 128] [--save 1] [--only-save 1]
Writes <out_dir>/wall_<cam>.png and, with --save 1, <out_dir>/material_wall.blend.
"""
import json
import math
import random
import sys

import bpy
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
P = json.load(open(argv[0]))
OUT = argv[1]
opt = {"cam": "wide", "pct": "100", "samples": "128", "save": "0", "only-save": "0"}
for i in range(2, len(argv), 2):
    opt[argv[i].lstrip("-")] = argv[i + 1]

rng = random.Random(P["seed"])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------------------------------------- small node helpers


def sock(sockets, *names, idx=0):
    for n in names:
        if n in sockets:
            return sockets[n]
    return sockets[idx]


class M:
    """One material and shorthand for its node tree. Coordinates are OBJECT space in metres (x across, z up)."""

    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.nt = self.mat.node_tree
        self.n = self.nt.nodes
        self.l = self.nt.links
        self.bsdf = next(x for x in self.n if x.type == "BSDF_PRINCIPLED")
        tc = self.n.new("ShaderNodeTexCoord")
        info = self.n.new("ShaderNodeObjectInfo")
        # a per-panel offset so two panels of one material are never the same patch
        add = self.n.new("ShaderNodeVectorMath"); add.operation = "ADD"
        mul = self.n.new("ShaderNodeVectorMath"); mul.operation = "SCALE"
        self.l.new(sock(info.outputs, "Location", idx=0), mul.inputs[0])
        sock(mul.inputs, "Scale", idx=3).default_value = 7.3
        self.l.new(sock(tc.outputs, "Object", idx=3), add.inputs[0])
        self.l.new(mul.outputs[0], add.inputs[1])
        self.p = add.outputs[0]
        self.rand = sock(info.outputs, "Random", idx=5)

    def set(self, **kw):
        for k, v in kw.items():
            name = k.replace("_", " ")
            if name in self.bsdf.inputs:
                self.bsdf.inputs[name].default_value = v

    def mapping(self, scale=(1, 1, 1), rot=(0, 0, 0), vec=None):
        m = self.n.new("ShaderNodeMapping")
        m.inputs["Scale"].default_value = scale
        m.inputs["Rotation"].default_value = rot
        self.l.new(vec or self.p, m.inputs["Vector"])
        return m.outputs[0]

    def noise(self, vec, scale, detail=6.0, rough=0.55, distortion=0.0):
        t = self.n.new("ShaderNodeTexNoise")
        t.inputs["Scale"].default_value = scale
        t.inputs["Detail"].default_value = detail
        t.inputs["Roughness"].default_value = rough
        t.inputs["Distortion"].default_value = distortion
        self.l.new(vec, t.inputs["Vector"])
        return sock(t.outputs, "Fac", "Factor", idx=0)

    def voronoi(self, vec, scale, feature="F1", randomness=1.0):
        t = self.n.new("ShaderNodeTexVoronoi")
        t.feature = feature
        t.inputs["Scale"].default_value = scale
        t.inputs["Randomness"].default_value = randomness
        self.l.new(vec, t.inputs["Vector"])
        return sock(t.outputs, "Distance", idx=0)

    def wave(self, vec, scale, distortion=0.0, detail=2.0, detail_scale=1.0, bands_dir="X"):
        t = self.n.new("ShaderNodeTexWave")
        t.wave_type = "BANDS"; t.bands_direction = bands_dir
        t.inputs["Scale"].default_value = scale
        t.inputs["Distortion"].default_value = distortion
        t.inputs["Detail"].default_value = detail
        t.inputs["Detail Scale"].default_value = detail_scale
        self.l.new(vec, t.inputs["Vector"])
        return sock(t.outputs, "Fac", "Factor", idx=1)

    def ramp(self, fac, stops):
        r = self.n.new("ShaderNodeValToRGB")
        els = r.color_ramp.elements
        while len(els) < len(stops):
            els.new(0.5)
        for e, (pos, col) in zip(els, stops):
            e.position = pos
            e.color = (*col, 1.0) if len(col) == 3 else col
        self.l.new(fac, r.inputs[0])
        return r.outputs[0]

    def math(self, op, a, b=None, clamp=False):
        m = self.n.new("ShaderNodeMath"); m.operation = op; m.use_clamp = clamp
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                m.inputs[i].default_value = v
            else:
                self.l.new(v, m.inputs[i])
        return m.outputs[0]

    def mix(self, fac, a, b):
        m = self.n.new("ShaderNodeMix"); m.data_type = "RGBA"
        ins = [s for s in m.inputs if s.type == "RGBA"]
        for s, v in ((m.inputs[0], fac), (ins[0], a), (ins[1], b)):
            if isinstance(v, (int, float)):
                s.default_value = v
            elif isinstance(v, (tuple, list)):
                s.default_value = (*v, 1.0) if len(v) == 3 else v
            else:
                self.l.new(v, s)
        return next(s for s in m.outputs if s.type == "RGBA")

    def bump(self, height, strength, distance=0.001, normal=None):
        b = self.n.new("ShaderNodeBump")
        b.inputs["Strength"].default_value = strength
        b.inputs["Distance"].default_value = distance
        self.l.new(height, b.inputs["Height"])
        if normal is not None:
            self.l.new(normal, b.inputs["Normal"])
        return b.outputs[0]

    def image(self, img, vec, colorspace="sRGB"):
        t = self.n.new("ShaderNodeTexImage")
        t.image = img; t.extension = "REPEAT"; t.interpolation = "Cubic"
        img.colorspace_settings.name = colorspace
        self.l.new(vec, t.inputs["Vector"])
        return t.outputs[0]

    def xz(self, scale):
        """the panel's face as a 2D pattern coordinate: (x, z) metres -> (u, v) repeats"""
        sep = self.n.new("ShaderNodeSeparateXYZ"); self.l.new(self.p, sep.inputs[0])
        com = self.n.new("ShaderNodeCombineXYZ")
        self.l.new(self.math("MULTIPLY", sep.outputs[0], scale), com.inputs[0])
        self.l.new(self.math("MULTIPLY", sep.outputs[2], scale), com.inputs[1])
        return com.outputs[0]

    def link(self, out, name):
        self.l.new(out, self.bsdf.inputs[name])


def lin(hexcol):
    """sRGB hex -> linear RGB tuple"""
    c = [int(hexcol[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c)


def shade(col, k):
    return tuple(max(0.0, min(1.0, v * k)) for v in col)


def new_image(name, arr):
    """arr: HxWx3 or HxW float 0..1 -> packed Blender image"""
    if arr.ndim == 2:
        arr = np.repeat(arr[..., None], 3, axis=2)
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, w, h, alpha=False, float_buffer=False)
    rgba = np.concatenate([arr, np.ones((h, w, 1))], axis=2).astype(np.float32)
    img.pixels.foreach_set(rgba[::-1].ravel())
    img.pack()
    return img


# ---------------------------------------------------------------------------------------------- computed patterns

def tex_twill(n=512, tows=8):
    """2x2 twill carbon weave. Returns (which tow is on top 0/1, height)."""
    y, x = np.mgrid[0:n, 0:n] / n * tows
    i, j = np.floor(x), np.floor(y)
    warp = (((i + j) % 4) < 2).astype(np.float32)             # vertical tow on top
    fx, fy = x - i, y - j
    across = np.where(warp > 0, fx, fy)                        # across the visible tow: a rounded bundle
    along = np.where(warp > 0, fy, fx)
    h = np.sqrt(np.clip(1 - (2 * across - 1) ** 2, 0, 1)) * 0.75 + 0.25 * np.sin(np.pi * along) ** 0.5
    fil = 0.5 + 0.5 * np.sin(2 * np.pi * across * 9)           # filaments along the tow
    return warp, np.clip(h * (0.94 + 0.06 * fil), 0, 1)


def tex_herringbone(n=768, cols=6, rows=24, seed=3):
    """Wool herringbone: zigzag twill lines in two yarn tones. Returns (tone 0..1, height)."""
    r = np.random.default_rng(seed)
    y, x = np.mgrid[0:n, 0:n] / n
    c = np.floor(x * cols)
    fx = x * cols - c
    slope = np.where(c % 2 == 0, 1.0, -1.0)
    d = (y * rows + slope * fx * (rows / cols) * 0.5) % 1.0
    tone = (d < 0.5).astype(np.float32)
    yarn = np.abs(np.sin(np.pi * d * 2)) ** 0.6
    fuzz = r.normal(0, 0.06, (n, n)).astype(np.float32)
    return np.clip(tone * 0.85 + 0.1 + fuzz, 0, 1), np.clip(yarn + fuzz, 0, 1)


def tex_corduroy(n=256, ribs=8):
    y, x = np.mgrid[0:n, 0:n] / n
    return (np.abs(np.sin(np.pi * x * ribs)) ** 0.55).astype(np.float32)


def tex_quilt(n=512):
    """Diamond quilting: pillows between stitched channels, with the stitch holes."""
    y, x = np.mgrid[0:n, 0:n] / n
    a = (x + y) % 1.0
    b = (x - y) % 1.0
    da = np.minimum(a, 1 - a)
    db = np.minimum(b, 1 - b)
    d = np.minimum(da, db)                                     # distance to the nearest stitch line, 0..0.5
    pillow = np.clip(d / 0.22, 0, 1) ** 0.5
    stitch = (d < 0.012) & (((a + b) * 24 % 1.0) < 0.55)
    return np.where(stitch, 0.0, pillow).astype(np.float32)


IMG = {}


def patterns():
    warp, h = tex_twill()
    IMG["twill_warp"] = new_image("twill_warp", warp)
    IMG["twill_h"] = new_image("twill_h", h)
    tone, hh = tex_herringbone()
    IMG["herr_tone"] = new_image("herr_tone", tone)
    IMG["herr_h"] = new_image("herr_h", hh)
    IMG["cord_h"] = new_image("cord_h", tex_corduroy())
    IMG["quilt_h"] = new_image("quilt_h", tex_quilt())


# ---------------------------------------------------------------------------------------------- the materials

def mat_leather(name, col, quilted=False):
    m = M(name)
    big = m.noise(m.mapping((1, 1, 1)), 3.0, 4, 0.6)
    base = m.mix(m.math("MULTIPLY", big, 0.55), shade(col, 0.72), shade(col, 1.12))
    grain = m.voronoi(m.mapping((1, 1, 1)), 1400.0, "F1")
    pores = m.noise(m.p, 5200.0, 2, 0.5)
    creases = m.noise(m.mapping((1, 1, 1)), 60.0, 8, 0.72, 1.2)
    h = m.math("ADD", m.math("MULTIPLY", grain, 0.7), m.math("ADD", m.math("MULTIPLY", pores, 0.15), m.math("MULTIPLY", creases, 0.35)))
    nrm = m.bump(h, 0.35, 0.0004)
    if quilted:
        q = m.image(IMG["quilt_h"], m.xz(1 / 0.13), "Non-Color")
        nrm = m.bump(q, 0.9, 0.012, nrm)
        base = m.mix(m.math("MULTIPLY", m.math("SUBTRACT", 1.0, q), 0.5), base, shade(col, 0.55))
    m.link(base, "Base Color")
    m.link(nrm, "Normal")
    m.link(m.math("ADD", 0.36, m.math("MULTIPLY", creases, 0.16)), "Roughness")
    m.set(Coat_Weight=0.12, Coat_Roughness=0.3, Sheen_Weight=0.08)
    return m.mat


def mat_suede(name, col, velvet=False):
    m = M(name)
    nap = m.noise(m.mapping((1.0, 1.0, 0.45)), 9.0 if not velvet else 4.5, 6, 0.68, 1.4)   # brushed patches
    fine = m.noise(m.p, 2600.0, 3, 0.6)
    lo, hi = (0.42, 1.25) if not velvet else (0.22, 1.05)
    base = m.mix(nap, shade(col, lo), shade(col, hi))
    m.link(base, "Base Color")
    m.link(m.bump(fine, 0.25, 0.0003), "Normal")
    m.set(Roughness=0.95 if not velvet else 0.8, Sheen_Weight=0.18 if not velvet else 0.32, Sheen_Roughness=0.45 if not velvet else 0.3,
          Sheen_Tint=(*shade(col, 1.25), 1.0), Specular_IOR_Level=0.2)
    return m.mat


def mat_corduroy(name, col):
    m = M(name)
    rib = m.image(IMG["cord_h"], m.xz(1 / 0.036), "Non-Color")       # 8 ribs per 36 mm: 4.5 mm wales
    fine = m.noise(m.p, 3000.0, 2, 0.6)
    base = m.mix(rib, shade(col, 0.45), shade(col, 1.1))
    m.link(base, "Base Color")
    m.link(m.bump(m.math("ADD", rib, m.math("MULTIPLY", fine, 0.1)), 0.9, 0.0015), "Normal")
    m.set(Roughness=0.92, Sheen_Weight=0.18, Sheen_Roughness=0.4, Sheen_Tint=(*shade(col, 1.2), 1.0), Specular_IOR_Level=0.15)
    return m.mat


def mat_tweed(name, dark, light):
    m = M(name)
    uv = m.xz(1 / 0.2)
    tone = m.image(IMG["herr_tone"], uv, "Non-Color")
    h = m.image(IMG["herr_h"], uv, "Non-Color")
    slub = m.noise(m.p, 900.0, 3, 0.7)
    base = m.mix(tone, dark, light)
    base = m.mix(m.math("MULTIPLY", slub, 0.35), base, shade(light, 0.6))
    m.link(base, "Base Color")
    m.link(m.bump(m.math("ADD", h, m.math("MULTIPLY", slub, 0.3)), 0.8, 0.0008), "Normal")
    m.set(Roughness=1.0, Sheen_Weight=0.15, Sheen_Roughness=0.6, Specular_IOR_Level=0.1)
    return m.mat


def mat_satin(name, col):
    m = M(name)
    folds = m.noise(m.mapping((0.6, 1.0, 2.2)), 2.2, 3, 0.45, 0.6)
    weave = m.wave(m.mapping((1, 1, 1)), 4200.0, bands_dir="Z")
    m.link(m.mix(folds, shade(col, 0.8), shade(col, 1.15)), "Base Color")
    m.link(m.bump(m.math("ADD", folds, m.math("MULTIPLY", weave, 0.004)), 0.18, 0.004), "Normal")
    m.set(Roughness=0.3, Anisotropic=0.65, Sheen_Weight=0.1, Sheen_Roughness=0.25, Sheen_Tint=(*shade(col, 1.3), 1.0))
    return m.mat


def mat_carbon(name):
    m = M(name)
    uv = m.xz(1 / 0.044)                                             # 8 tows per 44 mm: 5.5 mm tows
    warp = m.image(IMG["twill_warp"], uv, "Non-Color")
    h = m.image(IMG["twill_h"], uv, "Non-Color")
    m.link(m.mix(warp, (0.012, 0.012, 0.014), (0.03, 0.03, 0.034)), "Base Color")
    m.link(m.math("MULTIPLY", warp, 0.25), "Anisotropic Rotation")
    m.link(m.bump(h, 0.7, 0.0009), "Normal")
    m.set(Metallic=0.55, Roughness=0.32, Anisotropic=0.85, Coat_Weight=1.0, Coat_Roughness=0.035)
    return m.mat


def mat_wood(name, light, dark, gloss=True, scale=1.0):
    m = M(name)
    # grain runs up the panel: stretch the coordinates along z
    warp = m.noise(m.mapping((2.0 * scale, 2.0 * scale, 0.25 * scale)), 1.6, 5, 0.6, 0.4)
    com = m.n.new("ShaderNodeCombineXYZ")
    sep = m.n.new("ShaderNodeSeparateXYZ"); m.l.new(m.p, sep.inputs[0])
    m.l.new(m.math("ADD", sep.outputs[0], m.math("MULTIPLY", warp, 0.16 / scale)), com.inputs[0])
    m.l.new(sep.outputs[1], com.inputs[1])
    m.l.new(m.math("MULTIPLY", sep.outputs[2], 0.06), com.inputs[2])
    rings = m.wave(com.outputs[0], 9.0 * scale, distortion=2.2, detail=4, detail_scale=0.8, bands_dir="X")
    streak = m.noise(m.mapping((34.0 * scale, 34.0 * scale, 1.3 * scale)), 1.0, 9, 0.66, 0.5)
    fibre = m.noise(m.mapping((900.0, 900.0, 14.0)), 1.0, 4, 0.6)
    fac = m.math("ADD", m.math("MULTIPLY", streak, 0.62), m.math("ADD", m.math("MULTIPLY", rings, 0.2), m.math("MULTIPLY", fibre, 0.18)))
    m.link(m.ramp(fac, [(0.18, dark), (0.5, tuple((a + b) / 2 for a, b in zip(light, dark))), (0.82, light)]), "Base Color")
    m.link(m.bump(fibre, 0.12 if gloss else 0.3, 0.0003), "Normal")
    m.link(m.math("ADD", 0.22 if gloss else 0.42, m.math("MULTIPLY", fibre, 0.1)), "Roughness")
    m.set(Coat_Weight=1.0 if gloss else 0.15, Coat_Roughness=0.04 if gloss else 0.3)
    return m.mat


GOLD = (0.95, 0.62, 0.22)


def mat_gold(name, kind):
    m = M(name)
    m.set(Metallic=1.0)
    if kind == "brushed":
        streak = m.noise(m.mapping((14.0, 14.0, 1400.0)), 1.0, 3, 0.6)
        m.link(m.mix(streak, shade(GOLD, 0.86), GOLD), "Base Color")
        m.link(m.math("ADD", 0.2, m.math("MULTIPLY", streak, 0.16)), "Roughness")
        m.link(m.bump(streak, 0.08, 0.0002), "Normal")
        m.set(Anisotropic=0.8, Anisotropic_Rotation=0.25)
    elif kind == "hammered":
        dents = m.voronoi(m.mapping((1, 1, 1)), 46.0, "SMOOTH_F1", 1.0)
        fine = m.noise(m.p, 900.0, 3, 0.6)
        m.link(m.mix(dents, shade(GOLD, 0.9), GOLD), "Base Color")
        m.link(m.bump(m.math("ADD", dents, m.math("MULTIPLY", fine, 0.04)), 1.0, 0.004), "Normal")
        m.link(m.math("ADD", 0.14, m.math("MULTIPLY", fine, 0.12)), "Roughness")
    elif kind == "plain":
        m.set(Base_Color=(*GOLD, 1.0), Roughness=0.22)
    else:                                                            # leaf: hand-laid squares, each a little different
        t = m.n.new("ShaderNodeTexBrick")
        t.offset = 0.0
        t.inputs["Scale"].default_value = 1.0
        t.inputs["Mortar Size"].default_value = 0.004
        t.inputs["Brick Width"].default_value = 0.085
        t.inputs["Row Height"].default_value = 0.085
        t.inputs["Color1"].default_value = (*shade(GOLD, 0.82), 1)
        t.inputs["Color2"].default_value = (*shade(GOLD, 1.0), 1)
        t.inputs["Mortar"].default_value = (*shade(GOLD, 0.55), 1)
        m.l.new(m.xz(1.0), t.inputs["Vector"])
        crinkle = m.noise(m.mapping((1, 1, 1)), 220.0, 6, 0.7, 0.8)
        m.link(t.outputs[0], "Base Color")
        m.link(m.bump(m.math("ADD", crinkle, sock(t.outputs, "Fac", "Factor", idx=1)), 0.35, 0.0006), "Normal")
        m.link(m.math("ADD", 0.26, m.math("MULTIPLY", crinkle, 0.25)), "Roughness")
    return m.mat


def mat_plain(name, col, rough=0.8, metallic=0.0):
    m = M(name)
    m.set(Base_Color=(*col, 1.0), Roughness=rough, Metallic=metallic)
    return m.mat


def build_materials():
    patterns()
    C = {k: lin(v) for k, v in P["palette"].items() if not k.startswith("_")}
    lib = {}
    for c in ("burgundy", "oxblood", "cognac", "forest", "olive", "tobacco"):
        lib[f"leather_{c}"] = (mat_leather(f"leather_{c}", C[c]), "soft")
    for c in ("burgundy", "forest", "cognac", "mustard"):
        lib[f"quilted_{c}"] = (mat_leather(f"quilted_{c}", C[c], quilted=True), "soft")
    for c in ("mustard", "olive", "rust", "burgundy", "moss", "forest"):
        lib[f"suede_{c}"] = (mat_suede(f"suede_{c}", C[c]), "soft")
    for c in ("marigold", "forest", "burgundy", "emerald"):
        lib[f"velvet_{c}"] = (mat_suede(f"velvet_{c}", C[c], velvet=True), "soft")
    for c in ("mustard", "olive", "rust", "moss"):
        lib[f"corduroy_{c}"] = (mat_corduroy(f"corduroy_{c}", C[c]), "soft")
    lib["tweed_olive"] = (mat_tweed("tweed_olive", C["olive"], C["cream"]), "soft")
    lib["tweed_brown"] = (mat_tweed("tweed_brown", C["tobacco"], C["mustard"]), "soft")
    lib["tweed_burgundy"] = (mat_tweed("tweed_burgundy", C["oxblood"], C["camel"]), "soft")
    for c in ("burgundy", "forest", "marigold", "black"):
        lib[f"satin_{c}"] = (mat_satin(f"satin_{c}", C[c]), "soft")
    lib["carbon"] = (mat_carbon("carbon"), "hard")
    lib["walnut_gloss"] = (mat_wood("walnut_gloss", lin("#8A5A30"), lin("#2E170B"), True), "hard")
    lib["oak_satin"] = (mat_wood("oak_satin", lin("#B07F3F"), lin("#6A4520"), False, 1.3), "hard")
    lib["mahogany_gloss"] = (mat_wood("mahogany_gloss", lin("#7A2E1C"), lin("#2A0C08"), True, 0.8), "hard")
    for k in ("brushed", "hammered", "leaf"):
        lib[f"gold_{k}"] = (mat_gold(f"gold_{k}", k), "hard")
    return lib


# ---------------------------------------------------------------------------------------------- the wall

def split(rect, depth, out):
    """guillotine cuts of the wall into panels (metres); stops inside the size range of the params"""
    x0, z0, x1, z1 = rect
    w, h = x1 - x0, z1 - z0
    lo, hi = P["panel_min_m"], P["panel_max_m"]
    if (w <= hi and h <= hi and (depth > 2 and rng.random() < 0.45)) or (w < 2 * lo and h < 2 * lo):
        out.append(rect); return
    cut_x = (w / h > 1.25) if abs(math.log(w / h)) > 0.22 else rng.random() < 0.5
    if cut_x and w >= 2 * lo:
        c = x0 + rng.uniform(max(lo, w * 0.3), min(w - lo, w * 0.7))
        split((x0, z0, c, z1), depth + 1, out); split((c, z0, x1, z1), depth + 1, out)
    elif h >= 2 * lo:
        c = z0 + rng.uniform(max(lo, h * 0.3), min(h - lo, h * 0.7))
        split((x0, z0, x1, c), depth + 1, out); split((x0, c, x1, z1), depth + 1, out)
    elif w >= 2 * lo:
        c = x0 + rng.uniform(lo, w - lo)
        split((x0, z0, c, z1), depth + 1, out); split((c, z0, x1, z1), depth + 1, out)
    else:
        out.append(rect)


NAIL = {}


def nails(rect, front, gap):
    """brass upholstery nails along a leather panel's border, 32 mm apart"""
    if not NAIL:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.0055, segments=12, ring_count=6)
        o = bpy.context.active_object
        o.scale = (1, 0.55, 1); bpy.ops.object.transform_apply(scale=True)
        for p in o.data.polygons:
            p.use_smooth = True
        o.data.materials.append(mat_gold("nail_brass", "plain"))
        NAIL["mesh"] = o.data
        bpy.data.objects.remove(o)
    x0, z0, x1, z1 = rect
    inset = gap / 2 + 0.03
    xa, xb, za, zb = x0 + inset, x1 - inset, z0 + inset, z1 - inset
    pts = []
    for a, b, fixed, horiz in ((xa, xb, za, True), (xa, xb, zb, True), (za, zb, xa, False), (za, zb, xb, False)):
        n = max(2, int(round((b - a) / 0.032)))
        for k in range(n + 1):
            v = a + (b - a) * k / n
            pts.append((v, fixed) if horiz else (fixed, v))
    for (x, z) in set(pts):
        o = bpy.data.objects.new("nail", NAIL["mesh"]); scene.collection.objects.link(o)
        o.location = (x, -front + 0.001, z)


def slab(name, rect, thick, bevel, segs, mat, gap, off=0.0):
    x0, z0, x1, z1 = rect
    w, h = (x1 - x0) - gap, (z1 - z0) - gap
    bpy.ops.mesh.primitive_cube_add(size=1.0)
    o = bpy.context.active_object
    o.name = name
    o.scale = (w, thick, h)
    o.location = ((x0 + x1) / 2, -(off + thick / 2), (z0 + z1) / 2)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    b = o.modifiers.new("bevel", "BEVEL")
    b.width = min(bevel, w * 0.2, h * 0.2, thick * 0.49); b.segments = segs; b.limit_method = "ANGLE"; b.harden_normals = False
    for p in o.data.polygons:
        p.use_smooth = True
    try:
        o.modifiers.new("wn", "WEIGHTED_NORMAL").keep_sharp = False
    except Exception:
        pass
    o.data.materials.append(mat)
    return o


def build_wall(lib):
    W, H = P["wall_w_m"], P["wall_h_m"]
    rects = []
    split((-W / 2, 0.0, W / 2, H), 0, rects)
    names = list(lib)
    weights = P["mix"]
    fam = lambda n: n.split("_")[0]
    placed = []                                   # (rect, material name): no two touching panels share a family or a colour
    order = sorted(rects, key=lambda r: (round(r[0], 3), round(r[1], 3)))
    for i, r in enumerate(order):
        touching = [n for (q, n) in placed if not (q[2] < r[0] - 1e-6 or q[0] > r[2] + 1e-6 or q[3] < r[1] - 1e-6 or q[1] > r[3] + 1e-6)]
        bad_fam = {fam(n) for n in touching}
        bad_col = {n.split("_", 1)[1] if "_" in n else n for n in touching}
        pool = [n for n in names if fam(n) not in bad_fam and (n.split("_", 1)[1] if "_" in n else n) not in bad_col] or names
        w = [weights.get(fam(n), 1.0) for n in pool]
        area = (r[2] - r[0]) * (r[3] - r[1])
        # the rarest and brightest things stay small: gold and carbon never take a big panel
        w = [x * (0.15 if (fam(n) in ("gold", "carbon") and area > 0.42) else 1.0) for x, n in zip(w, pool)]
        name = rng.choices(pool, weights=w, k=1)[0]
        mat, kind = lib[name]
        off = rng.choice((0.0, 0.0, 0.012, 0.025, 0.04))
        if kind == "soft":
            t = rng.uniform(0.036, 0.05)
            slab(f"p{i:03d}_{name}", r, t, 0.014, 5, mat, P["gap_m"], off)
            if fam(name) == "leather" and area > 0.2 and rng.random() < 0.6:
                nails(r, t + off, P["gap_m"])
        else:
            slab(f"p{i:03d}_{name}", r, rng.uniform(0.02, 0.034), 0.0025, 2, mat, P["gap_m"], off)
        placed.append((r, name))
    # backing wall, floor, ceiling shadow line
    back = mat_plain("backing", lin("#14100D"), 0.9)
    bpy.ops.mesh.primitive_plane_add(size=1.0)
    o = bpy.context.active_object; o.name = "backing"
    o.scale = (W + 1.2, H + 0.6, 1); o.rotation_euler = (math.radians(90), 0, 0); o.location = (0, 0.0, H / 2)
    o.data.materials.append(back)
    floor = mat_wood("floor_walnut", lin("#4A2F1C"), lin("#1E110A"), False, 1.0)
    bpy.ops.mesh.primitive_plane_add(size=1.0)
    o = bpy.context.active_object; o.name = "floor"
    o.scale = (W + 8, 14, 1); o.location = (0, -6.5, 0)
    o.data.materials.append(floor)
    return placed


def area_light(name, loc, target, size, power, kelvin):
    d = bpy.data.lights.new(name, "AREA")
    d.shape = "RECTANGLE"; d.size = size[0]; d.size_y = size[1]; d.energy = power
    try:
        d.use_temperature = True; d.temperature = kelvin
    except Exception:
        t = kelvin / 6500.0
        d.color = (min(1.0, 1.0 / t), 1.0, min(1.0, t))
    o = bpy.data.objects.new(name, d); scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


def build_light():
    L = P["light"]
    for k, v in L.items():
        if k.startswith("_"):
            continue
        area_light(k, v["loc"], v["target"], v["size"], v["watts"], v["kelvin"])
    w = bpy.data.worlds.new("world"); scene.world = w; w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (*lin(P["world"]["colour"]), 1.0); bg.inputs[1].default_value = P["world"]["strength"]


def build_camera(name):
    c = P["cameras"][name]
    cam = bpy.data.cameras.new(name)
    cam.sensor_fit = "HORIZONTAL"; cam.sensor_width = 36.0
    cam.lens = 18.0 / math.tan(math.radians(c["hfov_deg"]) / 2)
    o = bpy.data.objects.new(name, cam); scene.collection.objects.link(o)
    o.location = c["loc"]
    o.rotation_euler = (math.radians(90 + c["tilt_deg"]), 0, math.radians(c.get("pan_deg", 0)))
    if c.get("fstop"):
        cam.dof.use_dof = True; cam.dof.focus_distance = c["focus_m"]; cam.dof.aperture_fstop = c["fstop"]
    scene.camera = o
    scene.render.resolution_x, scene.render.resolution_y = c.get("res", [1920, 1080])
    return o


def setup_render():
    scene.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        scene.cycles.device = "GPU"
    except Exception as e:
        print("GPU not set:", e)
    scene.cycles.samples = int(opt["samples"])
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.render.resolution_percentage = int(opt["pct"])
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_depth = "16"
    vs = scene.view_settings
    for vt in (P["view"].get("transform", "AgX"), "AgX", "Filmic", "Standard"):
        try:
            vs.view_transform = vt; break
        except Exception:
            continue
    for look in (P["view"].get("look", ""), "AgX - " + P["view"].get("look", ""), "None"):
        try:
            vs.look = look; break
        except Exception:
            continue
    vs.exposure = P["view"].get("exposure", 0.0)
    print("view:", vs.view_transform, vs.look, vs.exposure)


lib = build_materials()
placed = build_wall(lib)
build_light()
setup_render()
print(f"panels: {len(placed)}; materials used: {len({n for _, n in placed})} of {len(lib)}")
json.dump([{"rect": [round(v, 4) for v in r], "material": n} for r, n in placed], open(f"{OUT}/wall_panels.json", "w"), indent=0)
if opt["save"] == "1" or opt["only-save"] == "1":
    bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/material_wall.blend")
if opt["only-save"] != "1":
    for cam in opt["cam"].split(","):
        build_camera(cam)
        scene.render.filepath = f"{OUT}/wall_{cam}.png"
        bpy.ops.render.render(write_still=True)
        print("wrote", scene.render.filepath)
