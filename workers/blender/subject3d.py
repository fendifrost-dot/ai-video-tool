"""A relief of the performer, measured from his own takes. No model of a body, no redraw.

The file and its family (subject3d*, the table subjects_3d, the method subject-3d-build) keep a historical
name: the tool was called a "3D subject" until 10 Dec 2026. What it builds is a front-view relief, his front
take laid on a measured depth. It is not a full 3D model: it has nothing of his sides or back, so a camera
cannot go around him. See docs/_shared/HARD_RULES.md, "Full 3D means full 3D".

The front take gives his outline. A side take gives how far each height of him
reaches forward and back. Each height becomes one rounded cross-section between
those two outlines. The result is a depth for every pixel of the front picture,
in metres from the flat card AVT uses today: 0 is the card, a negative number
is behind it. Every pixel stays on its own ray from the still camera, so the
first frame of a shot is the same picture as the flat card. Only a camera that
moves sees the difference.

Units. A profile is stored in fractions of his height in the picture it was
read from (top of his head to the lowest point of him), so a take shot closer
or wider reads the same. `relief` turns it into metres with the height the
shot's own placement gives.

Nothing here chooses a framing. `gain` 0 is the flat card.
"""
import numpy as np
import cv2

N_HEIGHTS = 96          # samples from the top of his head (0) to the lowest point of him (1)
WORK_H = 640            # masks are read at this height; a profile does not need more


def clean_mask(mask):
    """Largest connected piece of a mask, holes kept. bool HxW."""
    m = (np.asarray(mask) > 0).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    if n <= 1:
        return m.astype(bool)
    return lab == (1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA])))


def rows_of(mask):
    """(top, bottom, left[], right[]) of a bool mask. left/right are nan on an empty row."""
    m = np.asarray(mask, bool)
    has = m.any(axis=1)
    if not has.any():
        raise ValueError("the mask is empty")
    top, bottom = int(np.argmax(has)), int(len(has) - 1 - np.argmax(has[::-1]))
    cols = np.arange(m.shape[1])
    left = np.where(has, np.where(m, cols, m.shape[1]).min(axis=1), np.nan).astype(float)
    right = np.where(has, np.where(m, cols, -1).max(axis=1), np.nan).astype(float)
    return top, bottom, left, right


def _resample(values, top, bottom, n=N_HEIGHTS):
    """Read a per-row list at n even heights between top and bottom. nan rows are bridged."""
    rows = np.arange(top, bottom + 1)
    v = np.asarray(values[top:bottom + 1], float)
    ok = np.isfinite(v)
    if ok.sum() < 2:
        raise ValueError("too few rows to read a profile")
    v = np.interp(rows, rows[ok], v[ok])
    return np.interp(np.linspace(top, bottom, n), rows, v)


def faces_left(mask):
    """True when he faces the left of a side picture: his legs reach further that way than his head and chest."""
    m = np.asarray(mask, bool)
    top, bottom, left, right = rows_of(m)
    h = bottom - top + 1
    upper = slice(top, top + int(0.45 * h))
    lower = slice(top + int(0.62 * h), bottom + 1)
    cols = np.arange(m.shape[1])
    cx = lambda s: float((m[s] * cols).sum() / max(1, m[s].sum()))
    return cx(lower) < cx(upper)


def side_profile(mask, yaw_deg=90.0, front_halfwidth=None):
    """How far each height of him reaches forward and back, read off a side picture.

    Returns front[n] and back[n] in fractions of his height, measured toward the
    way he faces, from the furthest-forward point of the lowest 30 % of him (his
    shins). yaw_deg is how far round from the front the camera stood: 90 is a true
    profile. A camera less than square-on sees his width mixed into the outline;
    front_halfwidth[n] (from the front take, same units) takes that out.
    """
    m = clean_mask(mask)
    top, bottom, left, right = rows_of(m)
    h = float(bottom - top + 1)
    fl = faces_left(m)
    fwd = (-left if fl else right)          # bigger = further toward the way he faces
    bck = (-right if fl else left)
    f = _resample(fwd, top, bottom) / h
    b = _resample(bck, top, bottom) / h
    s = max(0.2, abs(np.sin(np.radians(yaw_deg))))
    c = abs(np.cos(np.radians(yaw_deg)))
    if front_halfwidth is not None and c > 1e-3:
        # a rounded body seen part-way round shows sqrt((depth sin)^2 + (width cos)^2). Taking width*cos straight off
        # (a box) removed more than is there and left his chest with no thickness at 55 degrees.
        w = np.asarray(front_halfwidth, float)
        seen = (f - b) / 2
        mid, half = (f + b) / 2, np.sqrt(np.maximum(0.0, seen * seen - (w * c) ** 2))
        f, b = mid + half, mid - half
    # Below his furthest-forward low point (his shins) the outline in a side picture is the
    # near knee, a hem, or a scrap of what he sits on. None of it is further back in the
    # front picture, so the front edge holds from there down.
    start = int(0.55 * N_HEIGHTS)
    k = start + int(np.argmax(f[start:]))
    f[k:] = f[k]
    zero = float(f[k])
    f, b = (f - zero) / s, (b - zero) / s
    return {"front": f, "back": b, "faces_left": bool(fl), "yaw_deg": float(yaw_deg)}


def cut_by_frame(mask, share=0.03):
    """True when he runs off the left or right edge of the picture: that much of his height lies on the edge column."""
    m = np.asarray(mask, bool)
    if not m.any():
        return False
    top, bottom, _, _ = rows_of(m)
    need = share * (bottom - top + 1)
    edge = max(1, m.shape[1] // 200)
    return bool(m[:, :edge].any(axis=1).sum() >= need or m[:, -edge:].any(axis=1).sum() >= need)


TORSO = (0.24, 0.60)    # below his head, above his lap, as fractions of his height


def torso_reach(profile):
    """How far his torso reaches front to back in a side profile, as a fraction of his height. Smallest in a true profile."""
    f, b = np.asarray(profile["front"], float), np.asarray(profile["back"], float)
    a, z = int(TORSO[0] * N_HEIGHTS), int(TORSO[1] * N_HEIGHTS)
    return float(np.median((f - b)[a:z]))


def angle_from_outline(profile, true_profile, front_halfwidth):
    """How far round a side picture was taken, in degrees, read off his outline.

    His torso is wider than it is deep, so a camera short of square-on to his side sees it wider than a true
    profile does: seen^2 = depth^2 sin^2 + width^2 cos^2. true_profile is the narrowest view (taken as 90).
    Returns None where his width and depth are too alike to tell.
    """
    a, z = int(TORSO[0] * N_HEIGHTS), int(TORSO[1] * N_HEIGHTS)
    seen = (np.asarray(profile["front"], float) - np.asarray(profile["back"], float))[a:z]
    deep = (np.asarray(true_profile["front"], float) - np.asarray(true_profile["back"], float))[a:z]
    wide = 2.0 * np.asarray(front_halfwidth, float)[a:z]
    ok = wide > 1.2 * deep
    if ok.sum() < 6:
        return None
    cos2 = np.clip((seen[ok] ** 2 - deep[ok] ** 2) / (wide[ok] ** 2 - deep[ok] ** 2), 0.0, 1.0)
    return float(np.degrees(np.arccos(np.sqrt(np.median(cos2)))))


def front_sections(mask):
    """Centre and half-width of each height of him in the front picture, in fractions of his height."""
    m = clean_mask(mask)
    top, bottom, left, right = rows_of(m)
    h = float(bottom - top + 1)
    centre = _resample((left + right) / 2, top, bottom) / h
    half = _resample((right - left) / 2, top, bottom) / h
    return {"centre": centre, "half": half}


def median_profile(profiles):
    """One steady profile from several moments. A gesture at one moment does not move it."""
    if not profiles:
        raise ValueError("no profile to combine")
    f = np.median(np.stack([np.asarray(p["front"], float) for p in profiles]), axis=0)
    b = np.median(np.stack([np.asarray(p["back"], float) for p in profiles]), axis=0)
    return {"front": f, "back": b}


def card_drop(row, focal, prow=960.0, tilt_deg=0.0):
    """How far below the lens an upright card's point at this picture row is, per metre of the card's distance.

    row, focal and prow are in the still camera's 1080x1920 frame (terrace_set2.py --F, --prow); tilt_deg is how far
    the lens axis dips (--tilt-cam). With y = (row - prow) / focal the card point's drop is
    (y cos t + sin t) / (cos t - y sin t): on a level camera that is y, the same number of metres for every row;
    on one that tilts, a row lower in the picture covers more of the card than a row higher up.
    """
    y = (np.asarray(row, np.float64) - float(prow)) / float(focal)
    t = np.radians(float(tilt_deg))
    return (y * np.cos(t) + np.sin(t)) / np.maximum(np.cos(t) - y * np.sin(t), 0.05)


def card_height_m(top, bottom, px_to_frame, card_m, focal, tilt_deg=0.0, prow=960.0):
    """His height in metres on his upright card, from the rows he covers in the shot's foreground picture.

    top and bottom are his first and last rows in the picture read (px_to_frame turns them into rows of the 1080x1920
    frame). On a level camera this is the old sum unchanged: rows x distance / focal.
    """
    if not tilt_deg:
        return (bottom - top + 1) * px_to_frame * card_m / focal
    return float(card_m * (card_drop((bottom + 1) * px_to_frame, focal, prow, tilt_deg) - card_drop(top * px_to_frame, focal, prow, tilt_deg)))


def relief(outline, person, profile, person_height_m, setback_m=0.08, smooth=0.012, head_until=None, head_blend=0.08, row_drop=None):
    """Depth in metres for every pixel of the front picture. 0 is the card; negative is behind it.

    outline : bool HxW, everything the shot's foreground shows (him and what he sits on).
    person  : bool HxW, him alone. Rows of the outline below him are what he sits on.
    profile : front[n], back[n] in fractions of his height (side_profile / median_profile).
    person_height_m : his height in the front picture in metres, from the shot's placement.
    setback_m : how far behind the card his shins sit. The card stands at the front of what he sits on.
    smooth : blur of the result, as a fraction of his height. It removes steps between heights.
    head_until : where his head ends, as a fraction of his height from the top (his chin, with a margin). Down to
        there the surface is ONE flat plane at his face's depth, parallel to the card: a head given a rounded
        cross-section bows 8 cm between the middle and the sides of his face, and a close camera shows that as a
        warped face (Fendi, 9 Dec 2026: "There shouldn't be any warping of my head"). A plane seen from any camera
        is only perspective, as on the flat card. None leaves the head rounded.
    head_blend : the height, as a fraction of his, over which the plane eases into his body below the chin.
    row_drop : one number per row of the picture, how far down his card that row is (card_drop). Given when the
        still camera tilts: his heights are then laid by where each row meets his card, not by the row count,
        because a tilted camera does not show his card at one scale from head to feet. None is a level camera.
    """
    out = clean_mask(outline)
    per = clean_mask(person) & out
    H, W = out.shape
    top, bottom, left, right = rows_of(per)
    otop, obottom, oleft, oright = rows_of(out)
    hpx = float(bottom - top + 1)
    rows = np.arange(H)
    t = np.clip((rows - top) / max(1.0, hpx - 1), 0, 1)
    if row_drop is not None:
        drop = np.asarray(row_drop, np.float64)
        t = np.clip((drop - drop[top]) / max(1e-9, float(drop[bottom] - drop[top])), 0, 1)
    grid = np.linspace(0, 1, len(profile["front"]))
    zf = np.interp(t, grid, np.asarray(profile["front"], float)) * person_height_m
    zb = np.interp(t, grid, np.asarray(profile["back"], float)) * person_height_m
    okr = np.isfinite(left)
    cen = np.interp(rows, rows[okr], ((left + right) / 2)[okr])
    half = np.maximum(2.0, np.interp(rows, rows[okr], ((right - left) / 2)[okr]))
    k = max(3, int(0.02 * hpx) | 1)
    cen = cv2.GaussianBlur(cen.reshape(-1, 1).astype(np.float32), (1, k), 0).ravel()
    half = cv2.GaussianBlur(half.reshape(-1, 1).astype(np.float32), (1, k), 0).ravel()
    u = np.clip((np.arange(W)[None, :] - cen[:, None]) / half[:, None], -1, 1)
    mid, amp = ((zf + zb) / 2)[:, None], ((zf - zb) / 2)[:, None]
    z = mid + amp * np.sqrt(1 - u * u) - setback_m
    # what he sits on: from his lowest row down to the floor the surface comes forward to the card
    if obottom > bottom:
        s = np.clip((rows - bottom) / float(obottom - bottom), 0, 1)[:, None]
        z = np.where(rows[:, None] > bottom, z[bottom][None, :] * (1 - s), z)
    z[:top] = z[top][None, :]
    sig = max(1.0, smooth * hpx)
    z = cv2.GaussianBlur(z.astype(np.float32), (0, 0), sig)
    if head_until is not None and head_until > 0:
        until = float(np.clip(head_until, 0.02, 0.6))
        face = (rows >= top) & (t >= 0.25 * until) & (t <= 0.85 * until)
        plane = float(np.median(zf[face] if face.any() else zf[top:top + 1])) - setback_m
        w = np.clip((t - until) / max(1e-6, float(head_blend)), 0, 1)
        w = (w * w * (3 - 2 * w))[:, None]                 # eases in and out, so no crease at his chin or collar
        # after the blur, so nothing below his chin leaks up into the plane
        z = (plane * (1 - w) + z * w).astype(np.float32)
    return z


def warp_preview(rgb, z, focal_px, card_m, rise=0.0, push=0.0, side=0.0, tilt_deg=0.0, gain=1.0, hold=None):
    """A quick look at the front picture from a moved camera. For checking a relief, not for a shot.

    hold=(col,row) keeps that pixel where it was, the way an aimed camera would."""
    H, W = z.shape
    cx, cy = W / 2.0, H / 2.0
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d = card_m - gain * z
    X, Y, Z = (xx - cx) / focal_px * d, -(yy - cy) / focal_px * d, -d
    X, Y, Z = X - side, Y - rise, Z + push
    a = np.radians(tilt_deg)
    Y, Z = Y * np.cos(a) - Z * np.sin(a), Y * np.sin(a) + Z * np.cos(a)
    u, v = cx + focal_px * X / -Z, cy - focal_px * Y / -Z
    if hold is not None:
        hc, hr = int(hold[0]), int(hold[1])
        u, v = u - (u[hr, hc] - hc), v - (v[hr, hc] - hr)
    fx, fy = (u - xx).astype(np.float32), (v - yy).astype(np.float32)   # where each source pixel lands
    mx, my = xx.copy(), yy.copy()
    for _ in range(8):                            # invert the smooth mapping by fixed point
        mx, my = (xx - cv2.remap(fx, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE),
                  yy - cv2.remap(fy, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE))
    return cv2.remap(rgb, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)


# ---- reading a picture (MediaPipe, on the Studio). Nothing below draws or changes a pixel of him. ----

SEGMENTER_FILE = "selfie_multiclass_256x256.tflite"   # classes: 0 background, 1 hair, 2 body skin, 3 face skin, 4 clothes, 5 other
FACE_FILE = "face_landmarker.task"
BODY_SKIN, FACE_SKIN = 2, 3


def models_dir(given=None):
    import os
    return given or os.environ.get("AVT_MODELS_DIR") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "models")


def model_problem(folder, file_name):
    """Why a model cannot be used, in a sentence, or None when it can: the file is missing, or MediaPipe is."""
    import os
    if not os.path.isfile(os.path.join(folder, file_name)):
        return f"{file_name} is not in the worker's models folder ({folder}). Put it there (AVT_MODELS_DIR) and queue this again."
    try:
        import mediapipe  # noqa: F401
        from mediapipe.tasks.python import vision  # noqa: F401
    except Exception as e:
        return f"MediaPipe is not installed in the worker's Python ({type(e).__name__}). Install it there (pip install mediapipe) and queue this again."
    return None


def load_segmenter(folder):
    """bgr -> class per pixel (uint8, the picture's own size), or None when the model is not on this machine."""
    import os
    path = os.path.join(folder, SEGMENTER_FILE)
    if not os.path.isfile(path):
        return None
    try:
        import mediapipe as mp
        from mediapipe.tasks import python as mpp
        from mediapipe.tasks.python import vision
    except Exception:
        return None
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
        base_options=mpp.BaseOptions(model_asset_path=path), output_category_mask=True))

    def classes(bgr):
        h, w = bgr.shape[:2]
        img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(np.ascontiguousarray(bgr), cv2.COLOR_BGR2RGB))
        cat = np.squeeze(seg.segment(img).category_mask.numpy_view())
        return cv2.resize(cat, (w, h), interpolation=cv2.INTER_NEAREST)
    return classes


def load_face_reader(folder):
    """bgr -> {"yaw": degrees, "mouth": opening over face height} or None when no face is read. None when the model is missing."""
    import os
    path = os.path.join(folder, FACE_FILE)
    if not os.path.isfile(path):
        return None
    try:
        import mediapipe as mp
        from mediapipe.tasks import python as mpp
        from mediapipe.tasks.python import vision
    except Exception:
        return None
    fl = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
        base_options=mpp.BaseOptions(model_asset_path=path), output_facial_transformation_matrixes=True,
        num_faces=1, min_face_detection_confidence=0.3, min_face_presence_confidence=0.3))

    def read(bgr):
        img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(np.ascontiguousarray(bgr), cv2.COLOR_BGR2RGB))
        r = fl.detect(img)
        if not r.face_landmarks:
            return None
        lm = r.face_landmarks[0]
        R = np.array(r.facial_transformation_matrixes[0])[:3, :3]
        yaw = float(np.degrees(np.arctan2(-R[2, 0], np.hypot(R[0, 0], R[1, 0]))))
        h, w = bgr.shape[:2]
        pt = lambda i: np.array([lm[i].x * w, lm[i].y * h])
        face_h = float(np.linalg.norm(pt(10) - pt(152)))
        mouth = float(np.linalg.norm(pt(13) - pt(14)) / face_h) if face_h > 1 else 0.0
        return {"yaw": yaw, "mouth": mouth}
    return read


def read_person(bgr, classes, height=WORK_H, pad=0.15):
    """His classes at working size, read twice: the whole picture to find him, then a crop round him for detail.

    Returns a uint8 class map `height` tall, or None when no person is in the picture.
    """
    sc = height / float(bgr.shape[0])
    small = cv2.resize(bgr, (int(round(bgr.shape[1] * sc)), height), interpolation=cv2.INTER_AREA)
    first = classes(small)
    if not (first > 0).any():
        return None
    who = clean_mask(first > 0)
    top, bottom, left, right = rows_of(who)
    x0, x1 = int(np.nanmin(left)), int(np.nanmax(right))
    m = int(pad * max(bottom - top, x1 - x0))
    y0, y1, x0, x1 = max(0, top - m), min(small.shape[0], bottom + m + 1), max(0, x0 - m), min(small.shape[1], x1 + m + 1)
    f = 1.0 / sc
    crop = bgr[int(y0 * f):int(y1 * f), int(x0 * f):int(x1 * f)]
    if crop.shape[0] < 16 or crop.shape[1] < 16:
        return np.where(who, first, 0).astype(np.uint8)
    k = 512.0 / max(crop.shape[:2])
    if k < 1:
        crop = cv2.resize(crop, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    fine = cv2.resize(classes(crop), (x1 - x0, y1 - y0), interpolation=cv2.INTER_NEAREST)
    out = np.zeros(small.shape[:2], np.uint8)
    out[y0:y1, x0:x1] = fine
    if not (out > 0).any():
        # the closer look lost him: the first look found him, so that is what is kept
        return np.where(who, first, 0).astype(np.uint8)
    return np.where(clean_mask(out > 0), out, 0).astype(np.uint8)


def read_face(bgr, class_map, reader):
    """His face in a full-size picture, found from the face-skin class and read at a few crop sizes. None when unreadable."""
    ys, xs = np.where(class_map == FACE_SKIN)
    if reader is None or len(xs) < 20:
        return None
    f = bgr.shape[0] / float(class_map.shape[0])
    x0, x1, y0, y1 = [float(np.percentile(v, q)) * f for v, q in ((xs, 1), (xs, 99), (ys, 1), (ys, 99))]
    cx, cy, size = (x0 + x1) / 2, (y0 + y1) / 2, max(x1 - x0, y1 - y0, 8.0)
    for scale in (2.0, 1.4, 2.8, 4.0):
        a = int(size * scale / 2)
        bx0, by0, bx1, by1 = int(max(0, cx - a)), int(max(0, cy - a)), int(min(bgr.shape[1], cx + a)), int(min(bgr.shape[0], cy + a))
        if bx1 - bx0 < 24 or by1 - by0 < 24:
            continue
        got = reader(bgr[by0:by1, bx0:bx1])
        if got is not None:
            return got
    return None


def hands_height(class_map):
    """How high his hands are, 0 at the top of his head and 1 at the lowest point of him. None when no skin shows."""
    who = class_map > 0
    if not who.any():
        return None
    top, bottom, _l, _r = rows_of(clean_mask(who))
    skin = (class_map == BODY_SKIN).astype(np.uint8)
    n, lab, stats, cen = cv2.connectedComponentsWithStats(skin, 8)
    if n <= 1:
        return None
    k = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    if stats[k, cv2.CC_STAT_AREA] < 0.004 * who.sum():
        return None
    return float((cen[k][1] - top) / max(1.0, bottom - top))
