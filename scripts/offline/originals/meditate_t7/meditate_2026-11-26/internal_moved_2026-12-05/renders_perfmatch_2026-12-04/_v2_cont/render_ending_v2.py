#!/usr/bin/env python3
"""Render the Meditate ending continuously with v2 grade D on Y2 only.
Source: ungrained Y2 comp (comp_d1.mp4, 4K, area-downscaled to 720p) + original ending cut list and audio.
Generated shots are copied pixel-for-pixel then re-encoded (no grade). No float, no push. One grain pass last.
"""
import sys, os, subprocess, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cv2, numpy as np
from pgrade2 import (V2, sky_raw, stable_sky, stable_alpha, grade_pre,
                     temporal_plate, H, W, finish)

N = "/Users/workhard/avt_work/meditate_2026-11-26"
END = f"{N}/review_ending_blend_2026-12-04/ending_v2_generated_freeze_with_song_720p.mp4"
COMP = f"{N}/y2/comp_d1.mp4"          # ungrained 4K Y2
GRAINED = f"{N}/y2/y2_terrace_d1.mp4" # original Y2 (grained), for alignment check
FGDIR = f"{N}/y2/fg4k_d1"
OUTDIR = f"{N}/renders_perfmatch_2026-12-04"
OUT = f"{OUTDIR}/ending_graded_v2_continuous.mp4"
WORK = f"{OUTDIR}/_v2_cont"
os.makedirs(WORK, exist_ok=True)
FACE = 0.95   # Y2 face-gain from the v2 levers (already bright)
Y2_START = 471  # 0-based; clip frames 472-507
N_END = 507
N_Y2 = 36
FPS = 24

def load_vid(path, size=None):
    cap = cv2.VideoCapture(path)
    out = []
    while True:
        ok, f = cap.read()
        if not ok:
            break
        if size is not None and (f.shape[1], f.shape[0]) != size:
            f = cv2.resize(f, size, interpolation=cv2.INTER_AREA)
        out.append(f)
    cap.release()
    return out

def sky_grain(img):
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)[26:128, 36:360].astype(np.float32)
    return float((g - cv2.GaussianBlur(g, (0, 0), 1)).std())

def finish_ungrained(img_f, seed=0, amp=None, L=V2):
    """One global grain pass last. No NLM: the source is the ungrained comp."""
    out = img_f.astype(np.float32)
    a = L["grain_amp"] if amp is None else amp
    rng = np.random.default_rng(seed)
    gg = rng.normal(0, 1, (H, W)).astype(np.float32)
    gg = cv2.GaussianBlur(gg, (0, 0), 0.6)
    gg /= (gg.std() + 1e-8)
    Y = cv2.cvtColor(np.clip(out, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    out = out + (gg * a * (0.6 + 0.8 * Y * (1 - Y) * 2))[..., None]
    return np.clip(np.round(out), 0, 255).astype(np.uint8)

def main():
    print("loading ending and Y2…", flush=True)
    ending = load_vid(END)
    assert len(ending) == N_END, f"ending frames {len(ending)} != {N_END}"
    assert ending[0].shape[1] == W and ending[0].shape[0] == H
    y2_u = load_vid(COMP, size=(W, H))          # ungrained, area-down from 4K (never upscaled)
    y2_g = load_vid(GRAINED, size=(W, H))
    assert len(y2_u) == N_Y2 and len(y2_g) == N_Y2

    # alignment: the ending's last 36 frames should match the original (grained) Y2
    diffs = [float(np.mean(np.abs(ending[Y2_START + i].astype(np.float32) - y2_g[i].astype(np.float32)))) for i in (0, 18, 35)]
    print("alignment ending[471+] vs downscaled y2_terrace_d1 mean-abs:", diffs, flush=True)
    if max(diffs) > 8:
        raise SystemExit(f"Y2 alignment failed, diffs={diffs}")

    # real alpha from 4K fg, area-downscaled
    alpha = []
    for i in range(1, N_Y2 + 1):
        fg = cv2.imread(f"{FGDIR}/f_{i:04d}.png", cv2.IMREAD_UNCHANGED)
        if fg is None or fg.shape[2] < 4:
            raise SystemExit(f"missing alpha in {FGDIR}/f_{i:04d}.png")
        a = cv2.resize(fg[:, :, 3], (W, H), interpolation=cv2.INTER_AREA)
        # 16-bit or 8-bit
        if a.dtype == np.uint16:
            a = (a / 257.0).round().astype(np.uint8)
        alpha.append(a)
    print("alpha loaded", len(alpha), "mean", float(np.mean(alpha[18]) / 255), flush=True)

    print("mattes + temporal plate…", flush=True)
    raws = [sky_raw(f) for f in y2_u]
    pms = [None] * N_Y2
    SKY = stable_sky(raws, static=True)
    A = stable_alpha(pms, real=alpha)
    PLATE = temporal_plate(y2_u)

    # grade (no grain yet) on a mid frame, then set grain amp so sky high-pass lands ~0.32
    pre18 = grade_pre(y2_u[18], A[18], SKY[18], face_gain=FACE, plate=PLATE[18])
    target = 0.32
    # ungrained graded sky grain
    g0 = sky_grain(np.clip(pre18, 0, 255).astype(np.uint8))
    print("ungrained graded sky grain (no grain yet):", round(g0, 3), flush=True)
    amp = 0.10
    # search a little
    best, best_d = amp, 99
    for a in np.linspace(0.04, 0.18, 15):
        g = sky_grain(finish_ungrained(pre18, seed=1018, amp=float(a)))
        d = abs(g - target)
        if d < best_d:
            best, best_d, best_g = float(a), d, g
    amp = best
    print(f"grain amp {amp:.3f} -> sky grain {best_g:.3f} (target {target})", flush=True)

    print("grading 36 Y2 frames…", flush=True)
    graded = []
    for i in range(N_Y2):
        pre = grade_pre(y2_u[i], A[i], SKY[i], face_gain=FACE, plate=PLATE[i])
        graded.append(finish_ungrained(pre, seed=1000 + i, amp=amp))
    print("grade done; writing video + original audio…", flush=True)

    # stills for a sanity check
    cv2.imwrite(f"{WORK}/y2_f18_before_ending.jpg", ending[Y2_START + 18])
    cv2.imwrite(f"{WORK}/y2_f18_ungrained.jpg", y2_u[18])
    cv2.imwrite(f"{WORK}/y2_f18_graded.jpg", graded[18])

    raw_path = f"{WORK}/ending_v2_cont.raw.mp4"
    pr = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y",
         "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
         "-i", END,
         "-map", "0:v", "-map", "1:a",
         "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-pix_fmt", "yuv420p", "-r", str(FPS),
         "-c:a", "copy",
         "-movflags", "+faststart",
         "-shortest",
         raw_path],
        stdin=subprocess.PIPE,
    )
    n = 0
    for i in range(Y2_START):
        pr.stdin.write(ending[i].tobytes()); n += 1
    for i in range(N_Y2):
        pr.stdin.write(graded[i].tobytes()); n += 1
    pr.stdin.close()
    rc = pr.wait()
    if rc != 0:
        raise SystemExit(f"ffmpeg failed {rc}")
    assert n == N_END
    os.replace(raw_path, OUT)
    print("wrote", OUT, n, "frames", n / FPS, "s", flush=True)

    # --- checks ---
    # 1. probe
    probe = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries",
         "format=duration:stream=codec_type,codec_name,width,height,nb_frames,r_frame_rate",
         "-of", "json", OUT], text=True)
    open(f"{WORK}/probe_out.json", "w").write(probe)
    print(probe, flush=True)

    # 2. audio: extract PCM from both, compare
    for tag, src in (("orig", END), ("new", OUT)):
        subprocess.check_call(
            ["ffmpeg", "-v", "error", "-y", "-i", src, "-vn", "-ac", "2", "-ar", "48000",
             "-c:a", "pcm_s16le", f"{WORK}/audio_{tag}.wav"])
    # also extract raw aac to compare bitstream if -c:a copy worked
    for tag, src in (("orig", END), ("new", OUT)):
        subprocess.check_call(
            ["ffmpeg", "-v", "error", "-y", "-i", src, "-vn", "-c:a", "copy", "-map", "0:a",
             f"{WORK}/audio_{tag}.aac"])

    def sha(p):
        return subprocess.check_output(["shasum", "-a", "256", p], text=True).split()[0]

    print("aac sha orig", sha(f"{WORK}/audio_orig.aac"))
    print("aac sha new ", sha(f"{WORK}/audio_new.aac"))
    print("wav sha orig", sha(f"{WORK}/audio_orig.wav"))
    print("wav sha new ", sha(f"{WORK}/audio_new.wav"))

    import wave, struct
    def readwav(p):
        with wave.open(p, "rb") as w:
            nframes = w.getnframes()
            data = np.frombuffer(w.readframes(nframes), dtype=np.int16).astype(np.float32)
            return data, w.getframerate(), w.getnchannels(), nframes
    a, sr, ch, nf = readwav(f"{WORK}/audio_orig.wav")
    b, sr2, ch2, nf2 = readwav(f"{WORK}/audio_new.wav")
    print(f"wav orig samples={len(a)} sr={sr} ch={ch} nframes={nf}")
    print(f"wav new  samples={len(b)} sr={sr2} ch={ch2} nframes={nf2}")
    m = min(len(a), len(b))
    diff = np.abs(a[:m] - b[:m])
    # correlation
    if a[:m].std() > 0 and b[:m].std() > 0:
        corr = float(np.corrcoef(a[:m], b[:m])[0, 1])
    else:
        corr = float("nan")
    print(f"audio compare: n={m} max_abs={diff.max()} mean_abs={diff.mean():.4f} corr={corr:.8f} len_delta={len(b)-len(a)}")

    # 3. video: first 471 frames should be near-identical (re-encode only); last 36 should differ
    out_fr = load_vid(OUT)
    print("out frames", len(out_fr), out_fr[0].shape)
    def mad(i):
        return float(np.mean(np.abs(ending[i].astype(np.float32) - out_fr[i].astype(np.float32))))
    gen_mads = [mad(i) for i in (0, 25, 51, 52, 78, 79, 250, 470)]
    y2_mads = [mad(Y2_START + i) for i in (0, 18, 35)]
    print("re-encode MAD generated frames", {k: round(v, 3) for k, v in zip((0, 25, 51, 52, 78, 79, 250, 470), gen_mads)})
    print("MAD Y2 frames (should be large, grade applied)", {k: round(v, 3) for k, v in zip((471, 489, 506), y2_mads)})
    print("graded Y2 f18 sky grain", round(sky_grain(out_fr[Y2_START + 18]), 3),
          "generated freeze f26 sky grain", round(sky_grain(out_fr[26]), 3))

    meta = dict(
        out=OUT, frames=len(out_fr), duration_s=len(out_fr) / FPS,
        width=W, height=H, face_gain=FACE, grain_amp=amp,
        alignment_ending_vs_y2_terrace=diffs,
        audio_corr=corr, audio_max_abs=float(diff.max()), audio_mean_abs=float(diff.mean()),
        aac_sha_orig=sha(f"{WORK}/audio_orig.aac"), aac_sha_new=sha(f"{WORK}/audio_new.aac"),
        wav_sha_orig=sha(f"{WORK}/audio_orig.wav"), wav_sha_new=sha(f"{WORK}/audio_new.wav"),
        gen_mad=gen_mads, y2_mad=y2_mads,
        graded_shots=["Y2 (clip frames 472-507, 19.63-21.13 s)"],
        untouched=["Z1 generated freeze frames 1-52", "Z2 generated eyes-open frames 53-79",
                   "X1-X7+Y1 generated fight/walk-back frames 80-471"],
    )
    json.dump(meta, open(f"{WORK}/report.json", "w"), indent=2)
    print("OK", json.dumps(meta, indent=2), flush=True)

if __name__ == "__main__":
    main()
