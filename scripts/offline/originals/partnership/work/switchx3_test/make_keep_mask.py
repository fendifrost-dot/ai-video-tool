#!/usr/bin/env python3
"""Keep-mask for a SwitchX "custom" pass on one take: WHITE = kept from the take, BLACK = generated.

Black is his upper-body garment (the jacket: body, sleeves, collar, cuffs, waistband), grown a little so a garment of
another cut has room. White is everything else: his face, beard, cap, glasses, hands, jeans, the room.

Per frame, no temporal carry: MediaPipe's multiclass segmenter on a square crop round him (classes: 0 background,
1 hair, 2 body skin, 3 face skin, 4 clothes, 5 others), then
  garment = clothes, below the middle of his face, that is not denim-blue
  black   = garment grown (more downward, for a longer hem), minus skin / hair / accessories grown slightly

usage: make_keep_mask.py take.mp4 out_dir [--model selfie_multiclass_256x256.tflite]
writes out_dir/mask_%04d.png, out_dir/overlay_sheet.jpg and prints per-frame black-area share.
"""
import argparse
import os
import sys

import cv2
import numpy as np
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision


def segment(segmenter, bgr):
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    res = segmenter.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb)))
    return [m.numpy_view().astype(np.float32).squeeze() for m in res.confidence_masks]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("take")
    ap.add_argument("out_dir")
    ap.add_argument("--model", default="/Volumes/T7/Hyenas AVT edit/_avt_work/models/selfie_multiclass_256x256.tflite")
    ap.add_argument("--grow", type=int, default=22, help="px the garment region is grown all round")
    ap.add_argument("--grow-down", type=int, default=70, help="extra px grown downward (a longer hem)")
    ap.add_argument("--protect", type=int, default=5, help="px skin/hair/accessories are grown before being cut back out")
    ap.add_argument("--skin-a", type=int, default=139, help="Lab a at or under which a skin-class pixel is his skin")
    ap.add_argument("--skin-b", type=int, default=141, help="Lab b at or under which a skin-class pixel is his skin")
    ap.add_argument("--sheet-every", type=int, default=5)
    ap.add_argument("--feather", type=float, default=2.0, help="gaussian sigma on the final edge, px")
    args = ap.parse_args()
    os.makedirs(args.out_dir, exist_ok=True)

    opts = vision.ImageSegmenterOptions(
        base_options=mp_python.BaseOptions(model_asset_path=args.model),
        output_confidence_masks=True,
        output_category_mask=False,
    )
    segmenter = vision.ImageSegmenter.create_from_options(opts)

    cap = cv2.VideoCapture(args.take)
    n = 0
    shares = []
    sheet = []
    box = None
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        h, w = frame.shape[:2]
        # pass 1 (full frame) finds him; pass 2 on a square crop round him gives the edge more of the model's pixels
        full = segment(segmenter, frame)
        person = 1.0 - cv2.resize(full[0], (w, h), interpolation=cv2.INTER_LINEAR)
        ys, xs = np.where(person > 0.5)
        if len(xs) == 0:
            print(f"frame {n}: nobody found", file=sys.stderr)
            sys.exit(2)
        x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
        side = int(max(x1 - x0, y1 - y0) * 1.12)
        cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
        sx0 = int(np.clip(cx - side // 2, 0, max(0, w - side)))
        sy0 = int(np.clip(cy - side // 2, 0, max(0, h - side)))
        side = min(side, w - sx0, h - sy0)
        crop = frame[sy0 : sy0 + side, sx0 : sx0 + side]
        cm = segment(segmenter, crop)
        probs = np.zeros((6, h, w), np.float32)
        probs[0] = 1.0
        for k in range(6):
            up = cv2.resize(cm[k], (side, side), interpolation=cv2.INTER_CUBIC)
            if k == 0:
                probs[0, sy0 : sy0 + side, sx0 : sx0 + side] = up
            else:
                probs[k, sy0 : sy0 + side, sx0 : sx0 + side] = up
        cls = probs.argmax(0)

        clothes = cls == 4
        face = cls == 3
        skin = (cls == 2) | face
        hair = cls == 1
        other = cls == 5
        if face.sum() < 50:
            print(f"frame {n}: no face", file=sys.stderr)
            sys.exit(2)
        fy = np.where(face)[0]
        mid_face = int(np.median(fy))

        hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
        H, S = hsv[..., 0], hsv[..., 1]
        denim = (H >= 95) & (H <= 130) & (S >= 35)

        # the green quilt behind him is "clothes" to the model on many frames (v1: black share jumped 0.11 -> 0.33)
        quilt = (H >= 35) & (H <= 94) & (S >= 45)
        # The tan leather is "body skin" to the model on gesturing frames (v2: half the jacket left white on frames
        # 80-91). So the garment is NOT taken from the clothes class: it is everything of him below the middle of his
        # face that is not denim, not the quilt and not really skin. Real skin is the model's skin class AND his own
        # skin colour (less orange than the leather: Lab a/b measured face 134/135, leather 142/148).
        lab = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB)
        A, B = lab[..., 1].astype(np.int16), lab[..., 2].astype(np.int16)
        skin_colour = (B <= args.skin_b) & (A <= args.skin_a)
        hands = (cls == 2) & skin_colour
        hands = cv2.morphologyEx(hands.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
        hn, hl, hs, _ = cv2.connectedComponentsWithStats(hands, 8)
        hands = np.isin(hl, [i for i in range(1, hn) if hs[i, cv2.CC_STAT_AREA] >= 400])
        skin = hands | face
        person = cls != 0
        garment = person & ~denim & ~quilt & ~skin
        garment = cv2.morphologyEx(garment.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))) > 0
        garment[:mid_face] = False
        # keep the one big piece (the jacket); specks of "clothes" elsewhere are not it
        num, lab, stats, _ = cv2.connectedComponentsWithStats(garment.astype(np.uint8), 8)
        if num <= 1:
            print(f"frame {n}: no garment", file=sys.stderr)
            sys.exit(2)
        big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        garment = lab == big
        garment = cv2.morphologyEx(garment.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))
        # holes inside the jacket's outline (patches, the zip, a hand in front of it) are part of the generated region:
        # v3 left the patches white on frames 80 and 90
        cnts, _ = cv2.findContours(garment, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        filled = np.zeros_like(garment)
        cv2.drawContours(filled, cnts, -1, 1, thickness=cv2.FILLED)
        garment = filled > 0

        g = garment.astype(np.uint8)
        grown = cv2.dilate(g, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * args.grow + 1, 2 * args.grow + 1)))
        if args.grow_down > 0:
            k = np.zeros((2 * args.grow_down + 1, 1), np.uint8)
            k[: args.grow_down + 1] = 1  # anchor at centre: a pixel turns black if garment lies up to grow_down above it
            grown = cv2.dilate(grown, k)
        # hair and accessories are protected only on his head: below the chin the model calls the furry bear patch
        # and the collar "hair" and the zip "others" (v4 left them white on frames 80 and 90)
        face_bottom = int(np.percentile(fy, 98))
        face_h = max(1, face_bottom - int(np.percentile(fy, 2)))
        head_zone = np.zeros((h, w), bool)
        head_zone[: face_bottom + int(0.10 * face_h)] = True
        protect = (skin | ((hair | other) & head_zone)).astype(np.uint8)
        protect = cv2.dilate(protect, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * args.protect + 1, 2 * args.protect + 1)))
        # everything above the middle of his face is his head and cap: never generated
        head = np.zeros((h, w), np.uint8)
        head[:mid_face] = 1
        black = (grown > 0) & ~(protect > 0) & ~(head > 0)

        mask = np.where(black, 0, 255).astype(np.uint8)
        if args.feather > 0:
            mask = cv2.GaussianBlur(mask, (0, 0), args.feather)
        cv2.imwrite(os.path.join(args.out_dir, f"mask_{n:04d}.png"), mask)
        shares.append(float(black.mean()))
        if n % args.sheet_every == 0:
            ov = frame.copy()
            red = np.zeros_like(ov)
            red[..., 2] = 255
            a = (255 - mask).astype(np.float32)[..., None] / 255.0 * 0.55
            ov = (ov * (1 - a) + red * a).astype(np.uint8)
            cv2.putText(ov, str(n), (40, 90), cv2.FONT_HERSHEY_SIMPLEX, 2.4, (255, 255, 255), 5)
            sheet.append(cv2.resize(ov[60:1080, 500:1500], (400, 408)))
        n += 1
    cap.release()
    while len(sheet) % 6:
        sheet.append(np.zeros_like(sheet[0]))
    rows = [np.hstack(sheet[i : i + 6]) for i in range(0, len(sheet), 6)]
    cv2.imwrite(os.path.join(args.out_dir, "overlay_sheet.jpg"), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 88])
    s = np.array(shares)
    print(f"frames {n}  black share: min {s.min():.4f} median {np.median(s):.4f} max {s.max():.4f}  biggest frame-to-frame change {np.abs(np.diff(s)).max():.4f}")


if __name__ == "__main__":
    main()
