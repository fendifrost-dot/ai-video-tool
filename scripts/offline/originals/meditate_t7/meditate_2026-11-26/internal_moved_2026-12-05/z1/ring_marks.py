"""Z1 markers: fight_placeholders.py's bars for the eight men, plus (this file) a cyan box where HE sits (to be bare
stone in the result) and a thin green line for the blade that stops beside his face. usage: ring_marks.py <marked.jpg> <cfg.json> <out.jpg> <small.jpg>"""
import sys, json, cv2, numpy as np
src, cfgp, out, small = sys.argv[1:5]; cfg = json.load(open(cfgp)); im = cv2.imread(src); H, W = im.shape[:2]; k = W / 1080.0; F, CX, CY = 1564.45 * k, 540.0 * k, 926.0 * k; CAM = (-0.056, 2.63, 1.0)
def P(X, Y, Z): d = CAM[1] - Y; return [int(round(CX - F * (X - CAM[0]) / d)), int(round(CY + F * (CAM[2] - Z) / d))]
h = cfg["him"]; hw, f, b, t = h["half_w"], h["front"], h["back"], h["top"]
pts = np.array([P(x, y, z) for x in (-hw, hw) for y in (f, b) for z in (0, t)]); cv2.fillPoly(im, [cv2.convexHull(pts)], (255, 255, 0))
bl = cfg["blade"]; a, c = P(*bl["hilt"]), P(*bl["tip"]); cv2.line(im, tuple(a), tuple(c), (0, 255, 0), max(6, int(0.035 * F / (CAM[1] - bl["tip"][1]))), cv2.LINE_AA)
print("his box px", pts.min(0).tolist(), pts.max(0).tolist(), "blade", a, c, "of", W, H)
cv2.imwrite(out, im, [cv2.IMWRITE_JPEG_QUALITY, 93]); cv2.imwrite(small, cv2.resize(im, None, fx=0.4, fy=0.4, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 85])
