"""Letter the people in each memory photo, left to right, for Fendi to point at (who is Allen is his word, never a
face match). Head points were placed by eye, as fractions of the people crop. usage: letter_people.py <out.jpg>
Writes people_cutouts/people_points.json (photo pixels)."""
import json, sys, numpy as np, cv2
from PIL import Image, ImageOps, ImageDraw, ImageFont
B = "/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit"; W = f"{B}/work/allen/people_cutouts"
PTS = {1: [(0.19, 0.17), (0.476, 0.19), (0.605, 0.11), (0.84, 0.10)], 2: [(0.17, 0.07), (0.75, 0.11)], 3: [(0.66, 0.02)],
       4: [(0.27, 0.13), (0.72, 0.15)], 5: [(0.42, 0.02)], 6: [(0.32, 0.13), (0.34, 0.47), (0.51, 0.09), (0.66, 0.22)],
       7: [(0.245, 0.17), (0.495, 0.12), (0.755, 0.12)], 8: [(0.37, 0.12), (0.63, 0.09)], 9: [(0.30, 0.17), (0.74, 0.12)],
       10: [(0.31, 0.16), (0.71, 0.13)], 11: [(0.26, 0.10), (0.54, 0.10)], 12: [(0.24, 0.10), (0.685, 0.09)],
       13: [(0.15, 0.14), (0.557, 0.07), (0.97, 0.12)], 14: [(0.34, 0.33), (0.68, 0.15)], 15: [(0.43, 0.27)],
       16: [(0.43, 0.16)], 17: [(0.52, 0.25)], 18: [(0.34, 0.14)], 19: [(0.52, 0.21)], 20: [(0.29, 0.34), (0.71, 0.14)]}
f = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 34); fb = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 32)
out = {}; tiles = []; H = 560
for l in open(f"{W}/manifest.tsv"):
    id, name = l.split("\t")[:2]; n = int(id[1:])
    im = np.asarray(ImageOps.exif_transpose(Image.open(f"{B}/storm_scene/allen_photos/img/{name}")).convert("RGB"))
    a = np.asarray(Image.open(f"{W}/cutouts/memory_{id}_people_alpha.png"))
    ys, xs = np.where(a > 20); y0, y1, x0, x1 = max(0, ys.min() - 60), min(im.shape[0], ys.max() + 20), max(0, xs.min() - 20), min(im.shape[1], xs.max() + 20)
    crop = im[y0:y1, x0:x1]; h, w = crop.shape[:2]; s = H / h
    t = Image.fromarray(cv2.resize(crop, (round(w * s), H), interpolation=cv2.INTER_LANCZOS4 if s > 1 else cv2.INTER_AREA)); d = ImageDraw.Draw(t)
    out[id] = {"name": name, "people": {chr(65 + i): [round(x0 + fx * w), round(y0 + fy * h)] for i, (fx, fy) in enumerate(PTS[n])}}
    if len(PTS[n]) > 1:
        for i, (fx, fy) in enumerate(PTS[n]):
            lab = f"{n}{chr(65 + i)}"; tw = d.textlength(lab, font=fb) + 14; cx = min(max(fx * t.width, tw / 2), t.width - tw / 2); yb = max(0, fy * H - 44)
            d.rectangle([cx - tw / 2, yb, cx + tw / 2, yb + 40], fill=(255, 220, 0)); d.text((cx - tw / 2 + 7, yb + 3), lab, fill=(0, 0, 0), font=fb)
    p = Image.new("RGB", (max(t.width, 400), H + 44), (0, 0, 0)); p.paste(t, (0, 44))
    ImageDraw.Draw(p).text((6, 4), f"Photo {n}" + ("  (one man)" if len(PTS[n]) == 1 else ""), fill=(255, 255, 255), font=f); tiles.append(p)
json.dump(out, open(f"{W}/people_points.json", "w"), indent=1)
lines = [[]]
for t in tiles:
    if sum(x.width + 12 for x in lines[-1]) + t.width > 2400: lines.append([])
    lines[-1].append(t)
sh = Image.new("RGB", (2400, len(lines) * (H + 56) + 10), (0, 0, 0)); y = 10
for ln in lines:
    x = 10
    for t in ln: sh.paste(t, (x, y)); x += t.width + 12
    y += H + 56
sh.save(sys.argv[1], quality=90); print(sh.size)
