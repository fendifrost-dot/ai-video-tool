"""SIFT features and a sharpness number for every frame of the lighting clip (1080x1920 copies), cached. $0."""
import sys, os, glob, numpy as np, cv2
src, dst = sys.argv[1], sys.argv[2]; sift = cv2.SIFT_create(nfeatures=5000, contrastThreshold=0.02)
rows = []
for p in sorted(glob.glob(os.path.join(src, "f_*.jpg"))):
    g = cv2.imread(p, cv2.IMREAD_GRAYSCALE); i = int(os.path.basename(p)[2:6])
    sharp = float(cv2.Laplacian(g, cv2.CV_32F).var()); kp, de = sift.detectAndCompute(g, None)
    xy = np.array([k.pt for k in kp], np.float32).reshape(-1, 2); de = (de if de is not None else np.zeros((0, 128), np.float32))
    np.savez(os.path.join(dst, f"f_{i:04d}.npz"), xy=xy, de=de.astype(np.uint8), sharp=sharp, mean=float(g.mean()))
    rows.append((i, sharp, len(xy)))
r = np.array(rows); np.save(os.path.join(dst, "_summary.npy"), r)
for a in range(0, len(r), 24): s = r[a:a + 24]; print(f"t {a / 24:5.1f}s  sharp min/med {s[:, 1].min():7.1f} {np.median(s[:, 1]):7.1f}  features min/med {int(s[:, 2].min()):5d} {int(np.median(s[:, 2])):5d}")
