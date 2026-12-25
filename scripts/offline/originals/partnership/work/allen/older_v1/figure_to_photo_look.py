"""$0. Make the generated FIGURE take the exposure and colour of his real photo, instead of forcing his photo's head to
match the generated picture (which needed a gain of 6 here and wrecked his pixels).

The still's drawn face and the photo's real face (already laid into the frame by still_face_from_photo.py, whose printed
gains are undone here) are compared by percentiles, per colour channel; that one line (gain and lift) is applied to the
person only (MediaPipe multiclass matte, feathered), not to the street behind him. After it, AVT_FACE_EXACT needs gains
near 1, so his head goes on untouched.

usage: figure_to_photo_look.py <still> <photo_in_frame.png> <facemask.png> <gainR,gainG,gainB that the script printed> <out.png> <models_dir>
"""
import sys, os
import numpy as np, cv2
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
still_p, ph_p, m_p, gains, out_p, models = sys.argv[1:7]
still = cv2.imread(still_p).astype(np.float32); ph = cv2.imread(ph_p).astype(np.float32); m = cv2.imread(m_p, 0) > 127
gR, gG, gB = (float(v) for v in gains.split(","))
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.clip(v, 0, None) ** (1 / 2.4) - 0.055)
ph0 = np.clip(srgb(lin(ph / 255.0) / np.array([gB, gG, gR], np.float32)) * 255, 0, 255)      # the photo's own tone
inner = cv2.erode(m.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
q = np.linspace(5, 95, 19); ab = []
for c in range(3):
    a, b = np.polyfit(np.percentile(still[..., c][inner], q), np.percentile(ph0[..., c][inner], q), 1); ab.append((float(a), float(b)))
print("figure -> photo look, B,G,R (gain, lift):", [(round(a, 2), round(b, 1)) for a, b in ab])
seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=os.path.join(models, "selfie_multiclass_256x256.tflite")), output_category_mask=True))
rgb = cv2.cvtColor(still.astype(np.uint8), cv2.COLOR_BGR2RGB)
cat = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))).category_mask.numpy_view()
person = (cat > 0).astype(np.uint8)
n, lab, st, _ = cv2.connectedComponentsWithStats(person)
ys, xs = np.where(m); k = lab[int(ys.mean()), int(xs.mean())]
person = (lab == k).astype(np.float32) if k else person.astype(np.float32)
w = cv2.GaussianBlur(person, (0, 0), 2.5)[..., None]
graded = np.stack([np.clip(still[..., c] * ab[c][0] + ab[c][1], 0, 255) for c in range(3)], 2)
out = still * (1 - w) + graded * w
cv2.imwrite(out_p, out.round().astype(np.uint8)); cv2.imwrite(out_p.replace(".png", "_person.png"), (person * 255).astype(np.uint8))
print("person px", int(person.sum()), "wrote", out_p)
