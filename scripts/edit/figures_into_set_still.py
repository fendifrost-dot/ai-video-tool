"""$0. Photoreal people generated on a flat mid-grey backdrop, cut out and laid into a still rendered from a built set
(set_plan_save + queue_set_build), so a deliberately unreal set (CMEW Hook 2: the SICKO-MODE hill, sky and sun) and
photoreal people are made apart and joined here. A review still only: no motion, nothing of Fendi in it.

usage: figures_into_set_still.py <layout.json> <out.png>

layout.json:
  plate        the set's rendered view (PNG/JPG)
  camera       {at, look_at, focal (px of frame width), frame [w, h]}: the view's own numbers from the set plan
  sun_side     "behind" (the sun is behind the people: silhouettes with a warm rim) or "left" / "right"
  sun_disc     optional {centre [x, y] px, radius px}: the sun in the plate gets a granulated surface and limb dark
  haze_colour  [r, g, b] 0..255, the plate's haze, for depth layers
  figures      list of {image, feet [x, y, z] metres (the middle of the feet), height_m (the tallest person's
               height in the picture), flip (bool), slope [dz per metre along x] (feet follow the hill), depth_haze 0..1}
  grain_std    grain-only standard deviation in 8-bit levels at 1080 lines (CMEW: 1.05-1.20)

Steps per figure (Claudia's composite notes, 23 Dec 2026, via the AVT Execution Manager):
  matte: MediaPipe person segmentation UNION a key against the grey backdrop fitted as a smooth surface (props such as
  a rifle are not "person"); pulled in about 1 px; edge pixels un-mixed from the grey (decontamination); soft edge kept.
  grade: blacks and highlights matched to the plate; highlights and mids warmed toward the plate's gold, shadows kept
  neutral-dark (skin must not go orange); a warm, broken (noise-modulated) rim on the sun side; 1-2 px inward feather;
  an uneven warm light wrap, never a continuous glow; a soft contact shadow stretched away from the sun plus a tight
  dark patch at the shoes.
Whole frame: haze by depth layer, dust at the feet, slight lens softness, warm halation, then one grain pass last.
Prints the measured grain-only std. Runs with ~/.avt-venv (cv2, numpy, mediapipe); AVT_MODELS names the model folder.
"""
import json
import os
import sys

import cv2
import numpy as np

RNG = np.random.default_rng(23122026)


def project(cam, p):
    c, l = np.array(cam["at"], float), np.array(cam["look_at"], float)
    f = cam["focal"]
    W, H = cam["frame"]
    fwd = (l - c) / np.linalg.norm(l - c)
    right = np.cross(fwd, [0, 0, 1.0]); right /= np.linalg.norm(right)
    up = np.cross(right, fwd)
    d = np.array(p, float) - c
    z = d @ fwd
    return W / 2 + f * (d @ right) / z, H / 2 - f * (d @ up) / z, z


def segment(img_bgr):
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    model = os.path.join(os.environ["AVT_MODELS"], "selfie_multiclass_256x256.tflite")
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
        base_options=BaseOptions(model_asset_path=model), running_mode=vision.RunningMode.IMAGE,
        output_confidence_masks=True))
    h, w = img_bgr.shape[:2]
    out = np.zeros((h, w), np.float32)
    t = min(h, w)
    ys = sorted(set(list(range(0, max(1, h - t + 1), max(1, t // 3))) + [h - t]))
    xs = sorted(set(list(range(0, max(1, w - t + 1), max(1, t // 3))) + [w - t]))
    for y in ys:
        for x in xs:
            tile = np.ascontiguousarray(cv2.cvtColor(img_bgr[y:y + t, x:x + t], cv2.COLOR_BGR2RGB))
            bg = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=tile)).confidence_masks[0].numpy_view()
            out[y:y + t, x:x + t] = np.maximum(out[y:y + t, x:x + t],
                                               cv2.resize(1 - np.squeeze(bg), (t, t), interpolation=cv2.INTER_CUBIC))
    return np.clip(out, 0, 1)


def fit_backdrop(img, person):
    """The grey backdrop as a smooth surface: a 2-D quadratic per channel fitted on pixels that are far from the
    person and low in saturation."""
    h, w = img.shape[:2]
    far = cv2.dilate((person > 0.2).astype(np.uint8), np.ones((41, 41), np.uint8)) == 0
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    ok = far & (hsv[..., 1] < 60)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xn, yn = xx / w, yy / h
    A = np.stack([np.ones_like(xn), xn, yn, xn * xn, yn * yn, xn * yn], -1)
    sel = np.flatnonzero(ok.ravel())
    if sel.size > 200000:
        sel = RNG.choice(sel, 200000, replace=False)
    Af = A.reshape(-1, 6)[sel]
    bg = np.zeros_like(img, np.float32)
    for ch in range(3):
        coef, *_ = np.linalg.lstsq(Af, img.reshape(-1, 3)[sel, ch].astype(np.float32), rcond=None)
        bg[..., ch] = A @ coef
    return bg


def cut_figure(img, props):
    """props: the picture holds something the person segmenter does not count as a person (a rifle): the grey key
    is added, but only where it touches the person. Without props the segmenter's matte is used alone."""
    person = segment(img)
    bg = fit_backdrop(img, person)
    ys = np.where((person > 0.5).any(1))[0]
    feet_row = ys.max()
    a = person.copy()
    if props:
        diff = np.linalg.norm(img.astype(np.float32) - bg, axis=2)
        diff = cv2.GaussianBlur(diff, (0, 0), 1.5)
        key = np.clip((diff - 28) / 14, 0, 1)
        key = cv2.morphologyEx(key, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        top_row = ys.min()
        key[feet_row - int(0.22 * (feet_row - top_row)):] = 0     # props are held; the lower legs and floor stay out
        near = cv2.dilate((person > 0.5).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41)))
        key *= near
        a = np.maximum(a, key)
    # keep only what is joined to a person (no stray backdrop pieces)
    n, lab, st, _ = cv2.connectedComponentsWithStats((a > 0.5).astype(np.uint8))
    core = (person > 0.8)
    keep = np.zeros(n, bool)
    tallest = st[1:, cv2.CC_STAT_HEIGHT].max() if n > 1 else 0
    for i in range(1, n):
        keep[i] = (core[lab == i].mean() > 0.2 and st[i, cv2.CC_STAT_AREA] > 500
                   and st[i, cv2.CC_STAT_HEIGHT] > 0.6 * tallest)
    a *= cv2.dilate(keep[lab].astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32)
    # pull in about 1 px, keep the soft edge
    a = np.minimum(a, cv2.erode(a, np.ones((3, 3), np.uint8)) * 0.5 + a * 0.5)
    a = cv2.GaussianBlur(a, (0, 0), 0.6)
    # un-mix the grey from the edge pixels
    f = img.astype(np.float32)
    ae = np.clip(a, 0.05, 1)[..., None]
    fg = np.clip((f - (1 - ae) * bg) / ae, 0, 255)
    inner = cv2.erode((a > 0.98).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    fg[inner] = f[inner]
    return fg, a, feet_row


def noise(h, w, scale, octaves=3):
    out = np.zeros((h, w), np.float32)
    amp = 1.0
    for o in range(octaves):
        s = max(2, int(scale / (2 ** o)))
        small = RNG.random((h // s + 2, w // s + 2)).astype(np.float32)
        out += amp * cv2.resize(small, (w + 2 * s, h + 2 * s), interpolation=cv2.INTER_CUBIC)[s:s + h, s:s + w]
        amp *= 0.5
    out -= out.min(); out /= max(1e-6, out.max())
    return out


def grade(fg, a, plate_stats):
    """Blacks and highlights to the plate; warm the highlights and mids toward its gold, shadows neutral-dark."""
    lum = cv2.cvtColor(fg.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
    m = a > 0.5
    lo, hi = np.percentile(lum[m], 2), np.percentile(lum[m], 98)
    t_lo, t_hi = plate_stats.get("fig_black", plate_stats["black"]), plate_stats["fig_high"]
    gam = float(plate_stats.get("gamma", 1.0))      # below 1 opens the mids (faces, cloth) without lifting the blacks
    g = np.clip((fg - lo) / max(1, hi - lo), 0, 1) ** gam * (t_hi - t_lo) + t_lo
    l2 = (lum - lo) / max(1, hi - lo)
    w = np.clip((l2 - 0.25) / 0.6, 0, 1)[..., None]              # 0 in the shadows, 1 in the highlights
    gold = np.array(plate_stats["gold_bgr"], np.float32)
    warm = g * (1 - 0.35 * w) + (g * gold / 255.0 * 1.6) * (0.35 * w)
    neutral = g.mean(2, keepdims=True)
    shadows = 1 - np.clip(l2 / 0.25, 0, 1)[..., None]
    warm = warm * (1 - 0.4 * shadows) + neutral * 0.4 * shadows
    return np.clip(warm, 0, 255)


def rim_light(a, colour_bgr, side, width):
    a = a.astype(np.float32)
    h, w = a.shape
    inner = cv2.erode(cv2.erode(a, np.ones((3, 3), np.uint8)), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * width + 1, 2 * width + 1)))
    a = cv2.erode(a, np.ones((3, 3), np.uint8))   # the rim sits inside the outline, never outside it
    band = np.clip(a - inner, 0, 1)
    gy = cv2.Sobel(cv2.GaussianBlur(a, (0, 0), 2), cv2.CV_32F, 0, 1)
    gx = cv2.Sobel(cv2.GaussianBlur(a, (0, 0), 2), cv2.CV_32F, 1, 0)
    if side == "behind":
        dirw = np.clip(0.55 + 0.45 * (gy > 0), 0, 1) * 1.0     # every edge, stronger on the top-facing ones
    elif side == "left":
        dirw = np.clip(gx / (np.abs(gx).max() + 1e-6) * 3, 0, 1)
    else:
        dirw = np.clip(-gx / (np.abs(gx).max() + 1e-6) * 3, 0, 1)
    broken = np.clip(noise(h, w, 9) * 1.5 - 0.2, 0, 1)        # uneven, never a continuous line
    r = band * dirw * broken
    return r[..., None] * np.array(colour_bgr, np.float32)[None, None]


def draw_string(comp, st, placed, haze, rim_bgr, t0=0.0):
    """A thin, sagging string from one placed figure's point to another's: backlit dark, the far end in the haze, a
    broken warm glint. t0 > 0 draws only the stretch from t0 to the near end."""
    H, W = comp.shape[:2]
    (ia, xa, ya), (ib, xb, yb) = st["from"], st["to"]
    ax0, ay0, sa = placed[ia]; bx0, by0, sb = placed[ib]
    P0 = np.array([ax0 + xa * sa, ay0 + ya * sa]); P1 = np.array([bx0 + xb * sb, by0 + yb * sb])
    t = np.linspace(t0, 1, 200)[:, None]
    sag = float(st.get("sag", 0.01)) * np.linalg.norm(P1 - P0)
    pts = P0 * (1 - t) + P1 * t + np.array([0.0, 1.0]) * (4 * t * (1 - t)) * sag
    m = np.zeros((H * 4, W * 4), np.uint8)
    cv2.polylines(m, [np.round(pts * 4).astype(np.int32)], False, 255, int(round(4 * float(st.get("width", 1.1)))), cv2.LINE_AA)
    m = cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    fade = float(st.get("haze_far", 0.35))
    lo, hi = min(P0[1], P1[1]), max(P0[1], P1[1])
    yy = np.clip((np.arange(H)[:, None] - lo) / max(1.0, hi - lo), 0, 1) * np.ones((1, W), np.float32)
    tt = yy if P0[1] < P1[1] else 1 - yy
    far = fade * (1 - tt[..., None])
    col = np.array(st.get("bgr", [22, 24, 30]), np.float32)[None, None] * (1 - far) + haze[None, None] * far
    comp = comp * (1 - 0.9 * m[..., None]) + col * 0.9 * m[..., None]
    glint = m * np.clip(noise(H, W, 6) * 1.8 - 0.9, 0, 1)
    return comp + glint[..., None] * np.array(rim_bgr, np.float32) * 0.35


def main(layout_p, out_p):
    L = json.load(open(layout_p))
    base = os.path.dirname(os.path.abspath(layout_p))
    plate = cv2.imread(os.path.join(base, L["plate"])).astype(np.float32)
    H, W = plate.shape[:2]
    cam = L["camera"]
    gold_bgr = L.get("gold_bgr", [70, 150, 235])
    rim_bgr = L.get("rim_bgr", [60, 140, 255])
    haze = np.array(L.get("haze_bgr", [60, 130, 230]), np.float32)
    comp = plate.copy()

    sd = L.get("sun_disc")
    if sd:
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        r = np.hypot(xx - sd["centre"][0], yy - sd["centre"][1]) / sd["radius"]
        disc = np.clip((1.0 - r) * sd["radius"] / 1.5, 0, 1)
        sky_l = cv2.cvtColor(plate.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
        is_sun = disc * (sky_l > np.percentile(sky_l[r < 0.5], 10) - 25)
        gran = noise(H, W, 7, 4) * 0.6 + noise(H, W, 40, 2) * 0.4
        limb = np.clip(1 - 0.45 * np.clip(r, 0, 1) ** 2.2, 0, 1)
        surf = np.array(L.get("sun_bgr", [25, 75, 245]), np.float32) * (0.78 + 0.32 * gran)[..., None] * limb[..., None]
        surf += np.array([20, 60, 40], np.float32) * np.clip(1 - r * 1.6, 0, 1)[..., None]   # hotter, yellower core
        comp = comp * (1 - is_sun[..., None]) + np.clip(surf, 0, 255) * is_sun[..., None]
        glow = cv2.GaussianBlur(is_sun, (0, 0), sd["radius"] * 0.35)
        comp += glow[..., None] * np.array([10, 45, 120], np.float32) * 0.6

    lum_p = cv2.cvtColor(np.clip(comp, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY)
    stats = {"black": float(np.percentile(lum_p, 1)) + 2, "fig_high": float(L.get("fig_high", 120)),
             "gold_bgr": gold_bgr}

    def depth_of(f):
        return f["screen"].get("depth", 1e6) if "screen" in f else project(cam, f["feet"])[2]
    figs = sorted(L["figures"], key=lambda f: -depth_of(f))   # far to near
    report = []
    placed = {"screen": (0.0, 0.0, 1.0)}   # "screen" names a point in frame pixels
    lum0 = cv2.cvtColor(np.clip(comp, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
    for fdef in figs:
        img = cv2.imread(os.path.join(base, fdef["image"]))
        if fdef.get("flip"):
            img = img[:, ::-1].copy()
        fg, a, feet_row = cut_figure(img, fdef.get("props", False))
        ys, xs = np.where(a > 0.5)
        top = ys.min()
        tall_px_src = feet_row - top
        if "screen" in fdef:     # placed in the frame directly (a figure scaled in the comp, e.g. a giant)
            u, v = fdef["screen"]["at"]; v2 = v - fdef["screen"]["height_px"]; depth = depth_of(fdef)
            fdef = dict(fdef, height_m=fdef.get("height_m", 1.8))
        else:
            u, v, depth = project(cam, fdef["feet"])
            u2, v2, _ = project(cam, [fdef["feet"][0], fdef["feet"][1], fdef["feet"][2] + fdef["height_m"]])
        s = (v - v2) / tall_px_src
        gs = dict(stats, fig_high=float(fdef.get("fig_high", stats["fig_high"])), gamma=float(fdef.get("gamma", L.get("gamma", 1.0))))
        if "fig_black" in fdef or "fig_black" in L:
            gs["fig_black"] = float(fdef.get("fig_black", L.get("fig_black")))
        fg = grade(fg, a, gs)
        tint = fdef.get("tint")      # {"bgr": [b,g,r], "amount": 0..1}: pull the whole figure toward the air's colour
        if tint:
            tb = np.array(tint["bgr"], np.float32); k = float(tint.get("amount", 0.3))
            lum_f = fg.mean(2, keepdims=True)
            fg = np.clip(fg * (1 - k) + (lum_f / 128.0) * tb * k, 0, 255)
        fw, fh = int(round(img.shape[1] * s)), int(round(img.shape[0] * s))
        fgs = cv2.resize(fg, (fw, fh), interpolation=cv2.INTER_AREA)
        als = cv2.resize(a, (fw, fh), interpolation=cv2.INTER_AREA)
        # 1-2 px inward feather
        als = cv2.GaussianBlur(cv2.erode(als, np.ones((3, 3), np.uint8)), (0, 0), 0.7)   # 1 px pull-in at output size
        cx_src = float(np.median(xs[ys > feet_row - 0.05 * tall_px_src]))
        x0 = int(round(u - cx_src * s)); y0 = int(round(v - feet_row * s))
        slope_px = fdef.get("slope_px", 0.0)                  # feet follow the hill: column shift in px per px
        if slope_px:
            shift = ((np.arange(fw) + x0 - u) * slope_px).astype(np.float32)
            mapx = np.tile(np.arange(fw, dtype=np.float32), (fh, 1))
            mapy = np.arange(fh, dtype=np.float32)[:, None] - shift[None, :]
            fgs = cv2.remap(fgs, mapx, mapy, cv2.INTER_LINEAR, borderValue=0)
            als = cv2.remap(als, mapx, mapy, cv2.INTER_LINEAR, borderValue=0)
        fid = fdef.get("id", fdef["image"])
        placed[fid] = (x0, y0, s)
        for st in L.get("strings", []):     # a string runs behind the figure it ends on and everything nearer
            if st.get("behind", st["to"][0]) == fid and st["from"][0] in placed:
                comp = draw_string(comp, st, placed, haze, rim_bgr)
        F = np.zeros((H, W, 3), np.float32); A = np.zeros((H, W), np.float32)
        ys0, ye0 = max(0, y0), min(H, y0 + fh); xs0, xe0 = max(0, x0), min(W, x0 + fw)
        F[ys0:ye0, xs0:xe0] = fgs[ys0 - y0:ye0 - y0, xs0 - x0:xe0 - x0]
        A[ys0:ye0, xs0:xe0] = als[ys0 - y0:ye0 - y0, xs0 - x0:xe0 - x0]
        band = float(fdef.get("grass_m", 0.0)) / fdef["height_m"] * (v - v2)
        if band > 0:
            pl = cv2.cvtColor(np.clip(plate, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
            sky = np.clip((pl - 70) / 40, 0, 1)
            rows = np.arange(H)[:, None].astype(np.float32)
            inband = np.clip((rows - (v - band)) / max(2.0, band * 0.25), 0, 1)
            occ = inband * (1 - sky)
            occ = cv2.GaussianBlur(occ, (0, 0), 0.7)
            A = A * (1 - occ)
        # rim at frame scale, as bright as the plate just behind the edge (a backlight rim does not glow over dark ground)
        behind_lum = cv2.GaussianBlur(lum0, (0, 0), 12)
        rim_gain = np.clip(behind_lum / float(L.get("rim_ref_lum", 90)), 0, 1.2)
        rs = float(fdef.get("rim_strength", L.get("rim_strength", 0.6)))
        F = F + rs * rim_light(A, rim_bgr, L.get("sun_side", "behind"), int(L.get("rim_px", 2))) * rim_gain[..., None]
        hthr = fdef.get("behind_horizon")
        if hthr is not None:     # the figure stands behind the dark ground line of the plate (a hill)
            if isinstance(hthr, dict):     # a photographed plate: the first dark row below a given row, column by column
                lb = cv2.blur(lum0, (5, 15))
                r0 = int(hthr.get("from", 0))
                below = lb[r0:] < float(hthr["thr"])
                hz_row = np.where(below.any(0), r0 + below.argmax(0), H).astype(np.float32)
                hz_row = cv2.medianBlur(hz_row.astype(np.uint16)[None, :], 5)[0].astype(np.float32)
            else:                           # a rendered plate: the dark run from the bottom up
                ground = lum0 < float(hthr)
                run = np.flipud(np.cumprod(np.flipud(ground).astype(np.uint8), axis=0)).astype(bool)
                hz_row = np.where(run.any(0), H - run.sum(0), H).astype(np.float32)
            hz_row = cv2.GaussianBlur(hz_row[None, :], (0, 0), 2)[0]
            behind = np.clip((np.arange(H)[:, None] - hz_row[None, :]) / 1.5 + 0.5, 0, 1)
            A = A * (1 - behind)
        gp = fdef.get("grass_from_plate")
        if gp is not None:       # a photographed field: the feet stand in the plate's own grass, its blades cross the shins
            row, band = float(gp["row"]), float(gp.get("band", 30))
            local = cv2.blur(lum0, (21, 21))
            blade = np.clip((local - lum0 - float(gp.get("dark", 6))) / 10.0, 0, 1)      # strands darker than round them
            yy = np.arange(H, dtype=np.float32)[:, None]
            in_band = np.clip((yy - (row - band)) / max(1.0, band), 0, 1)
            under = np.clip((yy - row) / 3.0 + 0.5, 0, 1)
            occ = np.maximum(under, cv2.GaussianBlur(blade, (0, 0), 0.7) * in_band)
            A = A * (1 - np.clip(occ, 0, 1))
        if fdef.get("no_contact", False):
            comp = comp * (1 - A[..., None]) + (F * (1 - float(fdef.get("depth_haze", 0))) + haze * float(fdef.get("depth_haze", 0))) * A[..., None]
            report.append({"image": fdef["image"], "top_px": round(v2), "bottom_px": round(v), "scale": round(s, 4)})
            continue
        # contact shadow, away from the sun (sun behind: toward the camera, so down the frame), and a tight patch
        foot = (A > 0.5) & (np.arange(H)[:, None] > v - 0.06 * (v - v2))
        fp = cv2.dilate(foot.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(np.float32)
        soft = cv2.GaussianBlur(cv2.resize(fp, (W, H)), (0, 0), max(2, 0.04 * (v - v2)))
        soft = np.roll(soft, int(0.012 * (v - v2)), 0)
        k = int(max(3, 0.05 * (v - v2))) | 1
        stretch = cv2.GaussianBlur(cv2.dilate(fp, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k * 3, k))), (0, 0), k)
        shadow = np.clip(0.55 * stretch + 0.6 * soft, 0, 0.75) * (1 - A)
        comp *= (1 - shadow[..., None] * np.array([0.85, 0.8, 0.7]))
        # broken warm light wrap from the plate onto the edge
        blur_plate = cv2.GaussianBlur(comp, (0, 0), 6)
        edge = np.clip(A - cv2.erode(A, np.ones((3, 3), np.uint8)), 0, 1) * np.clip(noise(H, W, 12) * 1.5 - 0.35, 0, 1)
        F = F * (1 - 0.22 * edge[..., None]) + blur_plate * 0.22 * edge[..., None]
        # haze between depth layers
        hz = float(fdef.get("depth_haze", 0))
        F = F * (1 - hz) + haze * hz
        comp = comp * (1 - A[..., None]) + F * A[..., None]
        # dust at the feet
        dust = noise(H, W, 5, 2) * np.clip(1 - np.abs(np.arange(H)[:, None] - v) / (0.08 * (v - v2) + 2), 0, 1)
        dust *= np.clip(1 - np.abs(np.arange(W)[None, :] - u) / (0.5 * (v - v2) + 4), 0, 1)
        comp += (np.clip(dust - 0.7, 0, 1) * 45 * (1 - A))[..., None] * np.array([0.35, 0.6, 0.95], np.float32)
        report.append({"image": fdef["image"], "feet_px": [round(u), round(v)], "height_px": round(v - v2),
                       "scale": round(s, 4), "depth_m": round(depth, 2)})

    for st in L.get("strings", []):     # the stretch at the hand goes over everything
        comp = draw_string(comp, st, placed, haze, rim_bgr, t0=0.93)
    comp = np.clip(comp, 0, 255)
    # slight lens softness and warm halation
    comp = cv2.GaussianBlur(comp, (0, 0), 0.6)
    bright = np.clip(cv2.cvtColor(comp.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32) - 180, 0, 75) / 75
    hal = cv2.GaussianBlur(bright, (0, 0), 9)[..., None] * np.array([8, 28, 70], np.float32)
    comp = np.clip(comp + hal, 0, 255)
    # one grain pass last (luma-led, a little chroma), measured at 1080 lines
    target = float(L.get("grain_std", 1.12)) * H / 1080
    g = RNG.normal(0, 1, (H, W)).astype(np.float32)
    g = cv2.GaussianBlur(g, (0, 0), 0.55)
    g *= target / g.std()
    gc = RNG.normal(0, 1, (H, W, 3)).astype(np.float32)
    gc = cv2.GaussianBlur(gc, (0, 0), 0.8); gc *= 0.25 * target / gc.std()
    pre = comp.copy()
    comp = np.clip(comp + g[..., None] + gc, 0, 255)
    out = comp.round().astype(np.uint8)
    grain_only = (out.astype(np.float32) - pre).mean(2)
    cv2.imwrite(out_p, out)
    print(json.dumps({"out": out_p, "size": [W, H], "figures": report,
                      "grain_only_std_8bit_at_1080": round(float(grain_only.std() * 1080 / H), 3)}, indent=1))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
