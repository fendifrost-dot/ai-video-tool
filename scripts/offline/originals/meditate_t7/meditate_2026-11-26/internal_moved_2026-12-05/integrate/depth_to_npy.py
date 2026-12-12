"""Beeble's depth pass (EXR) as numpy, so plain Python can read it. $0. 1 Dec 2026.
usage: blender -b --factory-startup -P depth_to_npy.py -- <passes dir> <out dir> <N>   -> <out>/d_%04d.npy (float16, Beeble's own units)"""
import bpy, sys, os, numpy as np
A = sys.argv[sys.argv.index("--") + 1:]; passes, out, N = A[0], A[1], int(A[2]); os.makedirs(out, exist_ok=True)
for i in range(1, N + 1):
    im = bpy.data.images.load(os.path.join(passes, "Depth", "Depth_%06d.exr" % i)); im.colorspace_settings.name = "Non-Color"; w, h = im.size; px = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im)
    d = px.reshape(h, w, 4)[::-1, :, 0]; np.save(os.path.join(out, "d_%04d.npy" % i), d.astype(np.float16))
    if i in (1, N): print("frame", i, d.shape, float(d.min()), float(d.max()), flush=True)
print("DEPTH NPY DONE")
