#!/usr/bin/env python3
"""Y2 recipe D + v3 grade (no scale change). New files only."""
import sys, os, subprocess, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cv2, numpy as np
from pgrade2 import V2, sky_raw, stable_sky, stable_alpha, grade_pre, temporal_plate, H, W, sm
from render_ending_v2 import load_vid, sky_grain, finish_ungrained, N, END, COMP, GRAINED, FGDIR, OUTDIR, WORK, FACE, Y2_START, N_END, N_Y2, FPS
V2CONT = f"{OUTDIR}/ending_graded_v2_continuous.mp4"
OUT = f"{OUTDIR}/ending_graded_v3b_continuous.mp4"
SHOT = f"{OUTDIR}/y2_shot_v3b_1p5s.mp4"
AMP = 0.18          # same grain amp as version D
FG_GAIN_RGB = (1.18, 1.19, 1.03); BELOW_GAIN_RGB = (0.95, 0.96, 0.94); BP = 8.0
TARGET = dict(face_rgb=(77, 56, 36), darkest5=4, floor=178)

def face_matte(img, A):
    """skin key inside his real alpha, head rows only (top 22% of his silhouette), 1 px choked, 1 px feather"""
    a = A[..., 0] > 0.5
    ys = np.where(a.any(1))[0]; y0, y1 = ys.min(), ys.max(); hp = y1 - y0
    head = np.zeros((H, W), bool); head[y0:y0 + int(0.22 * hp)] = True
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV); h = hsv[..., 0].astype(np.float32); s = hsv[..., 1].astype(np.float32); v = hsv[..., 2].astype(np.float32)
    skin = (((h <= 24) | (h >= 168)) & (s > 36) & (s < 215) & (v > 28)).astype(np.uint8)
    m = skin & head & (cv2.erode(a.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    return cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.0)[..., None], (y0, y1)

def v3(pre, fm, sky):
    out = pre.copy()
    gbgr = np.array([FG_GAIN_RGB[2], FG_GAIN_RGB[1], FG_GAIN_RGB[0]], np.float32)
    out = out * (1 + (gbgr - 1) * fm)
    x = np.clip((out - BP) * 255.0 / (255.0 - BP), 0, None)
    x = x * np.array([BELOW_GAIN_RGB[2], BELOW_GAIN_RGB[1], BELOW_GAIN_RGB[0]], np.float32)
    m = (1 - sky) * (1 - fm)                      # same stable sky matte, inverted; the face matte keeps its own gain only
    return out * (1 - m) + x * m

def measures(img, alpha8, sky, fm):
    """img BGR u8 720p. alpha8 his real alpha u8, sky (H,W,1) stable sky matte, fm face matte"""
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    f = fm[..., 0] > 0.5
    face = img[f][:, ::-1].mean(0) if f.sum() > 50 else np.full(3, np.nan)
    k = int(0.05 * g.size); darkest = float(np.sort(g.ravel())[:k].mean())
    p1 = float(np.percentile(g, 1))
    a = alpha8 > 127
    far = cv2.dilate(a.astype(np.uint8), np.ones((31, 31), np.uint8)) > 0
    yy = np.arange(H)[:, None] * np.ones((1, W))
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    stone = (yy > 0.62 * H) & (hsv[..., 1] < 70) & (hsv[..., 2] > 110) & ~far          # lit stone, as in the earlier recipe
    floor_lit = float(g[stone].mean())
    floor_low = float(g[(yy > 0.80 * H) & ~far & (g > 60)].mean())                     # bottom 20% of the frame excluding bodies, him
    s = sky[..., 0] > 0.95
    skym = img[s].astype(np.float32).mean(0)[::-1]
    ys_ = np.where(a.any(1))[0]; y0_ = ys_.min(); hp_ = ys_.max() - y0_; hh_ = int(0.22 * hp_)
    hd = np.zeros((H, W), bool); hd[y0_:y0_ + hh_] = cv2.erode(a.astype(np.uint8), np.ones((5, 5), np.uint8))[y0_:y0_ + hh_] > 0
    cols = np.where(hd)[1]; cx_ = int(cols.mean()); wd_ = int(np.ptp(cols))
    bx = np.zeros((H, W), bool); bx[y0_ + int(0.30 * hh_):y0_ + int(0.95 * hh_), cx_ - int(0.25 * wd_):cx_ + int(0.25 * wd_)] = True; bx &= hd
    head_rgb = img[hd][:, ::-1].mean(0); box_rgb = img[bx][:, ::-1].mean(0)
    return dict(face_box_rgb=box_rgb.round(1).tolist(), head_silhouette_rgb=head_rgb.round(1).tolist(), face_skinkey_rgb=face.round(1).tolist(), darkest5_mean_gray=round(darkest, 2), p1_gray=round(p1, 1),
                floor_lit_stone_gray=round(floor_lit, 1), floor_bottom20_gray=round(floor_low, 1),
                sky_rgb=skym.round(1).tolist(), sky_px=int(s.sum()))

def ring(img, a8):
    b = (a8 > 127).astype(np.uint8); dist = cv2.distanceTransform(1 - b, cv2.DIST_L2, 3)
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    keep = np.ones((H, W), bool); keep[:int(0.45 * H)] = False
    near = (dist > 2) & (dist <= 5); far = (dist > 10) & (dist <= 16)
    return float(g[near & keep].mean() / g[far & keep].mean())

def flicker(frames, m, sig=1.5):
    g = np.stack([cv2.GaussianBlur(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), sig) for f in frames])
    s = g[:, m]
    d1 = float(np.abs(s[1:] - s[:-1]).mean()); d2 = float(np.abs(s[2:] - 2 * s[1:-1] + s[:-2]).mean())
    return round(d1, 4), round(d2, 4), round(float(s.mean(1).std()), 4)

def main():
    ending = load_vid(END); assert len(ending) == N_END
    y2_u = load_vid(COMP, size=(W, H))
    alpha = []
    for i in range(1, N_Y2 + 1):
        fg = cv2.imread(f"{FGDIR}/f_{i:04d}.png", cv2.IMREAD_UNCHANGED)
        a = cv2.resize(fg[:, :, 3], (W, H), interpolation=cv2.INTER_AREA)
        alpha.append((a / 257.0).round().astype(np.uint8) if a.dtype == np.uint16 else a)
    SKY = stable_sky([sky_raw(f) for f in y2_u], static=True)
    A = stable_alpha([None] * N_Y2, real=alpha)
    PLATE = temporal_plate(y2_u)
    FM = [face_matte(y2_u[i], A[i])[0] for i in range(N_Y2)]
    graded = []; dref = []
    for i in range(N_Y2):
        pre = grade_pre(y2_u[i], A[i], SKY[i], face_gain=FACE, plate=PLATE[i])
        dref.append(finish_ungrained(pre, seed=1000 + i, amp=AMP))                  # recipe D, re-created (check vs v2 file)
        graded.append(finish_ungrained(v3(pre, FM[i], SKY[i]), seed=1000 + i, amp=AMP))
    # --- is the re-created D the same as the delivered D (v2 continuous)?
    v2c = load_vid(V2CONT)
    d_vs = float(np.mean([np.abs(v2c[Y2_START + i].astype(np.float32) - dref[i].astype(np.float32)).mean() for i in range(0, N_Y2, 5)]))
    print("recreated D vs delivered v2 continuous Y2 frames, mean abs:", round(d_vs, 4), flush=True)
    # --- write the continuous ending (original audio copied, not re-encoded)
    raw = f"{WORK}/ending_v3b.raw.mp4"
    pr = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                           "-i", END, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-pix_fmt", "yuv420p", "-r", str(FPS),
                           "-c:a", "copy", "-movflags", "+faststart", raw], stdin=subprocess.PIPE)
    for i in range(Y2_START): pr.stdin.write(ending[i].tobytes())
    for i in range(N_Y2): pr.stdin.write(graded[i].tobytes())
    pr.stdin.close(); assert pr.wait() == 0
    assert not os.path.exists(OUT); os.replace(raw, OUT)
    # --- the 1.5 s shot alone, with its slice of the original audio
    t0 = Y2_START / FPS
    raws = f"{WORK}/shot_v3b.raw.mp4"
    pr = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                           "-ss", f"{t0:.6f}", "-t", "1.5", "-i", END, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-pix_fmt", "yuv420p", "-r", str(FPS),
                           "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", raws], stdin=subprocess.PIPE)
    for g in graded: pr.stdin.write(g.tobytes())
    pr.stdin.close(); assert pr.wait() == 0
    assert not os.path.exists(SHOT); os.replace(raws, SHOT)
    print("wrote", OUT, SHOT, flush=True)

    # --- checks on the DELIVERED (encoded) files
    out_fr = load_vid(OUT); assert len(out_fr) == N_END
    gen_same = float(np.mean([np.abs(out_fr[i].astype(np.float32) - v2c[i].astype(np.float32)).mean() for i in range(0, Y2_START, 10)]))
    gen_max = float(max(np.abs(out_fr[i].astype(np.float32) - v2c[i].astype(np.float32)).max() for i in range(0, Y2_START, 40)))
    gen_vs_src = float(np.mean([np.abs(out_fr[i].astype(np.float32) - ending[i].astype(np.float32)).mean() for i in range(0, Y2_START, 10)]))
    print("frames 1-471: v3 vs v2 continuous mean abs", round(gen_same, 4), "max", gen_max, "| v3 vs source ending", round(gen_vs_src, 3), flush=True)
    res = dict(frames1_471_v3_vs_v2_continuous_mean_abs=gen_same, frames1_471_v3_vs_v2_max=gen_max, frames1_471_v3_vs_source_ending_mean_abs=gen_vs_src, recreated_D_vs_delivered_D=d_vs)
    mid = 18
    mD = measures(v2c[Y2_START + mid], alpha[mid], SKY[mid], FM[mid]); m3 = measures(out_fr[Y2_START + mid], alpha[mid], SKY[mid], FM[mid])
    res["targets"] = TARGET; res["D_mid"] = mD; res["v3_mid"] = m3
    # averages over every 3rd frame
    def avg(fr):
        L = [measures(fr[i], alpha[i - Y2_START], SKY[i - Y2_START], FM[i - Y2_START]) for i in range(Y2_START, N_END, 3)]
        return {k: (np.mean([x[k] for x in L], 0).round(2).tolist() if isinstance(L[0][k], list) else round(float(np.mean([x[k] for x in L])), 2)) for k in L[0]}
    res["D_avg"] = avg(v2c); res["v3_avg"] = avg(out_fr)
    # sky: stable-matte interior, rows above 0.34H
    sk = np.mean([s[..., 0] for s in SKY], 0)
    interior = cv2.erode((sk > 0.9).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0; interior[int(0.34 * H):] = False
    Dfr = [v2c[Y2_START + i] for i in range(N_Y2)]; Vfr = [out_fr[Y2_START + i] for i in range(N_Y2)]
    res["sky_flicker_(mean|d1|,mean|d2|,std_of_mean)"] = dict(D=flicker(Dfr, interior), v3=flicker(Vfr, interior))
    res["sky_pixel_diff_D_vs_v3_interior_mean_abs"] = float(np.mean([np.abs(Dfr[i].astype(np.float32) - Vfr[i].astype(np.float32))[interior].mean() for i in range(N_Y2)]))
    res["halo_ring_ratio"] = dict(source_comp=round(float(np.mean([ring(y2_u[i], alpha[i]) for i in range(0, 36, 5)])), 3),
                                   D=round(float(np.mean([ring(Dfr[i], alpha[i]) for i in range(0, 36, 5)])), 3),
                                   v3=round(float(np.mean([ring(Vfr[i], alpha[i]) for i in range(0, 36, 5)])), 3))
    # halo detail: mean luma step profile across his edge, distance bands outside (v3 relative to the far ring) per band
    def prof(fr):
        P = {}
        for lo, hi in [(1, 2), (2, 4), (4, 7), (7, 10), (10, 16)]:
            v = []
            for i in range(0, 36, 6):
                b = (alpha[i] > 127).astype(np.uint8); dist = cv2.distanceTransform(1 - b, cv2.DIST_L2, 3)
                g = cv2.cvtColor(fr[i], cv2.COLOR_BGR2GRAY).astype(np.float32); keep = np.ones((H, W), bool); keep[:int(0.45 * H)] = False
                far = (dist > 10) & (dist <= 16) & keep
                v.append(g[(dist > lo) & (dist <= hi) & keep].mean() / g[far].mean())
            P[f"{lo}-{hi}px"] = round(float(np.mean(v)), 3)
        return P
    res["halo_profile_D"] = prof(Dfr); res["halo_profile_v3"] = prof(Vfr)
    json.dump(res, open(f"{WORK}/report_v3b.json", "w"), indent=2)
    print(json.dumps(res, indent=2), flush=True)
    # --- zoomed crops: D | v3 around his head and edge, plus full-frame pair
    a = alpha[mid] > 127; ys, xs = np.where(a); y0, y1, x0, x1 = ys.min() - 20, ys.max() + 10, xs.min() - 20, xs.max() + 20
    c = lambda im: cv2.resize(im[y0:y1, x0:x1], None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    def lab(im, t):
        im = im.copy(); cv2.rectangle(im, (0, 0), (im.shape[1], 30), (0, 0, 0), -1); cv2.putText(im, t, (6, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (255, 255, 255), 2); return im
    cv2.imwrite(f"{OUTDIR}/y2_v3b_vs_D_him_zoom_crop.jpg", np.hstack([lab(c(Dfr[mid]), "D (delivered)"), lab(c(Vfr[mid]), "v3")]), [cv2.IMWRITE_JPEG_QUALITY, 92])
    half = lambda im, t: lab(cv2.resize(im, (540, 960), interpolation=cv2.INTER_AREA), t)
    cv2.imwrite(f"{OUTDIR}/y2_v3b_vs_D_full_frame.jpg", np.hstack([half(ending[Y2_START - 1], "last generated"), half(Dfr[mid], "Y2 D"), half(Vfr[mid], "Y2 v3")]), [cv2.IMWRITE_JPEG_QUALITY, 92])
    # edge crop at 4x (head/shoulder left edge) for halo
    ey0 = ys.min() + 40; ex0 = xs.min() + 10
    e4 = lambda im: cv2.resize(im[ey0:ey0 + 90, ex0:ex0 + 130], None, fx=5, fy=5, interpolation=cv2.INTER_NEAREST)
    cv2.imwrite(f"{OUTDIR}/y2_v3b_vs_D_edge_crop_5x.jpg", np.hstack([e4(Dfr[mid]), e4(Vfr[mid])]), [cv2.IMWRITE_JPEG_QUALITY, 92])
    # audio check
    for tag, src in (("orig", END), ("v3", OUT)):
        subprocess.check_call(["ffmpeg", "-v", "error", "-y", "-i", src, "-vn", "-c:a", "copy", "-map", "0:a", f"{WORK}/audio3b_{tag}.aac"])
        subprocess.check_call(["ffmpeg", "-v", "error", "-y", "-i", src, "-vn", "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", f"{WORK}/audio3b_{tag}.wav"])
    sh = lambda p: subprocess.check_output(["shasum", "-a", "256", p], text=True).split()[0]
    print("aac", sh(f"{WORK}/audio3b_orig.aac"), sh(f"{WORK}/audio3b_v3.aac")); print("wav", sh(f"{WORK}/audio3b_orig.wav"), sh(f"{WORK}/audio3b_v3.wav"))
    print(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,nb_frames", "-of", "default=nw=1", OUT], text=True))
    print(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,nb_frames", "-of", "default=nw=1", SHOT], text=True))
if __name__ == "__main__": main()
