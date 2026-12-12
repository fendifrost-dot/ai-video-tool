"""Z1 (the freeze): the set's layers for terrace_set2.py from the ring still, so the camera can drift through the stopped
scene with real parallax (each man upright at his own feet), $0. 4 Dec 2026.
usage: layers_z1.py <out layers dir> <frames> [--men-blur 1.8] [--sheet out.jpg]
Reads z1/ring_r1_registered.jpg (the still), z1/ring_inst_registered.jpg (Gemini's flat-colour picture of it),
fight_gen/gemini/terrace_6547_empty_v1.jpg (the same terrace with nobody), terrace/layers_6547_c16 (the locked shot's masks).
Writes near.png stand.png front.png front_labels.npy foot_row.npy behind.png plate_behind.jpg clean_z1.jpg blade.png
plate/p_####.jpg (the still with his baked shadow) far/c_####.jpg (the still) : every frame the SAME picture (time is stopped).
  men      = the eight flat colours where the colour picture differs from the photograph; white (the swordsman and his
             sword) = the white region of the colour picture that holds the seed, whole (Gemini outlines each shape in black)
  stand    = the locked shot's standing things without its monks (above the foot line they were railing, below it floor) + men
  behind   = what the moving camera uncovers behind a man: the empty terrace, toned to the still
  blade    = the sword left of its guard: cut out of HIS card so the blade lies in front of him (the map's hand-cut front layer)
  men blur = the still's men softened to the generated fight clips' edge sharpness (measured: z1 notes)"""
import cv2, sys, os, numpy as np
out, NF = sys.argv[1], int(sys.argv[2]); opt = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
MB = float(opt("--men-blur", "0")); sheet = opt("--sheet")
N_ = "/Users/workhard/avt_work/meditate_2026-11-26/"; W_ = "/Volumes/T7/_avt_work/meditate_2026-11-26/"; L0 = N_ + "terrace/layers_6547_c16/"; WP = W_ + "terrace/weapons_6547c/"; W = 2160
R = cv2.imread(N_ + "z1/ring_r1_registered.jpg"); I = cv2.imread(N_ + "z1/ring_inst_registered.jpg"); E = cv2.imread(N_ + "fight_gen/gemini/terrace_6547_empty_v1.jpg"); P0 = cv2.imread(WP + "plate_weapons.jpg"); PH, PW = R.shape[:2]; H = int(round(PH * W / PW))
el = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)); up = lambda im, it=cv2.INTER_CUBIC: cv2.resize(im, (W, H), interpolation=it)
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
COL = {"red": (0, 0, 255), "green": (0, 255, 0), "blue": (255, 0, 0), "yellow": (0, 255, 255), "cyan": (255, 255, 0), "magenta": (255, 0, 255), "orange": (0, 150, 255), "white": (255, 255, 255)}
If = cv2.medianBlur(I, 5).astype(np.int32); dR = np.abs(I.astype(np.int32) - R.astype(np.int32)).max(2)
dist = np.stack([np.abs(If - np.array(c)[None, None]).max(2) for c in COL.values()], 0); best = dist.argmin(0); dmin = dist.min(0); lab = np.zeros((PH, PW), np.uint8)
for i, nm in enumerate(COL):
    if nm == "white":
        flat = (I.min(2) > 236).astype(np.uint8); n, cc, st, _ = cv2.connectedComponentsWithStats(flat, 4); keep = np.zeros((PH, PW), np.uint8)
        for j in range(1, n):
            if st[j, cv2.CC_STAT_AREA] < 400: continue
            m_ = cc == j
            if (dR[m_] > 30).mean() > 0.5: keep[m_] = 1
        keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, el(2))
    else:
        m = cv2.morphologyEx(((best == i) & (dmin < 80) & (dR > 30)).astype(np.uint8), cv2.MORPH_CLOSE, el(3)); n, cc, st, _ = cv2.connectedComponentsWithStats(m, 8); big = st[1:, cv2.CC_STAT_AREA].max(); keep = np.zeros_like(m)
        for j in range(1, n):
            if st[j, cv2.CC_STAT_AREA] >= max(400, 0.02 * big): keep[cc == j] = 1
    lab[(keep > 0) & (lab == 0)] = i + 1; print(f"man {i + 1} ({nm}): {int(keep.sum())} px", flush=True)
core = lab.copy(); men = lab > 0; _, idx = cv2.distanceTransformWithLabels((~men).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL); ys, xs = np.where(men); lut = np.zeros(idx.max() + 1, np.uint8); lut[idx[ys, xs]] = lab[ys, xs]; nl = lut[idx]
grown = cv2.dilate(men.astype(np.uint8), el(3)) > 0; lab = np.where(grown & ~men, nl, lab); men = lab > 0; filled = cv2.morphologyEx(men.astype(np.uint8), cv2.MORPH_CLOSE, el(4)) > 0; lab = np.where(filled & ~men, nl, lab); men = lab > 0
# the blade: the swordsman's label left of the guard, in the sword's rows; its edge = the middle of Gemini's black outline (core + 1 px)
bl = np.zeros((PH, PW), np.uint8); bl[1625:1716, 780:1108] = 1; blade = cv2.dilate(((core == 8) & (bl > 0)).astype(np.uint8), el(1)); n, cc, st, _ = cv2.connectedComponentsWithStats(blade, 8); blade = (cc == 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))).astype(np.uint8)
print("blade: %d px, columns %d to %d, rows %d to %d" % (blade.sum(), np.where(blade.any(0))[0].min(), np.where(blade.any(0))[0].max(), np.where(blade.any(1))[0].min(), np.where(blade.any(1))[0].max()), flush=True)
# masks
rd = lambda f: cv2.imread(L0 + f, 0) > 127; near0, stand0, front0 = rd("near.png"), rd("stand.png"), rd("front.png"); frow = np.load(L0 + "foot_row.npy"); rows = np.arange(PH)[:, None]
# the weapon racks stand at the railing (test t1: left on the far backdrop they tore apart as the camera moved): their cut-out
# from the weapons plate, grown 3 px, joins the standing things, so each column of them is upright at the foot line
# NOT the weapons plate's rack cut-out (racks_rgba.png): this still's racks are other racks, behind the railing. They are cut
# from the still itself: above the railing and beside the building (outside the locked shot's relief), not a man, brown or dark
# against the sky and the peaks, in pieces that reach above row 1250 (lower brown patches are the valley floor, which is far).
b_, g_, r_ = [R[..., i].astype(np.int32) for i in range(3)]; lum_ = 0.114 * b_ + 0.587 * g_ + 0.299 * r_; cand = ~near0 & ~(cv2.dilate(men.astype(np.uint8), el(2)) > 0) & ((r_ - b_ > 6) | (lum_ < 100)); cand[:850] = False
cand = cv2.morphologyEx(cand.astype(np.uint8), cv2.MORPH_CLOSE, el(2)); n, cc, st, _ = cv2.connectedComponentsWithStats(cand, 8); racks = np.zeros((PH, PW), bool)
for j in range(1, n):
    if st[j, cv2.CC_STAT_AREA] >= 150 and st[j, cv2.CC_STAT_TOP] < 1250: racks |= cc == j
# draft d1, last frame: the leftmost pole (columns 219-232) runs behind the near man's head; as the camera drifted it showed as
# loose pieces above his head wrap and beside his mask, with specks along his outline. It is taken out (far card filled there).
pole = racks.copy(); pole[:, 250:] = False; racks[:, :250] = False; print("leftmost pole taken out: %d px" % pole.sum(), flush=True)
racks = cv2.dilate(racks.astype(np.uint8), el(2)) > 0; pole = cv2.dilate(pole.astype(np.uint8), el(3)) > 0; print("racks cut from the still: %.2f %% of the frame" % (100 * racks.mean()), flush=True)
stand_e = (stand0 & ~front0) | (front0 & (rows < frow[None, :])) | racks; near_e = near0 | racks; near = near_e | men; stand = stand_e | men
os.makedirs(out, exist_ok=True)
for d in ("plate", "far"): os.makedirs(os.path.join(out, d), exist_ok=True)
wr = lambda f, m: cv2.imwrite(os.path.join(out, f), m.astype(np.uint8) * 255)
# behind: only where floor, railing, racks or wall lie behind a man; against sky and peaks the far card is what is behind him
wr("near.png", near); wr("stand.png", stand); wr("front.png", men); wr("behind.png", (cv2.dilate(men.astype(np.uint8), el(30)) > 0) & near_e)
wr("blade.png", blade); np.save(os.path.join(out, "front_labels.npy"), lab); np.save(os.path.join(out, "foot_row.npy"), frow)
print("men %.2f %% of the still; standing things %.2f %%; relief %.2f %%" % (100 * men.mean(), 100 * stand.mean(), 100 * near.mean()), flush=True)
# the empty terrace toned to the still (one gain per channel, read on the floor away from the men and their shadows)
b = lambda im: cv2.GaussianBlur(lin(im.astype(np.float32) / 255), (0, 0), 6); Rb, Eb = b(R), b(E); away = ~(cv2.dilate(men.astype(np.uint8), el(40)) > 0) & near0 & ~stand0 & (np.abs(Rb - Eb).max(2) < 0.08)
gain = np.array([np.median(Rb[..., c][away]) / np.median(Eb[..., c][away]) for c in range(3)], np.float32); Et = (np.clip(srgb(lin(E.astype(np.float32) / 255) * gain), 0, 1) * 255).round().astype(np.uint8)
print("empty terrace toned to the still: gains B G R %.3f %.3f %.3f (read on %.1f %% of the frame)" % (*gain, 100 * away.mean()), flush=True)
cv2.imwrite(os.path.join(out, "clean_z1.jpg"), Et, [cv2.IMWRITE_JPEG_QUALITY, 97])
# what the drifting camera uncovers behind a man (test t1: the empty terrace there gave bright slivers between two men, and the
# far card showed the man himself again as a dark line): the still with every man filled from the nearest pixel that is NOT
# his own, 2 px clear of his outline, so beside another man it is that man's cloth and beside the floor it is the floor
# with its shadows. The same picture is the far card.
def behind_fill(img):
    o = img.copy()
    for i in range(1, 9):
        m = cv2.dilate((lab == i).astype(np.uint8), el(2)); mm = m > 0; o[mm] = cv2.inpaint(img, m, 7, cv2.INPAINT_TELEA)[mm]      # grown inward from his outline (a pole or a rail carries on behind him); the nearest-pixel fill left wedges
    return o
Rf = behind_fill(R); cv2.imwrite(os.path.join(out, "plate_behind.jpg"), Rf, [cv2.IMWRITE_JPEG_QUALITY, 97])
# the still at the set's size; the men softened to the video men's edge sharpness
A8 = up(R)
if MB > 0:
    mf = cv2.GaussianBlur(up((cv2.dilate(men.astype(np.uint8), el(2)) * 255), cv2.INTER_LINEAR).astype(np.float32) / 255, (0, 0), 2.0)[..., None]; Af = A8.astype(np.float32); A8 = np.clip(Af * (1 - mf) + cv2.GaussianBlur(Af, (0, 0), MB) * mf, 0, 255).round().astype(np.uint8)
    print("men softened by sigma %.2f px at %d wide" % (MB, W), flush=True)
# his shadow on the stone exactly as baked into the locked shot's plate (plate_y2.py)
pl = cv2.imread(L0 + "plate/p_0001.jpg"); b3 = lambda im: lin(cv2.GaussianBlur(im, (0, 0), 3).astype(np.float32) / 255).mean(2)
rr = np.clip(b3(pl) / np.maximum(b3(up(P0)), 1e-4), 0.03, 1.0); win = np.zeros((H, W), np.float32); win[2850:3760, 300:1640] = 1; win = cv2.GaussianBlur(win, (0, 0), 25); rr = 1 - (1 - rr) * win
print("his baked shadow: darkest %.3f; under 0.9 on %.2f %% of the frame" % (float(rr.min()), 100 * float((rr < 0.9).mean())), flush=True)
p8 = (np.clip(srgb(lin(A8.astype(np.float32) / 255) * rr[..., None]), 0, 1) * 255).round().astype(np.uint8)
cv2.imwrite(os.path.join(out, "plate_one.jpg"), p8, [cv2.IMWRITE_JPEG_QUALITY, 97]); # the far card: sky and peaks only. The racks stand in the relief now, so their picture is taken OUT of the far card (test t1:
# a second, displaced set of racks showed beside the real ones), filled from the nearest sky or peak pixel 2 px clear of them.
mr = cv2.dilate((racks | men | pole).astype(np.uint8), el(4)); Rfar = cv2.inpaint(R, mr, 7, cv2.INPAINT_TELEA)
cv2.imwrite(os.path.join(out, "far_one.jpg"), up(Rfar), [cv2.IMWRITE_JPEG_QUALITY, 97])
for n in range(1, NF + 1):
    for d, f, o in (("plate", "p_%04d.jpg" % n, "plate_one.jpg"), ("far", "c_%04d.jpg" % n, "far_one.jpg")):
        q = os.path.join(out, d, f)
        if os.path.lexists(q): os.remove(q)
        os.symlink(os.path.join(out, o), q)
if sheet:
    pal = np.array([(0, 0, 0)] + list(COL.values()), np.uint8); ov = R.copy(); ov[men] = (0.5 * R[men] + 0.5 * pal[lab][men]).astype(np.uint8); ov[blade > 0] = (0, 0, 255); o2 = R.copy(); o2[stand_e] = (0.5 * o2[stand_e] + (0, 110, 0)).astype(np.uint8); o2[~near] = (0.5 * o2[~near] + (110, 0, 0)).astype(np.uint8)
    for xx in range(0, PW, 4): cv2.circle(o2, (xx, int(frow[xx])), 1, (0, 0, 255), -1)
    cv2.imwrite(sheet, cv2.resize(np.hstack([ov, o2, cv2.resize(p8, (PW, PH), interpolation=cv2.INTER_AREA)])[700:], None, fx=0.42, fy=0.42, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 88])
