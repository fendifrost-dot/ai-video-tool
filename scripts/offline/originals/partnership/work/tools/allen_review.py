#!/usr/bin/env python3
"""Review reel (photo beside its clip, numbered) and a one-frame-per-photo status sheet for the Allen Imagine job."""
import json, os, subprocess, cv2, numpy as np
W = "/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/work/allen_imagine"
PKG = os.path.expanduser("~/Desktop/Grok Ops/AVT/video-directives/partnership/allen_imagine")
m = json.load(open(os.path.join(PKG, "manifest.json")))
S = 720
def txt(img, s, org, scale=0.8, col=(255, 255, 255)):
    cv2.putText(img, s, org, cv2.FONT_HERSHEY_SIMPLEX, scale, (0, 0, 0), 5, cv2.LINE_AA)
    cv2.putText(img, s, org, cv2.FONT_HERSHEY_SIMPLEX, scale, col, 2, cv2.LINE_AA)
def frames(p):
    c = cv2.VideoCapture(p)
    while True:
        ok, f = c.read()
        if not ok: break
        yield f
reel = os.path.join(W, "review", "allen_imagine_review_reel.mp4")
ff = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{2*S}x{S}", "-r", "24", "-i", "-",
                       "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", reel], stdin=subprocess.PIPE)
entries = [(it["name"], os.path.join(PKG, it["output"]), f'{it["name"][:2]}  clip  {it["kept_seconds"]:.1f}s') for it in m["items"] if it["accepted"]]
entries += [(c["name"], os.path.join(PKG, c["output"]), f'{c["name"][:2]}  EXTRA CUT (try {c["source_try"]})  {c["kept_seconds"]:.1f}s') for c in m["extra_cuts"]]
total = 0
for name, clip, lab in entries:
    photo = cv2.resize(cv2.imread(os.path.join(PKG, "src", name + ".png")), (S, S), interpolation=cv2.INTER_AREA)
    txt(photo, "PHOTO", (16, 36))
    for f in frames(clip):
        f = cv2.resize(f, (S, S), interpolation=cv2.INTER_AREA)
        txt(f, lab, (16, 36), col=(120, 255, 120) if "clip" in lab else (120, 220, 255))
        ff.stdin.write(np.hstack([photo, f]).tobytes()); total += 1
ff.stdin.close(); ff.wait()
print("reel:", reel, f"{total/24:.1f}s")

C = 384
cells = []
for it in m["items"]:
    name = it["name"]
    if it["accepted"]:
        fr = list(frames(os.path.join(PKG, it["output"])))
        im = cv2.resize(fr[len(fr) // 2], (C, C), interpolation=cv2.INTER_AREA)
        col = (60, 200, 60); lab = f'{name[:2]}  {it["kept_seconds"]:.1f}s' + ("  (trimmed)" if it["trimmed"] else "")
    else:
        im = cv2.resize(cv2.imread(os.path.join(PKG, "src", name + ".png")), (C, C), interpolation=cv2.INTER_AREA)
        im = (im * 0.45).astype(np.uint8)
        col = (50, 50, 230); lab = f'{name[:2]}  REJECTED (photo shown)'
    cv2.rectangle(im, (0, 0), (C - 1, C - 1), col, 10)
    txt(im, lab, (16, 40), 0.75)
    cells.append(im)
sheet = np.vstack([np.hstack(cells[r * 5:(r + 1) * 5]) for r in range(4)])
out = os.path.join(W, "review", "allen_imagine_status_sheet.jpg")
cv2.imwrite(out, sheet, [cv2.IMWRITE_JPEG_QUALITY, 88])
print("sheet:", out, sheet.shape[1], "x", sheet.shape[0])
