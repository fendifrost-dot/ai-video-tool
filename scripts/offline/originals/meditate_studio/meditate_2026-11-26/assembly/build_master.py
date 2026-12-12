#!/usr/bin/env python3
"""Meditate master, 720x1280, 24 fps (docs/recipes/RECUT_FROM_RAW_RENDERS.md: one encode from the raw renders, a locked shot's
packets copied). Song frames 0-3284 are built from each shot's raw frames or raw render and encoded ONCE (x264 crf 16 slow, the
locked ending's settings); the LOCKED ending (ending_b3_d2.mp4, 531 frames, starts on its own keyframe 0) is joined by packet copy.
Audio: the song wav encoded once, padded with the ending's 1 s of silence (the ending's own audio is the same song at lag 0 and
then silence, measured 5 Dec), so there is no audio join.
Sources per shot, in this order: LOCKED (B6, C1: their locked 4K files, scaled once); the overrides file (a rapping shot named
rap/<TAG>/<TAG>_graded_d1_song_720.mp4 is read from its raw graded PNG frames rap/<TAG>/graded_d1, never from that encode; a
generated clip is decoded by ffmpeg from its raw download at the given second). A shot with no source stops the build, unless
--draft: then it is a plain grey frame with the shot's name (a draft is for checking the build, never for delivery).
usage: build_master.py out.mp4 overrides.json [--draft]"""
import json, subprocess, sys, os, re, hashlib, numpy as np, cv2
FF = '/opt/homebrew/bin/ffmpeg'; W, H = 720, 1280
R = '/Users/workhard/avt_work/meditate_2026-11-26'
SONG = '/Volumes/T7/_avt_work/meditate_2026-11-26/MEDITATE_cut_0-158.00.wav'
END = R + '/ending_b3/out/ending_b3_d2.mp4'; END_SHA = '948591d4dc29d7284c3e84c323949c4d04c1fbb697587f87ba999a408a5dea29'; END_N = 531; A_N = 3285
LOCKED = {'B6': R + '/locked_s05_2026-12-03/s05_terrace_d2.mp4', 'C1': R + '/review_c16_2026-12-03/shot1_terrace_c16.mp4'}
SWS = 'accurate_rnd+full_chroma_int+bicubic'
out = sys.argv[1]; over = json.load(open(sys.argv[2])); draft = '--draft' in sys.argv
rows = json.load(open(R + '/kept_footage/map_v4_rows.json'))
assert hashlib.sha256(open(END, 'rb').read()).hexdigest() == END_SHA, 'the locked ending is not the locked file'
def clip(src, ss, n):
    p = subprocess.run([FF, '-v', 'error', '-ss', f'{ss:.5f}', '-i', src, '-frames:v', str(n), '-vf', f'scale={W}:{H}:flags={SWS},setsar=1',
                        '-r', '24', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], capture_output=True)
    a = np.frombuffer(p.stdout, np.uint8); k = len(a) // (W * H * 3)
    assert k == n, f'{src}: wanted {n} frames from {ss:.3f} s, got {k}'
    return [a[i * W * H * 3:(i + 1) * W * H * 3].reshape(H, W, 3) for i in range(n)]
def frames(d, n):
    fs = sorted(f for f in os.listdir(d) if f.endswith('.png'))
    assert len(fs) >= n, f'{d}: {len(fs)} frames, the slot needs {n}'
    o = []
    for f in fs[:n]:
        im = cv2.imread(os.path.join(d, f), cv2.IMREAD_COLOR); assert im.shape == (H, W, 3), (d, f, im.shape); o.append(im)
    return o, len(fs)
def grey(shot, n):
    f = np.full((H, W, 3), 58, np.uint8); cv2.putText(f, shot, (40, 620), cv2.FONT_HERSHEY_SIMPLEX, 3.0, (230, 230, 230), 5, cv2.LINE_AA)
    cv2.putText(f, 'NOT MADE YET', (40, 690), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (120, 170, 255), 2, cv2.LINE_AA); return [f] * n
plan = []; missing = []
for r in rows:
    f0, f1 = round(r['s'] * 24), round(r['e'] * 24); sh = r['shot']
    if f0 >= A_N: continue
    assert f1 <= A_N, sh
    if sh in LOCKED: plan.append((sh, f0, f1 - f0, 'locked', LOCKED[sh], 0.0))
    elif sh in over:
        src, ss = over[sh][0], float(over[sh][1]); m = re.search(r'/rap/([A-Z0-9]+)/\1_graded_d1_song_720\.mp4$', src)
        if m: plan.append((sh, f0, f1 - f0, 'frames', f'{R}/rap/{m.group(1)}/graded_d1', 0.0))
        else: plan.append((sh, f0, f1 - f0, 'clip', src, ss))
    else: missing.append(sh); plan.append((sh, f0, f1 - f0, 'missing', None, 0.0))
assert plan[0][1] == 0 and all(plan[i][1] + plan[i][2] == plan[i + 1][1] for i in range(len(plan) - 1)) and plan[-1][1] + plan[-1][2] == A_N, 'the map has a gap'
print(f'{len(plan)} shots before the ending; no source for {len(missing)}: {" ".join(missing)}')
if missing and not draft: sys.exit('STOP: shots without a source (use --draft to check the build only)')
work = os.path.splitext(out)[0] + '_work'; os.makedirs(work, exist_ok=True); partA = work + '/partA.mp4'
enc = subprocess.Popen([FF, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', '24', '-i', '-', '-sws_flags', SWS,
                        '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-video_track_timescale', '12288', partA], stdin=subprocess.PIPE)
log = []; total = 0
for sh, f0, n, kind, src, ss in plan:
    extra = None
    if kind == 'missing': fr = grey(sh, n)
    elif kind == 'frames': fr, extra = frames(src, n)
    else: fr = clip(src, ss, n)
    for f in fr: enc.stdin.write(np.ascontiguousarray(f).tobytes())
    total += n; log.append({'shot': sh, 'first_frame': f0, 'frames': n, 'kind': kind, 'source': src, 'source_start_s': ss, 'source_frames': extra})
enc.stdin.close(); assert enc.wait() == 0 and total == A_N
aud = work + '/song_159.m4a'
subprocess.run([FF, '-v', 'error', '-y', '-i', SONG, '-af', 'apad=whole_dur=159.0', '-c:a', 'aac', '-b:a', '256k', aud], check=True)
lst = work + '/concat.txt'; open(lst, 'w').write(f"file '{partA}'\nfile '{END}'\n")
subprocess.run([FF, '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-i', aud, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-movflags', '+faststart', out], check=True)
# proof: the ending inside the master decodes to the same frames as the locked file
def md5v(path, ss, n):
    p = subprocess.run([FF, '-v', 'error', '-ss', f'{ss:.5f}', '-i', path, '-frames:v', str(n), '-map', '0:v:0', '-f', 'framemd5', '-'], capture_output=True, text=True)
    return [l.split(',')[-1].strip() for l in p.stdout.splitlines() if l and not l.startswith('#')]
a, b = md5v(out, A_N / 24, END_N), md5v(END, 0, END_N)
same = sum(x == y for x, y in zip(a, b))
nb = subprocess.run([FF.replace('ffmpeg', 'ffprobe'), '-v', 'error', '-count_frames', '-select_streams', 'v', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', out], capture_output=True, text=True).stdout.strip()
rep = {'out': out, 'frames_in_file': int(nb), 'expected_frames': A_N + END_N, 'ending_frames_identical_to_locked': same, 'ending_frames': END_N, 'draft': draft, 'missing': missing, 'shots': log}
json.dump(rep, open(os.path.splitext(out)[0] + '_report.json', 'w'), indent=1)
print('wrote', out, 'frames', nb, 'of', A_N + END_N, '| ending frames identical to the locked file:', same, 'of', END_N, '| DRAFT' if draft else '')
