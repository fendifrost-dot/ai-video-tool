"""GRAIN TEST (Fendi, 28 Nov 2026): the 6547 terrace set with its two stills re-made by Gemini WITHOUT grain, $0.
usage: swap_nograin.py   (paths fixed below; writes terrace/weapons_6547ng and terrace/layers_6547_ng_him)
Each grain-free picture is laid onto the still it replaces (SIFT, similarity), so every mask, the rack card's cut-out,
the flag flutter, the cloud drift and his baked shadow are the SAME as in the set already shown: only the pixels' finish
differs. The frame-writing lines are terrace_layers.py's own, the shadow bake is the one used for layers_6547_him."""
import cv2, numpy as np, os, shutil
W = "/Volumes/T7/_avt_work/meditate_2026-11-26/"; T = W + "terrace/"; old = T + "weapons_6547c/"; new = T + "weapons_6547ng/"; Lw = T + "layers_6547_w/"; Ln = T + "layers_6547_ng_him/"; N = 192
os.makedirs(new, exist_ok=True); os.makedirs(Ln + "plate", exist_ok=True); os.makedirs(Ln + "far", exist_ok=True)
def reg(new_p, old_im):
    G = cv2.imread(new_p); s = cv2.SIFT_create(8000); k1, d1 = s.detectAndCompute(cv2.cvtColor(G, cv2.COLOR_BGR2GRAY), None); k2, d2 = s.detectAndCompute(cv2.cvtColor(old_im, cv2.COLOR_BGR2GRAY), None)
    m = [a for a, b in cv2.BFMatcher().knnMatch(d1, d2, k=2) if a.distance < 0.7 * b.distance]; src = np.float32([k1[a.queryIdx].pt for a in m]); dst = np.float32([k2[a.trainIdx].pt for a in m])
    M, inl = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=2.0); res = np.linalg.norm((src @ M[:, :2].T + M[:, 2]) - dst, axis=1)[inl.ravel() > 0]
    print(os.path.basename(new_p), "inliers", int(inl.sum()), "scale %.4f shift %.1f, %.1f; residual median %.2f px, 95 %% %.2f" % (float(np.hypot(M[0, 0], M[1, 0])), M[0, 2], M[1, 2], np.median(res), np.percentile(res, 95)))
    return cv2.warpAffine(G, M, (old_im.shape[1], old_im.shape[0]), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
P0 = cv2.imread(old + "plate_weapons.jpg"); C0 = cv2.imread(old + "clean_weapons.jpg"); PH, PW = P0.shape[:2]
S = reg(W + "plates/terrace/terrace_6547_plate_nograin_raw_gemini_plan.jpg", P0); C = reg(W + "plates/terrace/terrace_6547_clean_nograin_raw_gemini_plan.jpg", C0)
# colour: Gemini's re-make drifts a little in overall colour; bring each back to the still it replaces (one gain per channel, linear light) so the light match already measured holds
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
def recolour(n_, o_, nm):
    g = lin(o_.astype(np.float32) / 255).reshape(-1, 3).mean(0) / lin(n_.astype(np.float32) / 255).reshape(-1, 3).mean(0); print(nm, "gain B,G,R back to the old still", np.round(g, 4)); return (np.clip(srgb(lin(n_.astype(np.float32) / 255) * g), 0, 1) * 255).round().astype(np.uint8)
S = recolour(S, P0, "plate"); C = recolour(C, C0, "clean")
cv2.imwrite(new + "plate_weapons.jpg", S, [cv2.IMWRITE_JPEG_QUALITY, 97]); cv2.imwrite(new + "clean_weapons.jpg", C, [cv2.IMWRITE_JPEG_QUALITY, 97])
R0 = cv2.imread(old + "racks_rgba.png", cv2.IMREAD_UNCHANGED); a = R0[..., 3] > 127; print("rack card: its colour against the old plate under its cut-out: mean |diff| %.2f" % np.abs(R0[..., :3][a].astype(np.int16) - P0[a]).mean())
E0 = cv2.imread(old + "edit_registered.jpg"); print("rack card against the weapons edit it was cut from: mean |diff| %.2f" % np.abs(R0[..., :3][a].astype(np.int16) - E0[a]).mean())
E = recolour(reg(W + "plates/terrace/terrace_6547_racks_nograin_raw_gemini_plan.jpg", E0), E0, "racks edit")
R1 = R0.copy(); R1[..., :3] = E; cv2.imwrite(new + "racks_rgba.png", R1); cv2.imwrite(new + "edit_registered.jpg", E, [cv2.IMWRITE_JPEG_QUALITY, 97])
if "--racks-only" in __import__("sys").argv: raise SystemExit
for f in ("near.png", "stand.png", "front.png", "foot_row.npy"): shutil.copy(Lw + f, Ln + f)
flag = (cv2.imread(Lw + "flag.png", 0) > 127).astype(np.uint8)
fm = cv2.GaussianBlur(cv2.dilate(flag, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))).astype(np.float32), (0, 0), 3); xx, yy = np.meshgrid(np.arange(PW, dtype=np.float32), np.arange(PH, dtype=np.float32))
gc = cv2.cvtColor(C0, cv2.COLOR_BGR2GRAY); sky = np.zeros((PH, PW), np.uint8)                 # the sky area is read from the OLD clean still: the same area as before
gb = cv2.GaussianBlur(gc, (0, 0), 4).astype(np.float32); gy = np.abs(cv2.Sobel(gb, cv2.CV_32F, 0, 1, ksize=3))
for x_ in range(PW):
    col = gy[: int(0.55 * PH), x_]; ridge = np.argmax(col > 5.5) if (col > 5.5).any() else int(0.30 * PH); sky[: max(ridge - 6, 0), x_] = 1
sky = cv2.medianBlur(sky * 255, 31) // 255; skyf = cv2.GaussianBlur(sky.astype(np.float32), (0, 0), 4)
# his shadow: the same ratios as layers_6547_him
Rt = {n: cv2.imread(W + "him/shadow/ratio_%04d.png" % n, cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535 for n in (1, 96, 192)}
near = cv2.imread(Lw + "near.png", 0) > 127; stand = cv2.imread(Lw + "stand.png", 0) > 127; ff = cv2.GaussianBlur((near & ~stand).astype(np.float32), (0, 0), 1.5); hh = int(round(1920 * PW / 1080))
for i in range(N):
    t = i / 24.0; ph = 2 * np.pi * (1.6 * t - xx / 46.0); A = 2.0 * (0.75 + 0.25 * np.sin(2 * np.pi * 0.23 * t + xx / 300.0))
    p = cv2.remap(S, xx + fm * 0.6 * A * np.cos(ph), yy + fm * A * np.sin(ph), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    n = i + 1
    if n <= 96: u = (n - 1) / 95; r = Rt[1] * (1 - u) + Rt[96] * u
    else: u = (n - 96) / 96; r = Rt[96] * (1 - u) + Rt[192] * u
    r = np.maximum(r, 0.45); rr = np.ones((PH, PW), np.float32); rr[:min(hh, PH)] = cv2.resize(r, (PW, hh), interpolation=cv2.INTER_LINEAR)[:PH]; rr = 1 - (1 - rr) * ff
    cv2.imwrite(Ln + "plate/p_%04d.jpg" % n, (np.clip(srgb(lin(p.astype(np.float32) / 255) * rr[..., None]), 0, 1) * 255).round().astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 97])
    dx = 14.0 * i / max(N - 1, 1); moved_ = cv2.warpAffine(C, np.float32([[1, 0, dx], [0, 1, 0]]), (PW, PH), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    cv2.imwrite(Ln + "far/c_%04d.jpg" % n, (C.astype(np.float32) * (1 - skyf[..., None]) + moved_.astype(np.float32) * skyf[..., None]).round().astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 97])
# check against the set already shown: frame 1 plate, old (with his shadow) against new, blurred 4 px (so grain does not count)
o = cv2.imread(T + "layers_6547_him/plate/p_0001.jpg").astype(np.float32); nw = cv2.imread(Ln + "plate/p_0001.jpg").astype(np.float32); d = np.abs(cv2.GaussianBlur(o, (0, 0), 4) - cv2.GaussianBlur(nw, (0, 0), 4)).max(-1)
print("frame 1 plate, old against grain-free, both blurred 4 px: mean |diff| %.2f levels, 95 %% %.1f, share over 20 levels %.4f" % (d.mean(), np.percentile(d, 95), (d > 20).mean())); print("wrote", N, "plate and far frames to", Ln)
