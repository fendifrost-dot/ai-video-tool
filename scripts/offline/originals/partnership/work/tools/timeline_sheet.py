"""A picture of the board for Fendi: one card per shot in song order, with a frame, the song time, what it is and where
it stands (on the board with his okay / on the board waiting for his word / proposed / open). $0.
usage: timeline_sheet.py <spec.json> <out.jpg>
spec: {"title": str, "subtitle": str, "cards": [{"time": "0:34-0:36", "label": str, "status": "ok|waiting|proposed|open|new", "thumb": path or null}]}
"""
import json, sys
from PIL import Image, ImageDraw, ImageFont, ImageOps
spec = json.load(open(sys.argv[1])); out = sys.argv[2]
def font(sz, bold=False):
    for p in ("/System/Library/Fonts/Helvetica.ttc", "/System/Library/Fonts/Supplemental/Arial.ttf"):
        try: return ImageFont.truetype(p, sz, index=1 if bold and p.endswith(".ttc") else 0)
        except Exception: pass
    return ImageFont.load_default()
COLS = 4; CW, TH = 560, 315; PAD = 20; TXT = 150; TOP = 190
COL = {"ok": (46, 160, 90), "new": (46, 160, 90), "waiting": (214, 150, 30), "proposed": (52, 120, 220), "open": (110, 110, 118)}
TAG = {"ok": "ON THE BOARD", "new": "ON THE BOARD  (NEW)", "waiting": "ON THE BOARD, WAITING FOR YOUR WORD", "proposed": "PROPOSED", "open": "OPEN"}
cards = spec["cards"]; rows = (len(cards) + COLS - 1) // COLS
W = PAD + COLS * (CW + PAD); H = TOP + rows * (TH + TXT + PAD) + PAD
im = Image.new("RGB", (W, H), (18, 18, 22)); d = ImageDraw.Draw(im)
d.text((PAD, 24), spec["title"], font=font(54, True), fill=(245, 245, 245))
d.text((PAD, 92), spec.get("subtitle", ""), font=font(30), fill=(190, 190, 195))
x = PAD
for k in ("ok", "waiting", "proposed", "open"):
    d.rectangle([x, 144, x + 30, 174], fill=COL[k]); lab = {"ok": "on the board", "waiting": "on the board, waiting for your word", "proposed": "my proposal", "open": "open: needs a shot"}[k]
    d.text((x + 40, 142), lab, font=font(28), fill=(225, 225, 228)); x += 60 + int(d.textlength(lab, font=font(28))) + 40
def wrap(t, f, w):
    lines, cur = [], ""
    for word in t.split():
        if d.textlength((cur + " " + word).strip(), font=f) <= w: cur = (cur + " " + word).strip()
        else: lines.append(cur); cur = word
    return lines + ([cur] if cur else [])
for i, c in enumerate(cards):
    cx = PAD + (i % COLS) * (CW + PAD); cy = TOP + (i // COLS) * (TH + TXT + PAD); col = COL[c["status"]]
    d.rectangle([cx - 4, cy - 4, cx + CW + 3, cy + TH + TXT + 3], fill=col)
    d.rectangle([cx, cy, cx + CW - 1, cy + TH + TXT - 1], fill=(30, 30, 36))
    if c.get("thumb"):
        t = ImageOps.contain(Image.open(c["thumb"]).convert("RGB"), (CW, TH)); im.paste(t, (cx + (CW - t.width) // 2, cy + (TH - t.height) // 2))
    else:
        d.rectangle([cx, cy, cx + CW - 1, cy + TH - 1], fill=(44, 44, 52)); m = c.get("empty_text", "no shot yet"); f = font(40, True)
        d.text((cx + (CW - d.textlength(m, font=f)) // 2, cy + TH // 2 - 24), m, font=f, fill=(150, 150, 160))
    d.rectangle([cx, cy + TH, cx + CW - 1, cy + TH + 40], fill=col)
    d.text((cx + 10, cy + TH + 5), TAG[c["status"]], font=font(24, True), fill=(255, 255, 255))
    d.text((cx + 10, cy + TH + 48), c["time"], font=font(34, True), fill=(245, 245, 245))
    for j, line in enumerate(wrap(c["label"], font(26), CW - 20)[:2]):
        d.text((cx + 10, cy + TH + 90 + j * 30), line, font=font(26), fill=(205, 205, 210))
im.save(out, quality=90); print("wrote", out, im.size)
