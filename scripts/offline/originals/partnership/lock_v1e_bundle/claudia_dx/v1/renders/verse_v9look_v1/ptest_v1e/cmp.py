import sys, json, glob, hashlib, subprocess, os
import numpy as np, cv2
T = 'renders/verse_v9look_v1/ptest_v1e'
def md5s(fn): return dict((int(a), b) for a, b in (l.split() for l in open(fn)))
def fmd5(mp4):   # decoded-frame md5s of the video stream (yuv420p as encoded)
    o = subprocess.run(['ffmpeg', '-v', 'error', '-i', mp4, '-map', '0:v', '-f', 'framemd5', '-'], capture_output=True, text=True).stdout
    return [l.split(',')[-1].strip() for l in o.splitlines() if l and not l.startswith('#')]
R = {}
if len(sys.argv) > 1 and sys.argv[1] == 'timing':
    ref = md5s(f'{T}/ref_md5.txt'); bad = []; n = 0
    for fn in sorted(glob.glob(f'{T}/timing/t*.md5')):
        for sf, h in md5s(fn).items(): n += 1; bad += [sf] if ref.get(sf) != h else []
    print('TIMING identity: frames', n, 'mismatch', len(bad), bad[:20]); sys.exit(0)
# 1) look: locked v1e stills (RGB) vs p script per-frame md5
p = md5s(f'{T}/look/p_md5.txt'); lk = []
for sf, h in sorted(p.items()):
    im = cv2.imread(f'{T}/look/v1e_st/full_sf{sf}.png', cv2.IMREAD_UNCHANGED)[..., ::-1]
    lk.append([sf, hashlib.md5(np.ascontiguousarray(im).tobytes()).hexdigest() == h])
R['look_v1e_vs_p'] = dict(frames=len(lk), identical=sum(x[1] for x in lk), per_frame=lk,
    video_framemd5_identical=fmd5(f'{T}/look/v1e.mp4') == fmd5(f'{T}/look/p.mp4'))
# 2) snapshots: state-only pre-pass vs full single pass, bitwise
sn = {}
for f in sorted(glob.glob(f'{T}/states_ref/state_*.npz')):
    a = np.load(f); b = np.load(f.replace('states_ref', 'states_pre'))
    sn[os.path.basename(f)] = all(k in b.files and a[k].dtype == b[k].dtype and np.array_equal(a[k], b[k]) for k in a.files) and set(a.files) == set(b.files)
R['snapshots_pre_vs_ref_bitwise'] = sn
# 3) chunks vs single pass, rgb24 per frame md5, span 3540..3779
ref = md5s(f'{T}/ref_md5.txt'); ch = {}
for fn in glob.glob(f'{T}/chunks/c*.md5'): ch.update(md5s(fn))
span = list(range(3540, 3780)); mism = [sf for sf in span if ch.get(sf) != ref.get(sf)]
R['chunks_vs_single_rgb24'] = dict(span=[3540, 3779], frames=len(span), present=sum(sf in ch for sf in span), mismatched=mism)
# 4) encoded video: concat of chunk mp4s decoded vs single-pass mp4 frames 470..709
cf = []
for s in (3540, 3637, 3653, 3700): cf += fmd5(f'{T}/chunks/c{s}.mp4')
rf = fmd5(f'{T}/ref.mp4')[3540 - 3070:3780 - 3070]
R['chunks_vs_single_encoded_yuv'] = dict(frames=len(cf), ref_frames=len(rf), identical=cf == rf, n_diff=sum(a != b for a, b in zip(cf, rf)))
# 5) naive cold start (no snapshot) would differ? (reported from earlier ptest: 17/120 differ with 300-frame warm-up)
R['PASS'] = (not mism) and R['chunks_vs_single_rgb24']['present'] == 240 and R['chunks_vs_single_encoded_yuv']['identical'] and all(sn.values())
json.dump(R, open(f'{T}/IDENTITY.json', 'w'), indent=1); print(json.dumps({k: (v if k != 'look_v1e_vs_p' else {kk: vv for kk, vv in v.items() if kk != 'per_frame'}) for k, v in R.items()}))
