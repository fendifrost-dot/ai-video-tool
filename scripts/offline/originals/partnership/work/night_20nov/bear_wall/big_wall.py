"""The bear-head wall at monumental scale (Fendi, 20 Nov 2026: "the scale of the wall proportioned to me has to be
humongous. I should be standing to the right of the wall not the left obstructing the bear and bear head should be
more in view"). Renders the room (env pass) for the verified Blender lane (build_scene.py / comp_scene.py layout).

Scale is set the way build_scene.py sets room_scale: the room and the camera scale together about the camera's foot.
Here the room stays as built and the CAMERA shrinks by 1/K (position and height), which gives the identical picture
of a room K times larger seen from his take's real camera (lens 1.30 m up, tilt up 7 deg, 62 deg across). His card is
placed later at his own distance / K. At K = 2.5 the bear head reads 4.75 m wide (15.6 ft, 2.5 times his 6 ft 3 in)
and the wall 7.5 m (24.6 ft) tall.

usage: Blender -b --factory-startup -P big_wall.py -- <bear_wall dir> --cam "" --save 0 --out <out>
       [--k 2.5] [--dist 8.6] [--camx 1.6] [--samples 96] [--pct 100] [--hair 1]
       (--dist, --camx in true metres: the camera's distance from the wall and its x)
"""
import math
import sys

exec(open(sys.argv[sys.argv.index("--") + 1] + "/bear_wall_build.py").read(), globals())

K = float(opt.get("k", "2.5"))
c = {"loc": (float(opt.get("camx", "1.6")) / K, -float(opt.get("dist", "8.6")) / K, 1.30 / K), "tilt": 7.0, "hfov": 62.0}
CAMS["big"] = c
camera("big")
scene.render.filepath = f"{opt['out']}/bear_wall_big_k{K:g}.png"
bpy.ops.render.render(write_still=True)
json.dump({"k": K, "cam_scaled": c, "cam_true": {"x": float(opt.get("camx", "1.6")), "dist": float(opt.get("dist", "8.6")),
           "height": 1.30, "tilt": 7.0, "hfov": 62.0}}, open(f"{opt['out']}/big_cam.json", "w"), indent=1)
print("wrote big", K, c)
