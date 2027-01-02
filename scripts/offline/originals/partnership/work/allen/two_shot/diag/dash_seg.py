import glob
import cv2, numpy as np
takes = sorted(glob.glob("take/t_*.png")); H, W = 720, 1280
def dash_mask(img):
    """The dashboard edge nearest the camera: pale, smooth, joined to the bottom of the frame. Grown from the bottom
    row outward by colour, so a change of light changes the seed with it."""
    lab = cv2.cvtColor(cv2.GaussianBlur(img, (0, 0), 2), cv2.COLOR_BGR2LAB)
    best = None
    for sx in (700, 900, 1100):
        m = np.zeros((H + 2, W + 2), np.uint8)
        cv2.floodFill(lab.copy(), m, (sx, 712), 0, (40, 9, 9), (40, 9, 9), 4 | cv2.FLOODFILL_FIXED_RANGE | cv2.FLOODFILL_MASK_ONLY | (255 << 8))
        m = m[1:-1, 1:-1]
        if best is None or m.sum() > best.sum(): best = m
    m = best.copy(); m[:500] = 0
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    cols = m.any(0); top = np.where(cols, m.argmax(0), H)
    return (np.arange(H)[:, None] >= top[None, :]).astype(np.uint8) * 255, top
if __name__ == "__main__":
    tops = []; tiles = []
    for k, f in enumerate(takes):
        img = cv2.imread(f); m, top = dash_mask(img); tops.append(top)
        if k in (0, 5, 7, 9, 10, 19, 20, 40, 60, 88):
            v = img.copy(); v[m > 0] = (0.5 * v[m > 0] + np.array([0, 127, 0])).astype(np.uint8)
            cv2.putText(v, str(k), (20, 50), 0, 1.5, (255, 255, 255), 3); tiles.append(cv2.resize(v[400:], (640, 160)))
    tops = np.array(tops)
    left = np.array([np.argmax(t < H) if (t < H).any() else W for t in tops])
    print("left end of the dashboard per frame:", left.tolist())
    print("top at x=600,800,1000 per frame (every 4th):", tops[::4][:, [600, 800, 1000]].tolist())
    np.save("diag/dash_tops.npy", tops)
    cv2.imwrite("diag/dash_masks.jpg", np.vstack([np.hstack(tiles[:5]), np.hstack(tiles[5:])]), [cv2.IMWRITE_JPEG_QUALITY, 85])
