"""$0. Paste-up for the blend pass: Allen's approved photo (his own pixels, cut out with the provider matte as delivered)
laid over the real car plate at scale 1.0 and a whole-pixel shift, so his head in the paste-up IS the photo's pixels.
The plate's dashboard edge stays in front of him. usage: allen_pasteup_in_car.py <photo.png> <photo_alpha.png> <plate.jpg> <dx> <dy> <out.png>"""
import sys, numpy as np, cv2
from PIL import Image
ph_p, al_p, pl_p, dx, dy, out = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]), sys.argv[6]
W, H = 1376, 768
ph = np.asarray(Image.open(ph_p).convert("RGB")).astype(np.float32); a = np.asarray(Image.open(al_p).convert("L")).astype(np.float32) / 255
plate = cv2.resize(np.asarray(Image.open(pl_p).convert("RGB")), (W, H), interpolation=cv2.INTER_AREA).astype(np.float32)
# edges by the composite lane's recipe (scripts/edit/blender/prep_performer.py, src/lib/composite/pixels.ts cleanEdges): matte eroded
# 1 px and feathered sigma 1, zero below 0.08; the feather's colour unmixed from the photo's own background (sigma 8). The solid
# inside of the matte (0.97 and up: an H.264 matte never quite reads 1.0) is taken as 1, so there the paste-up is the photo's pixel.
blur = lambda x, sg: cv2.GaussianBlur(x, (0, 0), sg); raw = a; f = ph / 255
a = blur(cv2.erode(raw, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))), 1.0); a[raw < 0.08] = 0; a[a >= 0.97] = 1.0
ow = (1 - raw)[..., None]; bg = blur(f * ow, 8.0) / np.maximum(blur(ow[..., 0], 8.0)[..., None], 1e-3); feather = (raw > 0.08) & (raw < 0.98)
fc = f.copy(); fc[feather] = np.clip((f[feather] - (1 - raw[feather])[:, None] * bg[feather]) / np.maximum(raw[feather], 0.08)[:, None], 0, 1); ph = fc * 255
canvas = plate.copy(); A = np.zeros((H, W), np.float32); F = np.zeros((H, W, 3), np.float32)
x0, y0 = max(0, dx), max(0, dy); x1, y1 = min(W, dx + ph.shape[1]), min(H, dy + ph.shape[0])
F[y0:y1, x0:x1] = ph[y0 - dy:y1 - dy, x0 - dx:x1 - dx]; A[y0:y1, x0:x1] = a[y0 - dy:y1 - dy, x0 - dx:x1 - dx]
# the pale dashboard edge of the plate (bottom right) stays in front: plate rows below the line from (423,678) to (1376,664), right of x = 423
yy, xx = np.mgrid[0:H, 0:W]; line = 678 + (664 - 678) * (xx - 423) / (W - 423)
front = np.clip((yy - line) / 3.0, 0, 1) * np.clip((xx - 420) / 3.0, 0, 1)
A = A * (1 - front)
outim = canvas * (1 - A[..., None]) + F * A[..., None]
Image.fromarray(outim.clip(0, 255).round().astype(np.uint8)).save(out)
solid = A >= 0.999
print("pasted at", dx, dy, "| pixels that are exactly the photo's:", int(solid.sum()), "| max |paste-up - photo| on them:", int(np.abs(outim.round() - F)[solid].max()) if solid.any() else None)
np.save(out[:-4] + "_solid.npy", solid)
