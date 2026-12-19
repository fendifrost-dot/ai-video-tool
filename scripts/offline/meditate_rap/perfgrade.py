"""The parts of Grokbot's performance-match grade (pgrade2.py / pgrade.py, 4 Dec 2026) that perfmatch_rap uses.

720x1280. The levers are the locked method settings; the mask thresholds are unchanged.
"""
import cv2
import numpy as np

H, W = 1280, 720
YY = np.arange(H, dtype=np.float32)[:, None] * np.ones((1, W), np.float32)


def sm(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def toLin(x8):
    x = x8.astype(np.float32) / 255.
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4).astype(np.float32)


def toSrgb(l):
    l = np.clip(l, 0, 1)
    return (np.where(l <= 0.0031308, l * 12.92, 1.055 * np.power(l, 1 / 2.4) - 0.055) * 255.).astype(np.float32)


def robe_key(img):
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    t = ((hsv[..., 0] >= 80) & (hsv[..., 0] <= 100) & (hsv[..., 1] > 70) & (hsv[..., 2] > 60)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(t, 8)
    if n < 2:
        return np.zeros((H, W, 1), np.float32)
    r = (lab == 1 + np.argmax(st[1:, 4])).astype(np.float32)
    return cv2.GaussianBlur(cv2.dilate(r, np.ones((3, 3), np.uint8)), (0, 0), 1.2)[..., None]


def stable_sky(raws, static, win=13):
    R = np.stack(raws)
    n = len(R)
    if static:
        m = np.broadcast_to(np.median(R, 0)[None], R.shape)
    else:
        m = np.empty_like(R)
        hw = win // 2
        for i in range(n):
            m[i] = np.median(R[np.clip(np.arange(i - hw, i + hw + 1), 0, n - 1)], 0)
    res = []
    for i in range(n):
        x = m[i].astype(np.float32)
        b = (x > 0.5).astype(np.uint8)
        k = cv2.morphologyEx(b, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
        nn, lab, st, _ = cv2.connectedComponentsWithStats(k)
        if nn > 1:
            keep = (lab == 1 + np.argmax(st[1:, 4])).astype(np.float32)
            keep = cv2.GaussianBlur(cv2.dilate(keep, np.ones((9, 9), np.uint8)), (0, 0), 3)
        else:
            keep = np.zeros((H, W), np.float32)
        res.append((cv2.GaussianBlur(x, (0, 0), 3) * keep)[..., None])
    return res


def stable_alpha(real):
    """His real matte per frame, choked 1 px and softened 1.3 px."""
    out = []
    for a8 in real:
        b = (a8.astype(np.float32) / 255. > 0.5).astype(np.uint8)
        b = cv2.erode(b, np.ones((3, 3), np.uint8))
        out.append(cv2.GaussianBlur(b.astype(np.float32), (0, 0), 1.3)[..., None])
    return out


def lab_scale(img_f, key, f):
    lab = cv2.cvtColor(np.clip(img_f, 0, 255).astype(np.float32) / 255., cv2.COLOR_BGR2Lab)
    lab[..., 1:3] *= f
    return np.clip(cv2.cvtColor(lab, cv2.COLOR_Lab2BGR), 0, 1) * 255 * key + img_f * (1 - key)


def lin_gain(img_f, key, g):
    return toSrgb(toLin(np.clip(img_f, 0, 255).astype(np.uint8)) * g) * key + img_f * (1 - key)


def person_geom(A):
    ys, xs = np.where(A[..., 0] > 0.5)
    if len(ys) < 200:
        return None
    return ys.min(), ys.max(), xs.min(), xs.max()


def grade_pre(img, A, sky, L, face_gain=1.0, plate=None):
    """img BGR u8; A (H,W,1) his alpha; sky (H,W,1). Returns float BGR 0..255 before the face step and grain."""
    g = toLin(plate if plate is not None else img)
    geo = person_geom(A)
    P = g * (np.array(L['plate_gain_BGR'], np.float32) * L['plate_gain_trim'])
    P = P * (1 - sky) + P * np.array(L['sky_gain_BGR'], np.float32) * sky
    Pimg = toSrgb(P)
    hsv = cv2.cvtColor(np.clip(Pimg, 0, 255).astype(np.uint8), cv2.COLOR_BGR2HSV)
    hh, ss, vv = (hsv[..., i].astype(np.float32) for i in range(3))
    redk = (1 - sm(np.minimum(hh, 180 - hh), 6, 12)) * sm(ss, 85, 115) * sm(vv, 40, 55)
    if geo is not None:
        cut = int(geo[0] + 0.26 * (geo[1] - geo[0]))
        redk[:cut] *= (1 - A[:cut, :, 0] > 0.5)  # never on his head
    redk = cv2.GaussianBlur(redk, (0, 0), 1.0)[..., None]
    Pimg = lab_scale(Pimg, redk, L['red_chroma'])
    ab = (A[..., 0] > 0.5).astype(np.uint8)
    dil = cv2.dilate(ab, np.ones((5, 5), np.uint8)).astype(np.float32)
    known = (1 - dil)[..., None]
    est = cv2.GaussianBlur(Pimg * known, (0, 0), 3) / (cv2.GaussianBlur(known[..., 0], (0, 0), 3)[..., None] + 1e-4)
    rs = cv2.GaussianBlur(dil, (0, 0), 1.0)[..., None] * (1.0 if L.get('fringe', 1) else 0.0)
    Pimg = Pimg * (1 - rs) + est * rs
    near_a = np.clip((YY - 0.58 * H) / (0.40 * H), 0, 1)[..., None]
    if L['near_sigma'] > 0:
        Pimg = Pimg * (1 - near_a) + cv2.GaussianBlur(Pimg, (0, 0), L['near_sigma']) * near_a
    if L['sky_sigma'] > 0:
        Pimg = Pimg * (1 - sky) + cv2.GaussianBlur(Pimg, (0, 0), L['sky_sigma']) * sky
    Him = img.astype(np.float32)
    rk = robe_key(img)
    if rk.sum() > 400:
        Him = lab_scale(Him, rk, L['robe_chroma'])
        Him = lin_gain(Him, rk, L['robe_luma_gain'])
    hsv0 = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    h0, s0, v0 = (hsv0[..., i].astype(np.float32) for i in range(3))
    red0 = (1 - sm(np.minimum(h0, 180 - h0), 6, 12)) * sm(s0, 85, 115) * sm(v0, 40, 55)
    if geo is not None:
        red0[:int(geo[0] + 0.26 * (geo[1] - geo[0]))] = 0
    red0 = cv2.GaussianBlur(red0, (0, 0), 1.0)[..., None]
    Him = lab_scale(Him, red0, L['red_chroma'])
    Him = lin_gain(Him, red0, L['cushion_luma'])
    if geo is not None:
        y0, y1 = geo[0], geo[1]
        hp = y1 - y0
        zone = np.zeros((H, W), np.float32)
        zone[y0:int(y1 - 0.30 * hp)] = 1
        skin = ((h0 <= 24) | (h0 >= 168)).astype(np.float32) * sm(s0, 36, 52) * (1 - sm(s0, 200, 230)) * sm(v0, 28, 40)
        skin = cv2.GaussianBlur(skin * zone, (0, 0), 0.8)[..., None] * A
        if skin.sum() > 100:
            lab = cv2.cvtColor(np.clip(Him, 0, 255).astype(np.float32) / 255., cv2.COLOR_BGR2Lab)
            Lc = lab[..., 0]
            sel = skin[..., 0] > 0.5
            Lm = float(np.median(Lc[sel]))
            Ls = float(Lc[sel].std()) + 1e-3
            lab2 = lab.copy()
            lab2[..., 1] += L['skin_da'] * skin[..., 0]
            lab2[..., 2] += L['skin_db'] * skin[..., 0]
            lab2[..., 0] = Lc + skin[..., 0] * ((Lc - Lm) * (L['skin_contrast'] - 1)
                                                + L['skin_spec'] * sm((Lc - Lm) / Ls, 0.6, 1.6))
            Him = np.clip(cv2.cvtColor(lab2, cv2.COLOR_Lab2BGR), 0, 1) * 255
        if abs(face_gain - 1) > 0.01:
            hh_ = int(0.22 * hp)
            head = A[y0:y0 + hh_, :, 0] > 0.5
            if head.any():
                cx = int(np.where(head)[1].mean())
                rx = max(int(np.ptp(np.where(head)[1]) * 0.55), 8)
                mk = np.zeros((H, W), np.float32)
                cv2.ellipse(mk, (cx, y0 + hh_ // 2), (rx, int(hh_ * 0.7)), 0, 0, 360, 1, -1)
                mk = cv2.GaussianBlur(mk, (0, 0), max(rx * 0.25, 2))[..., None]
                Him = toSrgb(toLin(np.clip(Him, 0, 255).astype(np.uint8)) * (1 + (face_gain - 1) * mk))
        a = A[..., 0]
        w_p = geo[3] - geo[2]
        cm = a * (YY > y1 - 0.10 * hp)
        M = np.float32([[1, 0, -0.015 * w_p], [0, 1, 0.025 * hp]])
        contact = cv2.GaussianBlur(cv2.warpAffine(cm, M, (W, H)), (0, 0), 0.010 * hp + 1)
        Mc = np.float32([[1, 0.5, -0.5 * y1], [0, -0.3, 1.3 * y1]])
        cast = cv2.GaussianBlur(cv2.warpAffine(a * (YY <= y1), Mc, (W, H), flags=cv2.INTER_LINEAR), (0, 0), 0.02 * hp)
        shade = 1 - (L['contact'] * np.clip(contact * 1.6, 0, 1) + L['cast'] * cast) * (1 - a)
        Pimg = Pimg * np.clip(shade, 0.45, 1)[..., None]
        out_m = 1 - cv2.dilate(a, np.ones((9, 9), np.uint8))
        wgt = cv2.GaussianBlur(out_m, (0, 0), 10) + 1e-4
        bg = cv2.GaussianBlur(Pimg * out_m[..., None], (0, 0), 10) / wgt[..., None]
        inner = np.clip(a - cv2.erode(a, np.ones((9, 9), np.uint8)), 0, 1)
        inner = cv2.GaussianBlur(inner, (0, 0), 1.2)[..., None]
        Hl = toLin(np.clip(Him, 0, 255).astype(np.uint8))
        Bl = toLin(np.clip(bg, 0, 255).astype(np.uint8))
        Him = toSrgb(Hl + L['wrap'] * Bl * inner)
    return (Pimg * (1 - A) + Him * A).astype(np.float32)


def temporal_plate(frames, half=3, tau=7.0):
    """Motion-adaptive temporal average for locked-camera shots (background only)."""
    n = len(frames)
    bl = [cv2.GaussianBlur(f.astype(np.float32), (0, 0), 1.0) for f in frames]
    out = []
    for i in range(n):
        acc = frames[i].astype(np.float32)
        wsum = np.ones((H, W, 1), np.float32)
        for j in range(max(0, i - half), min(n, i + half + 1)):
            if j == i:
                continue
            d = np.abs(bl[j] - bl[i]).max(2, keepdims=True)
            w = np.exp(-(d / tau) ** 2)
            acc += frames[j].astype(np.float32) * w
            wsum += w
        out.append(acc / wsum)
    return out
