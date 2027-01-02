"""Check sheet for one cut-out: the photo | the people over grey | the people over black | the matte. usage: cutout_check.py <photo> <people.png> <out.jpg>"""
import sys, numpy as np, cv2
from PIL import Image, ImageOps
ph = np.asarray(ImageOps.exif_transpose(Image.open(sys.argv[1])).convert("RGB")).astype(np.float32)
a = np.asarray(Image.open(sys.argv[2][:-4] + "_alpha.png")).astype(np.float32)[..., None] / 255
tiles = [ph] + [ph * a + bg * (1 - a) for bg in (128.0, 0.0)] + [np.repeat(a * 255, 3, 2)]
H = 900; tiles = [cv2.resize(t, (round(t.shape[1] * H / t.shape[0]), H), interpolation=cv2.INTER_LANCZOS4 if t.shape[0] < H else cv2.INTER_AREA) for t in tiles]
Image.fromarray(np.hstack(tiles).clip(0, 255).astype(np.uint8)).save(sys.argv[3], quality=92)
