# Tiny cloud-render check. One cube, one frame, 64x64. No footage of anyone.
import sys

import bpy

import os

out = "out/cube"
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
if "--out" in argv:
    out = argv[argv.index("--out") + 1]
# A bare "out" would write out.png beside the job folder, which the worker used to zip as empty.
if out.rstrip("/").endswith("out") and not out.rstrip("/").endswith("out/cube"):
    out = os.path.join(out.rstrip("/"), "cube")
parent = os.path.dirname(out)
if parent:
    os.makedirs(parent, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "BLENDER_WORKBENCH"
scene.render.resolution_x = 64
scene.render.resolution_y = 64
scene.render.filepath = out
scene.render.image_settings.file_format = "PNG"
bpy.ops.mesh.primitive_cube_add()
cam = bpy.data.cameras.new("cam")
cam_obj = bpy.data.objects.new("cam", cam)
scene.collection.objects.link(cam_obj)
scene.camera = cam_obj
cam_obj.location = (3.0, -3.0, 2.0)
cam_obj.rotation_euler = (1.1, 0.0, 0.8)
light = bpy.data.lights.new("light", "SUN")
light_obj = bpy.data.objects.new("light", light)
scene.collection.objects.link(light_obj)
bpy.ops.render.render(write_still=True)
print("tiny_cube wrote", out)
