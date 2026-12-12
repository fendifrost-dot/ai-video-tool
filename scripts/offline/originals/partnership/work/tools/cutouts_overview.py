"""One sheet of every cut-out: the photo on the left, its people over dark grey on the right, numbered. usage: cutouts_overview.py <out.jpg> [ids...]"""
import sys, numpy as np, cv2
from PIL import Image, ImageOps, ImageDraw, ImageFont
B = "/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit"; W = f"{B}/work/allen/people_cutouts"
rows = [l.rstrip("\n").split("\t") for l in open(f"{W}/manifest.tsv")]
want = sys.argv[2:]; rows = [r for r in rows if not want or r[0] in want]
f = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 30)
H = 420; tiles = []
for id, name, *_ in rows:
    ph = np.asarray(ImageOps.exif_transpose(Image.open(f"{B}/storm_scene/allen_photos/img/{name}")).convert("RGB")).astype(np.float32)
    a = np.asarray(Image.open(f"{B}/storm_scene/memory_cutouts/mattes/memory_{id}_people_alpha.png")).astype(np.float32)[..., None] / 255
    pair = np.hstack([ph, ph * a + 40 * (1 - a)])
    pair = cv2.resize(pair, (round(pair.shape[1] * H / pair.shape[0]), H), interpolation=cv2.INTER_AREA)
    t = Image.new("RGB", (pair.shape[1], H + 44), (0, 0, 0)); t.paste(Image.fromarray(pair.clip(0, 255).astype(np.uint8)), (0, 44))
    ImageDraw.Draw(t).text((6, 6), f"{int(id[1:])}", fill=(255, 255, 255), font=f); tiles.append(t)
maxw = 2400; lines = [[]]
for t in tiles:
    if sum(x.width + 10 for x in lines[-1]) + t.width > maxw: lines.append([])
    lines[-1].append(t)
sheet = Image.new("RGB", (maxw, len(lines) * (H + 54) + 10), (0, 0, 0)); y = 10
for ln in lines:
    x = 10
    for t in ln: sheet.paste(t, (x, y)); x += t.width + 10
    y += H + 54
sheet.save(sys.argv[1], quality=90); print(sheet.size)
