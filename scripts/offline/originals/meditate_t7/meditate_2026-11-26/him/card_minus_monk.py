"""The racks' card, one picture per frame, with the LEFT MONK cut out of it where he is in that frame. $0. 30 Nov 2026.
WHY: he sits in FRONT of the left rack. The card (6.03 m) was cut round him as he sits in the still; when he bows in
the video plate his head moves under a bar of the card and the bar crossed his head (c2-c5, about 1.3-2.3 s).
WHAT: card alpha x (1 - his outline in that frame of the plate, selfie segmenter, grown 8 px, feathered 2 px). Colour
untouched. usage: card_minus_monk.py <reg dir (plate frames in the still's 4K frame)> <racks_rgba.png> <out dir> <N>"""
import cv2, sys, os, numpy as np, mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision
reg, card, out, N = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]); os.makedirs(out, exist_ok=True)
C = cv2.imread(card, cv2.IMREAD_UNCHANGED); PH, PW = C.shape[:2]; k = PW / 2160.0; BX = (0, 1850, 820, 2670)
seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path="/Volumes/T7/Hyenas AVT edit/_avt_work/models/selfie_multiclass_256x256.tflite"), output_category_mask=False, output_confidence_masks=True))
el = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17)); cut = []
for n in range(1, N + 1):
    v = cv2.imread(os.path.join(reg, "f_%04d.png" % n)); c = v[BX[1]:BX[3], BX[0]:BX[2]]
    r = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(cv2.resize(c, (512, 512)), cv2.COLOR_BGR2RGB)))
    m = np.zeros(v.shape[:2], np.uint8); m[BX[1]:BX[3], BX[0]:BX[2]] = (cv2.resize(1 - r.confidence_masks[0].numpy_view().squeeze(), (BX[2] - BX[0], BX[3] - BX[1])) > 0.5)
    m = cv2.GaussianBlur(cv2.dilate(m, el).astype(np.float32), (0, 0), 2.0); mp_ = np.zeros((PH, PW), np.float32); mm = cv2.resize(m, (PW, int(round(m.shape[0] * k))), interpolation=cv2.INTER_AREA); mp_[:min(PH, mm.shape[0])] = mm[:PH]
    o = C.copy(); a0 = C[..., 3].astype(np.float32); a1 = a0 * (1 - mp_); o[..., 3] = a1.round().astype(np.uint8); cut.append(float((a0 - a1).sum() / 255)); cv2.imwrite(os.path.join(out, "c_%04d.png" % n), o, [cv2.IMWRITE_PNG_COMPRESSION, 1])
print("card frames", N, "; card area cut for the monk, px of the still: frame 1 %.0f, most %.0f at frame %d" % (cut[0], max(cut), int(np.argmax(cut)) + 1))
