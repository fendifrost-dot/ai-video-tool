"""Register a generated 6550 plate to the set frame on his camera's grid, $0: one affine for the whole clip
(SIFT on the first frame against the still); per-frame drift on the wall and railing is printed.

usage: register_plate.py --shot S  (plate_frames_dir with f_####.png, set_reference, plate_registered,
plate_first, plate_count)
"""
import cv2
import numpy as np

import _common


def gray(x):
    return cv2.cvtColor(x, cv2.COLOR_BGR2GRAY)


def main():
    shot, _ = _common.load(("rap_6550",))
    m = shot.method["register_plate"]
    src, k0, n = shot.path("plate_frames_dir"), int(shot.free["plate_first"]), int(shot.free["plate_count"])
    out = _common.fresh_dir(shot.out("plate_registered"))
    check = _common.fresh(out.parent / "plate_reg_check.jpg")
    R = cv2.imread(str(shot.path("set_reference")))
    F1 = cv2.imread(str(src / ("f_%04d.png" % k0)))
    s = cv2.SIFT_create(m["sift_features"])
    k1, d1 = s.detectAndCompute(gray(F1), None)
    k2, d2 = s.detectAndCompute(gray(R), None)
    good = [a for a, b in cv2.BFMatcher().knnMatch(d1, d2, k=2) if a.distance < m["ratio"] * b.distance]
    p1 = np.float32([k1[x.queryIdx].pt for x in good])
    p2 = np.float32([k2[x.trainIdx].pt for x in good])
    A, inl = cv2.estimateAffine2D(p1, p2, method=cv2.RANSAC, ransacReprojThreshold=m["ransac_px"])
    inl = inl.ravel() > 0
    res = np.linalg.norm(cv2.transform(p1[inl][None], A)[0] - p2[inl], axis=1)
    print("matches %d inliers %d; x scale %.4f y scale %.4f shift %.1f %.1f; residual median %.2f px"
          % (len(good), inl.sum(), A[0, 0], A[1, 1], A[0, 2], A[1, 2], np.median(res)))

    def warp(f):
        return cv2.warpAffine(f, A, (R.shape[1], R.shape[0]), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

    W1 = warp(F1)
    gain = np.median(R.reshape(-1, 3).astype(np.float32), 0) / np.median(W1.reshape(-1, 3).astype(np.float32), 0)
    print("level vs still (B,G,R) %.3f %.3f %.3f (not applied: the grade sets the look)" % tuple(gain))
    wx0, wy0, wx1, wy1 = m["drift_window"]
    f1g = gray(W1).astype(np.float32)
    drift = []
    for j in range(n):
        w = warp(cv2.imread(str(src / ("f_%04d.png" % (k0 + j)))))
        M = np.eye(2, 3, dtype=np.float32)
        try:
            _, M = cv2.findTransformECC(f1g[wy0:wy1, wx0:wx1], gray(w).astype(np.float32)[wy0:wy1, wx0:wx1], M,
                                        cv2.MOTION_TRANSLATION,
                                        (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 50, 1e-5))
        except cv2.error:
            pass
        drift.append((M[0, 2], M[1, 2]))
        cv2.imwrite(str(out / ("p_%04d.png" % (j + 1))), w, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    d = np.array(drift)
    print("drift against frame 1 (wall, railing): x %.2f..%.2f y %.2f..%.2f px"
          % (d[:, 0].min(), d[:, 0].max(), d[:, 1].min(), d[:, 1].max()))
    cv2.imwrite(str(check), cv2.resize(np.hstack([R, W1, cv2.addWeighted(R, 0.5, W1, 0.5, 0)]), None,
                                       fx=0.4, fy=0.4), [1, 85])


if __name__ == "__main__":
    main()
