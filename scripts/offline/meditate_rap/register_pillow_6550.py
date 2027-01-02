"""Register the decorated-cushion edit of one 6550 take frame back onto the full frame, $0.

Similarity fit by SIFT. usage: register_pillow_6550.py --shot S  (take_frame, edit_image, pillow_registered,
pillow_check)
"""
import cv2
import numpy as np

import _common


def main():
    shot, _ = _common.load(("rap_6550",))
    m = shot.method["register_pillow"]
    x0, y0, x1, y1 = m["crop"]
    out, check = shot.out("pillow_registered"), shot.out("pillow_check")
    take = cv2.imread(str(shot.path("take_frame")))
    crop = take[y0:y1, x0:x1]
    gs = cv2.resize(cv2.imread(str(shot.path("edit_image"))), (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
    s = cv2.SIFT_create(m["sift_features"])
    k1, d1 = s.detectAndCompute(cv2.cvtColor(gs, cv2.COLOR_BGR2GRAY), None)
    k2, d2 = s.detectAndCompute(cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY), None)
    good = [a for a, b in cv2.BFMatcher().knnMatch(d1, d2, k=2) if a.distance < m["ratio"] * b.distance]
    p1 = np.float32([k1[x.queryIdx].pt for x in good])
    p2 = np.float32([k2[x.trainIdx].pt for x in good])
    A, inl = cv2.estimateAffinePartial2D(p1, p2, method=cv2.RANSAC, ransacReprojThreshold=m["ransac_px"])
    inl = inl.ravel() > 0
    print("matches %d, inliers %d, scale %.5f, rot %.3f deg, shift %.1f, %.1f; residual median %.2f px"
          % (len(good), inl.sum(), np.hypot(A[0, 0], A[1, 0]), np.degrees(np.arctan2(A[1, 0], A[0, 0])), A[0, 2],
             A[1, 2], np.median(np.linalg.norm(cv2.transform(p1[inl][None], A)[0] - p2[inl], axis=1))))
    reg = cv2.warpAffine(gs, A, (x1 - x0, y1 - y0), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    full = take.copy()
    full[y0:y1, x0:x1] = reg
    cv2.imwrite(str(out), full, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    d = np.abs(reg.astype(np.int16) - crop.astype(np.int16)).max(2)
    print("after registration, outside rows 820-1080 of the crop: mean difference %.2f levels"
          % np.r_[d[:820].ravel(), d[1080:].ravel()].mean())
    cv2.imwrite(str(check), cv2.resize(np.hstack([crop, reg, cv2.cvtColor(np.clip(d * 4, 0, 255).astype(np.uint8),
                cv2.COLOR_GRAY2BGR)]), None, fx=0.35, fy=0.35), [1, 85])


if __name__ == "__main__":
    main()
