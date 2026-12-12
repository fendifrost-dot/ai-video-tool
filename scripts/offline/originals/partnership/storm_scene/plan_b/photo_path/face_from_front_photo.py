"""$0. Bring his FRONT photo's head into figure B's frame (similarity from face landmarks), colour only matched to the
edit's face, so still_face_putback.py can paste his real face. usage: face_from_front_photo.py front.jpg editB.jpg out_orig.png models"""
import sys, os, numpy as np, cv2
from PIL import Image, ImageOps
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
fp, ep, op, models = sys.argv[1:5]
A = np.asarray(ImageOps.exif_transpose(Image.open(fp)).convert("RGB")); B = np.asarray(Image.open(ep).convert("RGB"))
lm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=os.path.join(models, "face_landmarker.task")), running_mode=vision.RunningMode.IMAGE, num_faces=1))
def find(img):
    H, W = img.shape[:2]; x0, x1, y0, y1 = int(W * .25), int(W * .75), 0, int(H * .35)
    c = np.ascontiguousarray(img[y0:y1, x0:x1]); s = 1600 / c.shape[1]; big = cv2.resize(c, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC)
    r = lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(big))); assert r.face_landmarks, "no face"
    return np.array([[x0 + p.x * big.shape[1] / s, y0 + p.y * big.shape[0] / s] for p in r.face_landmarks[0]], np.float32)
pa, pb = find(A), find(B)
M, inl = cv2.estimateAffinePartial2D(pa, pb, method=cv2.RANSAC, ransacReprojThreshold=3)
sc = float(np.hypot(M[0, 0], M[1, 0])); rot = float(np.degrees(np.arctan2(M[1, 0], M[0, 0])))
res = np.linalg.norm((pa @ M[:, :2].T + M[:, 2]) - pb, axis=1)
print("scale", round(sc, 4), "rot deg", round(rot, 2), "inliers", int(inl.sum()), "of", len(pa), "median residual px", round(float(np.median(res)), 2), "face width in B px", round(float(pb[:, 0].max() - pb[:, 0].min()), 1))
Ab = cv2.GaussianBlur(A, (0, 0), 0.5 / sc) if sc < 0.8 else A
W_ = cv2.warpAffine(Ab, M, (B.shape[1], B.shape[0]), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
# colour only: mean and spread per Lab channel over the skin of the face (below the brows, above the beard line: cheeks and nose)
hull = np.zeros(B.shape[:2], np.uint8); idx = [117, 118, 101, 36, 205, 187, 123, 346, 347, 330, 266, 425, 411, 352, 6, 197, 195, 5, 4]
cv2.fillConvexPoly(hull, cv2.convexHull(pb[idx].astype(np.int32)), 255); k = hull > 0
la, lb = cv2.cvtColor(W_, cv2.COLOR_RGB2LAB).astype(np.float32), cv2.cvtColor(B, cv2.COLOR_RGB2LAB).astype(np.float32)
for c in range(3):
    ma, sa, mb, sb = la[..., c][k].mean(), la[..., c][k].std(), lb[..., c][k].mean(), lb[..., c][k].std()
    g = float(np.clip(sb / max(sa, 1e-3), 0.8, 1.25)) if c == 0 else 1.0
    la[..., c] = (la[..., c] - ma) * g + mb; print("Lab", c, "photo", round(float(ma), 1), round(float(sa), 1), "edit", round(float(mb), 1), round(float(sb), 1), "gain", round(g, 3))
pw = pa @ M[:, :2].T + M[:, 2]; fh = float(pw[:, 1].max() - pw[:, 1].min())   # his face mask in B's frame: from the brows down to the chin (as still_face_putback's AVT_STILL_HAT=edit)
mk = np.zeros(B.shape[:2], np.uint8); cv2.fillConvexPoly(mk, cv2.convexHull(pw.astype(np.int32)), 255)
brow = float(min(pw[i][1] for i in (105, 66, 107, 336, 296, 334))); mk[:max(0, int(brow - 0.06 * fh)), :] = 0; mk[int(pw[:, 1].max() + 0.02 * fh):, :] = 0
cv2.imwrite(op.replace(".png", "_facemask.png"), mk)
out = cv2.cvtColor(np.clip(la, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB); Image.fromarray(out).save(op); print("wrote", op)
