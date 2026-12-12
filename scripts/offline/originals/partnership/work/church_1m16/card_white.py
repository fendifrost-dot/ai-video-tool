import sys, cv2, numpy as np
e = cv2.imread(sys.argv[1], cv2.IMREAD_UNCHANGED).astype(np.float32); c = cv2.imread(sys.argv[2], cv2.IMREAD_UNCHANGED).astype(np.float32)
k = 255.0 / (65535.0 if e.max() > 255 else 255.0); e, c = e[..., :3] * k, c[..., :3] * k
if e.shape != c.shape: e = cv2.resize(e, (c.shape[1], c.shape[0]))
m = np.abs(c - e).max(-1) > 6; m = cv2.erode(m.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
print("card px", int(m.sum()), "white sRGB (R,G,B): %.0f %.0f %.0f" % tuple(c[m].mean(0)[::-1]))
