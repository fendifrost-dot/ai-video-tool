"""A2 (7 Dec 2026): the 静 title card (cards/title, RGBA 720x1280, built by the Animator's build_cards.py) laid over A2's
graded frames, straight alpha. Writes graded_titled_d1/f_####.png. usage: title_over.py <n>"""
import sys, os, cv2, numpy as np
D = os.path.dirname(os.path.abspath(__file__)); n = int(sys.argv[1]); o = os.path.join(D, "graded_titled_d1"); os.makedirs(o, exist_ok=True)
for j in range(1, n + 1):
    g = cv2.imread(os.path.join(D, "graded_d1/f_%04d.png" % j)).astype(np.float32); c = cv2.imread(os.path.join(D, "cards/title/c_%04d.png" % j), cv2.IMREAD_UNCHANGED).astype(np.float32)
    a = c[..., 3:4] / 255.0; cv2.imwrite(os.path.join(o, "f_%04d.png" % j), np.clip(c[..., :3] * a + g * (1 - a) + 0.5, 0, 255).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 3])
print("title over %d frames" % n)
