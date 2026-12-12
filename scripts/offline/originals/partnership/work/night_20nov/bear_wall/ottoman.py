# A low leather sofa back (was: ottoman) in the giant room's foreground, in front of his feet (21 Nov 2026): the take's desk and the
# laptop cable cover his front toe from frame 32 on, so his shoes and ankles stand behind a real object of the room.
# Camera-relative, giant metres (MEASURED from feet_from_placed.py: his feet 1.77-2.83 m right of the axis, nearest
# 7.24 m away, toe rows 972-1016): front face 6.6 m, back 7.1 m, x 1.45 .. 3.15 m, 0.32 m high. Same materials as
# the room (bear_wall/matlib.py: leather, walnut plinth). Expects K, co (the camera object), scene.
import bpy as _b
def _block(name, x0, x1, y0, y1, z0, z1, m, bev):
    _b.ops.mesh.primitive_cube_add(size=1); o = _b.context.object; o.name = name
    o.scale = (x1 - x0, y1 - y0, z1 - z0); o.location = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    _b.ops.object.transform_apply(scale=True)
    bv = o.modifiers.new("bevel", "BEVEL"); bv.width = bev; bv.segments = 4
    o.data.materials.append(m); return o
_cx, _cy = co.location.x, co.location.y
_X0, _X1, _D0, _D1, _H = 1.0, 3.8, 5.2, 6.1, 0.62   # 21 Nov v2: a low sofa seen from behind, well in front of him (at his feet it read as him standing ON it)
_leather = mat_leather("ottoman_leather", lin("#1E1712"))
_walnut = mat_wood("ottoman_walnut", lin("#4A2E1C"), lin("#1E1008"), True, 1.0)
OTTOMAN = [_block("ottoman_base", _cx + (_X0 + 0.04) / K, _cx + (_X1 - 0.04) / K, _cy + (_D0 + 0.04) / K, _cy + (_D1 - 0.04) / K, 0.0, 0.07 / K, _walnut, 0.004 / K),
           _block("ottoman_seat", _cx + _X0 / K, _cx + _X1 / K, _cy + _D0 / K, _cy + _D1 / K, 0.07 / K, _H / K, _leather, 0.03 / K)]
