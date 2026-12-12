"""Draws the hundred-dollar bill face for money_table.py (Blender has no OpenCV). usage: python bill_face.py <out.png>"""
import sys

import cv2
import numpy as np

# ---------------------------------------------------------------------------------------- the bill face (computed)
def bill_face(w=1024, h=436):
    im = np.full((h, w, 3), (128, 150, 138), np.uint8)  # BGR: grey-green paper in warm room light
    noise = np.random.default_rng(3).normal(0, 6, (h, w, 1)).astype(np.int16)
    im = np.clip(im.astype(np.int16) + noise, 0, 255).astype(np.uint8)
    ink = (40, 58, 44)
    cv2.rectangle(im, (14, 14), (w - 15, h - 15), ink, 3)
    cv2.rectangle(im, (30, 30), (w - 31, h - 31), (120, 140, 120), 1)
    cv2.ellipse(im, (w // 2, h // 2), (120, 150), 0, 0, 360, (105, 122, 108), -1)  # portrait oval
    cv2.ellipse(im, (w // 2, h // 2 + 30), (62, 90), 0, 0, 360, (55, 68, 58), -1)
    cv2.circle(im, (w // 2, h // 2 - 55), 46, (55, 68, 58), -1)
    cv2.ellipse(im, (w // 2, h // 2), (120, 150), 0, 0, 360, ink, 3)
    for (x, y) in [(40, 95), (w - 190, 95), (40, h - 40), (w - 190, h - 40)]:
        cv2.putText(im, "100", (x, y), cv2.FONT_HERSHEY_DUPLEX, 2.0, ink, 4, cv2.LINE_AA)
    cv2.rectangle(im, (w - 330, 150), (w - 250, 300), (60, 140, 170), -1)  # the copper bell / ribbon hint
    cv2.rectangle(im, (250, 140), (262, 300), (150, 120, 110), -1)  # security thread
    for y in range(40, h - 40, 7):
        cv2.line(im, (40, y), (230, y), (100, 120, 104), 1)
        cv2.line(im, (w - 230, y), (w - 40, y), (100, 120, 104), 1)
    return cv2.cvtColor(cv2.GaussianBlur(im, (0, 0), 0.8), cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0



cv2.imwrite(sys.argv[1], cv2.cvtColor(np.uint8(bill_face() * 255), cv2.COLOR_RGB2BGR))
