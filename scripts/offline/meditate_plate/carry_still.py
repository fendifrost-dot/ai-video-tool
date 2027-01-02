"""The monks at the STILL's sharpness, moved by the VIDEO's motion (2 Dec 2026). $0.
WHY: Fendi on a 60 inch screen: the monks "look like animated figures ... a blend of real and water color painted images".
In the plate they are the Seedance 1080p video enlarged 2x (faces without eyes); the approved Gemini still has them sharp
(1536 px wide, enlarged 1.41x) but does not move. The video is the still set in motion, so per frame and per monk box:
  flow  = for every pixel of the plate frame, where that point is in the STILL (DIS optical flow, frame -> still)
  out   = the STILL's pixels fetched through that flow, where the fetch explains the frame (colour agrees at coarse scale
          and the flow is consistent there and back); elsewhere the plate frame's own pixels (the video), cross-faded.
Only inside the monks' outlines (this frame's or the still's, selfie segmenter, grown), so stone, railing, racks' zone and
sky are untouched (byte for byte). Printed per frame: how much of the monks is carried, and the agreement.
usage: carry_still.py <hybrid reg dir> <out reg dir> <first> <last> [--frames a,b,c] [--sheet out.jpg] [--smooth k]"""
# Ported from originals/meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/integrate/carry_still.py
# Usage: python carry_still.py --shot examples/carry_still.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
shot, _args = settings.load("meditate_plate", "carry_still")
MS, S = shot.method, shot.free
import cv2, sys, os, json, shutil, numpy as np, mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision
reg, out, F0, F1 = str(shot.path("reg_dir")), str(shot.out("out_dir")), int(S["first"]), int(S["last"]); os.makedirs(out, exist_ok=True)
only = [int(x) for x in S["only_frames"]] if S.get("only_frames") else list(range(F0, F1 + 1)); sheet = str(shot.out("sheet")) if S.get("sheet") else None; SM = int(MS["smooth"])
W, HV = 2160, 3840
S0 = cv2.imread(str(shot.path("still"))); PH, PW = S0.shape[:2]; H = int(round(PH * W / PW))
S8 = cv2.resize(S0, (W, H), interpolation=cv2.INTER_CUBIC)[:HV]                       # as hybrid_plate.py brings the still to 4K
S8s = cv2.resize(S0, (W, H), interpolation=cv2.INTER_LANCZOS4)[:HV]                   # the pixels that are fetched (a little crisper)
BOX = [tuple(b) for b in S["boxes"]]
el = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=str(shot.path("segmenter_model"))), output_category_mask=False, output_confidence_masks=True))
def person(crop):
    r = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(cv2.resize(crop, (512, 512)), cv2.COLOR_BGR2RGB)))
    return (cv2.resize(1 - r.confidence_masks[0].numpy_view().squeeze(), (crop.shape[1], crop.shape[0])) > 0.5).astype(np.uint8)
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); dis.setFinestScale(1)
gray = lambda im: cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
PAD = MS["pad_px"]
def flow_box(n_img, b):
    """flow frame -> still and its confidence, in the padded box"""
    x0, y0, x1, y1 = b; X0, Y0, X1, Y1 = max(0, x0 - PAD), max(0, y0 - PAD), min(W, x1 + PAD), min(HV, y1 + PAD)
    f = n_img[Y0:Y1, X0:X1]; s = S8[Y0:Y1, X0:X1]
    gf, gs = cv2.GaussianBlur(gray(f), (0, 0), 1.5), cv2.GaussianBlur(gray(s), (0, 0), 1.5)     # the video is soft: match at its own scale
    fw = dis.calc(gf, gs, None); bw = dis.calc(gs, gf, None)
    hh, ww = gf.shape; yy, xx = np.mgrid[0:hh, 0:ww].astype(np.float32)
    bx = cv2.remap(bw, xx + fw[..., 0], yy + fw[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    fb = np.hypot(fw[..., 0] + bx[..., 0], fw[..., 1] + bx[..., 1])
    return (X0, Y0, X1, Y1), fw, fb
def carry(n_img, b, fw):
    X0, Y0, X1, Y1 = b; hh, ww = Y1 - Y0, X1 - X0; yy, xx = np.mgrid[0:hh, 0:ww].astype(np.float32)
    return cv2.remap(S8s[Y0:Y1, X0:X1], xx + fw[..., 0], yy + fw[..., 1], cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
ps = [person(S8[y0:y1, x0:x1]) for (x0, y0, x1, y1) in BOX]
def frame(n): return cv2.imread(os.path.join(reg, "f_%04d.png" % n))
# flows for a window of frames (temporal smoothing of the flow: a per-frame flow alone makes the fetched detail shimmer)
cache = {}
def flows(n):
    if n not in cache:
        im = frame(n); cache[n] = [flow_box(im, b) for b in BOX]
        for k in [k for k in cache if k < n - 2 * SM - 1]: del cache[k]
    return cache[n]
shown = []; stats = []
for n in only:
    im = frame(n); o = im.copy(); car = tot = 0.0; agree = []
    for bi, b in enumerate(BOX):
        x0, y0, x1, y1 = b; (X0, Y0, X1, Y1), fw, fb = flows(n)[bi]
        if SM > 0:
            nb = [m for m in range(n - SM, n + SM + 1) if F0 <= m <= F1]; wts = np.array([np.exp(-0.5 * ((m - n) / max(SM / 1.5, 0.5)) ** 2) for m in nb]); wts /= wts.sum()
            fw = sum(wt * flows(m)[bi][1] for wt, m in zip(wts, nb)).astype(np.float32); fb = np.maximum(fb, sum(wt * flows(m)[bi][2] for wt, m in zip(wts, nb))).astype(np.float32)
        c = carry(im, (X0, Y0, X1, Y1), fw); f = im[Y0:Y1, X0:X1]
        lo = lambda a: cv2.GaussianBlur(a.astype(np.float32), (0, 0), 5.0)
        d = np.abs(lo(c) - lo(f)).max(2)                                                    # coarse colour: does the fetched still explain the frame here
        conf = np.clip((MS["colour_off"] - d) / (MS["colour_off"] - MS["colour_full"]), 0, 1) * np.clip((MS["flow_off_px"] - fb) / (MS["flow_off_px"] - MS["flow_full_px"]), 0, 1)            # 1 below 14 levels and 2 px there-and-back; 0 above 26 levels or 5 px (first test, 14/3: pock-marked inside a monk who sits still)
        conf = cv2.morphologyEx(conf, cv2.MORPH_CLOSE, el(9)); conf = cv2.GaussianBlur(cv2.erode(conf, el(3)), (0, 0), 4.0)   # small holes closed (a patchwork of sharp and soft reads worse than either)
        pm = np.zeros((Y1 - Y0, X1 - X0), np.uint8); pv = person(im[y0:y1, x0:x1]); pm[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0] = np.maximum(pv, ps[bi])
        pmf = cv2.GaussianBlur(cv2.dilate(pm, el(6)).astype(np.float32), (0, 0), 2.0)
        w = (conf * pmf)[..., None]
        # the coarse colour stays the frame's own (the video's light on the monk as he moves); the still gives everything finer than 5 px
        mix = lo(f) + (c.astype(np.float32) - lo(c))
        res = f.astype(np.float32) * (1 - w) + mix * w
        # write back only the box proper (the pad is for the flow)
        o[y0:y1, x0:x1] = np.clip(res, 0, 255).round().astype(np.uint8)[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0]
        tot += float(pmf.sum()); car += float((conf * pmf).sum()); agree.append(float(d[pm > 0].mean()) if pm.any() else 0.0)
        if sheet and bi in (0, 2):
            cm = cv2.cvtColor((np.clip(conf * pmf, 0, 1) * 255).astype(np.uint8), cv2.COLOR_GRAY2BGR)
            row = np.hstack([f, np.clip(res, 0, 255).astype(np.uint8), cm]); cv2.putText(row, "frame %d  box %d: plate now | carried | where the still is used" % (n, bi), (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2, cv2.LINE_AA); shown.append(row)
    cv2.imwrite(os.path.join(out, "f_%04d.png" % n), o, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    stats.append((n, car / max(tot, 1), np.mean(agree)))
    if n in (F0, F1) or n % 24 == 0 or len(only) < 20: print("frame %d: the still carries %.0f %% of the monks' area; coarse colour off by %.1f levels inside them" % (n, 100 * car / max(tot, 1), np.mean(agree)), flush=True)
if not S.get("only_frames"):
    J = json.load(open(os.path.join(reg, "prep_room.json"))); J["note"] = J.get("note", "") + " + carry_still.py: the monks at the still's detail, moved by the video"; json.dump(J, open(os.path.join(out, "prep_room.json"), "w"))
if sheet:
    wmax = max(r.shape[1] for r in shown); shown = [cv2.copyMakeBorder(r, 0, 0, 0, wmax - r.shape[1], cv2.BORDER_CONSTANT) for r in shown]
    cv2.imwrite(sheet, np.vstack(shown), [cv2.IMWRITE_JPEG_QUALITY, 90])
A = np.array(stats); print("frames %d: carried share min %.0f %%, median %.0f %%, max %.0f %%" % (len(A), 100 * A[:, 1].min(), 100 * np.median(A[:, 1]), 100 * A[:, 1].max()))
print("wrote", out)
