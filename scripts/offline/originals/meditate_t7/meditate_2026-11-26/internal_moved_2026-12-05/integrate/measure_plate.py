"""Integration pass (Fendi, 1 Dec 2026, rule change: grade and relight HIM to the plate). $0.
What does the PLATE read, and what does HE read, in the same finished frame? Blacks, contrast, colourfulness.
usage: measure_plate.py <scene frame at his exposure (16-bit png)> <his card-pass frame (rgba 16-bit)>"""
import sys, cv2, numpy as np
sc = cv2.imread(sys.argv[1], -1).astype(np.float32) / 65535; fg = cv2.imread(sys.argv[2], -1).astype(np.float32) / 65535
al = fg[..., 3]; him = cv2.erode((al > 0.98).astype(np.uint8), np.ones((15, 15), np.uint8)) > 0; far = cv2.dilate((al > 0.02).astype(np.uint8), np.ones((61, 61), np.uint8)) == 0
b2 = lambda x: cv2.GaussianBlur(x, (0, 0), 2.0)
S = b2(sc); F = b2(fg[..., :3]); lum = lambda x: x @ np.array([0.0722, 0.7152, 0.2126], np.float32)
def rep(name, px):
    L = lum(px); q = np.percentile(L, [0.5, 1, 5, 25, 50, 75, 95, 99, 99.5]); lo = px[L <= q[1]].mean(0) * 255; hi = px[L >= q[7]].mean(0) * 255
    hsv = cv2.cvtColor(px[None].astype(np.float32), cv2.COLOR_BGR2HSV)[0]; lab = cv2.cvtColor(px[None].astype(np.float32), cv2.COLOR_BGR2Lab)[0]; ch = np.hypot(lab[:, 1], lab[:, 2])
    print("%-34s n %8d | luma levels p0.5 %5.1f p1 %5.1f p5 %5.1f p25 %5.1f p50 %5.1f p75 %5.1f p95 %5.1f p99 %5.1f | darkest 1%% BGR %s brightest 1%% BGR %s | chroma p50 %4.1f p90 %4.1f p99 %4.1f | HSV S p50 %.2f p90 %.2f" % (name, len(px), *(q[:8] * 255), np.round(lo, 1), np.round(hi, 1), *np.percentile(ch, [50, 90, 99]), *np.percentile(hsv[:, 1], [50, 90])))
    return q
H, W = al.shape; yy, xx = np.mgrid[0:H, 0:W]
rep("HIM whole (solid matte)", F[him])
rep("scene, whole frame", S[far])
rep("scene near field rows 2050-3840", S[far & (yy >= 2050)])
rep("scene, his depth band rows 2050-2700", S[far & (yy >= 2050) & (yy < 2700)])
box = lambda x0, y0, x1, y1: (xx >= x0) & (xx < x1) & (yy >= y0) & (yy < y1)
rep("left monk box", S[box(170, 2060, 620, 2620)])
rep("back monks box", S[box(1130, 2010, 1680, 2290)])
rep("right monks box", S[box(1900, 2080, 2160, 2600)])
rep("racks, lower rails", S[box(230, 1750, 800, 2330)])
rep("building right", S[box(1750, 300, 2160, 2000)])
rep("his trousers box", F[him & box(500, 2880, 1460, 3130)])
rep("his robe box", F[him & box(700, 2250, 1350, 2800)])
rep("his head box", F[him & box(900, 1940, 1120, 2260)])
rep("his pillow box", F[him & box(520, 3060, 1440, 3260)])
