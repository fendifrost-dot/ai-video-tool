#!/usr/bin/env python3
"""Chunked parallel runner for render_verse_v9look_p.py: same look, same pixels as the single pass (render_verse_v9look.py).
Pipeline per chunk [a, b): (1) BAKE: one process decodes the chunk's 4K head/body reader frames (incl. W warm-up frames before a) with the exact
single-pass Reader and stores them as lossless 1080p ffv1 (bit-exact round trip); one bake runs at a time, at most --ahead chunks are baked
ahead (bounded temp disk). (2) RENDER: N workers composite chunks from their bakes (tiny decoders instead of two ~2 GB 4K ffmpeg graphs), with a
state-only warm-up of W frames (matte EMAs HAE/BAE, motion-softening SPD, nose trackers; converged to the bit by W=120; mist drift accumulated
with the same float ops from sf3070; RNGs seeded per frame), output lossless x264 (qp 0). (3) concat losslessly + ONE final encode (single-pass
x264 settings + master audio stretch). Per-frame checks merged. Resumable: chunk_XX.mp4.done / bake_XX/bake.done markers, progress.json.
Usage: render_verse_parallel.py --sf0 3070 --nf 1911 --workers auto --out X.mp4   (detach with setsid nohup ... &)"""
import argparse, json, os, subprocess, sys, time, shutil
HERE = os.path.dirname(os.path.abspath(__file__)); SCRIPT = f'{HERE}/render_verse_v9look_p.py'; PY = '/workspace/venv_comp/bin/python'
ROOT = '/workspace/partnership/second_half'; WAV = f'{ROOT}/inputs/audio/PARTNERSHIP - CEASE & DESIST MASTER  - 11.15.26.wav'
ap = argparse.ArgumentParser()
ap.add_argument('--sf0', type=int, default=3070); ap.add_argument('--nf', type=int, default=1911)
ap.add_argument('--workers', default='auto', help='int, or auto = (MemAvailable - 1.5 GB - bake 4.5 GB) / --worker_gb, capped by cores/3')
ap.add_argument('--worker_gb', type=float, default=2.6); ap.add_argument('--warm', type=int, default=300, help='>=300: SPD (max(spd, 0.7*SPD), float32) keeps sub-visible tails for ~290 frames; 300 makes the state bit-identical'); ap.add_argument('--chunk', type=int, default=240, help='target chunk length (frames)')
ap.add_argument('--split', default='', help='explicit chunk starts, e.g. 3070,3200,...'); ap.add_argument('--ahead', type=int, default=None, help='max baked-but-not-started chunks (default = workers)')
ap.add_argument('--out', required=True); ap.add_argument('--stills', default=''); ap.add_argument('--stilldir', default='')
ap.add_argument('--bake', default='seq', choices=['seq', 'chunk'], help='seq = ONE continuous reader pass cut into segments (default); chunk = one bake per chunk'); ap.add_argument('--ahead_frames', type=int, default=480, help='seq bake pauses (SIGSTOP) when this far ahead of the oldest unfinished chunk'); ap.add_argument('--keep', action='store_true'); ap.add_argument('--no_final', action='store_true', help='stop after the lossless concat')
A = ap.parse_args(); A.out = os.path.abspath(A.out); A.stilldir = os.path.abspath(A.stilldir) if A.stilldir else ''
VSF0 = 3070; sf1 = A.sf0 + A.nf
VD_ = f'{HERE}/renders/verse_v9look_v1'
os.environ.setdefault('S07_TAL', f'{VD_}/s07fix/trench_alpha_S07rt_1280_full.npy'); os.environ.setdefault('BODYPLACE', f'{VD_}/s07fix/probe_need.json')   # v1c look
if A.workers == 'auto':
    avail = int(next(l for l in open('/proc/meminfo') if l.startswith('MemAvailable')).split()[1]) / 1e6
    A.workers = max(1, min(int((avail - 1.5 - 4.5) // A.worker_gb), max(1, os.cpu_count() // 3))); print(f'auto workers: MemAvailable {avail:.1f} GB -> {A.workers}', flush=True)
else: A.workers = int(A.workers)
ahead = A.ahead if A.ahead is not None else A.workers
work = A.out.replace('.mp4', '_chunks'); os.makedirs(work, exist_ok=True)
slots = json.load(open(f'{VD_}/slots.json'))['slots']; cuts = [s['sf0'] for s in slots]
if A.split: starts = sorted(int(x) for x in A.split.split(','))
else:   # ~A.chunk frames per chunk; boundaries snapped to a slot cut when one is within 25% of the target
    nch = max(1, round(A.nf / A.chunk)); starts = [A.sf0]
    for i in range(1, nch):
        ideal = A.sf0 + round(i * A.nf / nch); near = [c for c in cuts if abs(c - ideal) <= 0.25 * A.nf / nch and starts[-1] < c < sf1]
        starts.append(min(near, key=lambda c: abs(c - ideal)) if near else ideal)
ch = [(s, (starts[i + 1] if i + 1 < len(starts) else sf1)) for i, s in enumerate(starts)]
print('chunks', ch, 'workers', A.workers, flush=True)
def wof(a): return min(A.warm, a - VSF0)
def cmd_of(i):
    a, b = ch[i]; return [PY, SCRIPT, '--sf0', str(a), '--nf', str(b - a), '--warm', str(wof(a)), '--out', f'{work}/chunk_{i:02d}.mp4', '--stills', A.stills, '--stilldir', A.stilldir]
def cdone(i): return os.path.exists(f'{work}/chunk_{i:02d}.mp4.done')
def bdir(i): return f'{work}/bake_{i:02d}'
def bdone(i): return os.path.exists(f'{bdir(i)}/bake.done')
pending = [i for i in range(len(ch)) if not cdone(i)]; run = {}; bake = None
SEQ = A.bake == 'seq' and pending; SB = f'{work}/bake'
if SEQ:   # one continuous bake from the first unfinished chunk's warm-up start
    i0 = pending[0]; bs0 = ch[i0][0] - wof(ch[i0][0])
    bnds = sorted({ch[i][0] - wof(ch[i][0]) for i in pending} | {ch[i][0] for i in pending} | {bs0})
    segs = [(bnds[j], bnds[j + 1] if j + 1 < len(bnds) else sf1) for j in range(len(bnds))]
    def segs_of(i): a_ = ch[i][0] - wof(ch[i][0]); return [sg for sg in segs if sg[1] > a_ and sg[0] < ch[i][1]]
    def bdone(i): return all(os.path.exists(f'{SB}/seg_{sg[0]}.done') for sg in segs_of(i))
    def bdir(i):
        d_ = f'{work}/bake_{i:02d}'; os.makedirs(d_, exist_ok=True)
        for k_ in ('head', 'body_v2'): open(f'{d_}/{k_}.txt', 'w').write(''.join(f"file '{SB}/seg_{sg[0]}_{k_}.mkv'\n" for sg in segs_of(i)))
        json.dump(dict(sf_start=segs_of(i)[0][0], n=segs_of(i)[-1][1] - segs_of(i)[0][0]), open(f'{d_}/bake.json', 'w')); return d_
    if os.path.exists(SB): shutil.rmtree(SB)
    os.makedirs(SB)
    bproc = subprocess.Popen([PY, SCRIPT, '--sf0', str(ch[i0][0]), '--nf', str(sf1 - ch[i0][0]), '--warm', str(wof(ch[i0][0])), '--out', f'{work}/_bake_unused.mp4'], cwd=HERE,
                             env=dict(os.environ, BAKE_SEQ=SB, BAKE_BOUNDS=','.join(map(str, bnds))), stdout=open(f'{work}/bake_seq.log', 'w'), stderr=subprocess.STDOUT)
    bake_t0 = time.time(); bstopped = False; print('seq bake started, segments', segs, flush=True)
t0 = time.time(); log = json.load(open(f'{work}/chunk_seconds.json')) if os.path.exists(f'{work}/chunk_seconds.json') else {}
def prog(state): json.dump(dict(state=state, chunks=ch, workers=A.workers, done=[i for i in range(len(ch)) if cdone(i)], baked=[i for i in range(len(ch)) if bdone(i)],
                               running=sorted(run), baking=bake[0] if bake else None, chunk_seconds=log, elapsed_s=round(time.time() - t0, 1)), open(f'{work}/progress.json', 'w'), indent=0)
while pending or run:
    if SEQ:   # sequential bake: watch it, pause it when too far ahead (bounded temp disk), drop segments no longer needed
        if bproc.poll() not in (None, 0): print(f'seq bake FAILED rc {bproc.returncode}; see {work}/bake_seq.log', flush=True); sys.exit(1)
        if bproc.poll() is None:
            done_segs = [sg for sg in segs if os.path.exists(f'{SB}/seg_{sg[0]}.done')]; front = done_segs[-1][1] if done_segs else bs0
            oldest = min(ch[i][0] - wof(ch[i][0]) for i in pending) if pending else sf1
            if not bstopped and front - oldest > A.ahead_frames: bproc.send_signal(19); bstopped = True
            elif bstopped and front - oldest <= A.ahead_frames // 2: bproc.send_signal(18); bstopped = False
        need_ = {sg for i in pending for sg in segs_of(i)}
        for sg in segs:
            if sg not in need_ and os.path.exists(f'{SB}/seg_{sg[0]}.done') and not A.keep:
                for k_ in ('head', 'body_v2'):
                    try: os.remove(f'{SB}/seg_{sg[0]}_{k_}.mkv')
                    except FileNotFoundError: pass
    # bake: one at a time, bounded look-ahead
    if not SEQ and bake and bake[1].poll() is not None:
        if bake[1].returncode != 0: print(f'bake {bake[0]} FAILED; see {work}/bake_{bake[0]:02d}.log', flush=True); sys.exit(1)
        print(f'baked chunk {bake[0]} {round(time.time() - bake[2], 1)} s', flush=True); bake = None
    if not SEQ and bake is None:
        nxt = [i for i in pending if i not in run and not bdone(i)]
        if nxt and sum(1 for i in pending if i not in run and bdone(i)) < ahead:
            i = nxt[0]; shutil.rmtree(bdir(i), ignore_errors=True)
            bake = (i, subprocess.Popen(cmd_of(i), cwd=HERE, env=dict(os.environ, BAKE_OUT=bdir(i)), stdout=open(f'{work}/bake_{i:02d}.log', 'w'), stderr=subprocess.STDOUT), time.time())
    # render
    for i in [i for i in pending if i not in run and bdone(i)]:
        if len(run) >= A.workers: break
        env = dict(os.environ, ENC_LOSSLESS='1', ENC_NOAUDIO='1', READER_BAKE=bdir(i))
        run[i] = (subprocess.Popen(cmd_of(i), cwd=HERE, env=env, stdout=open(f'{work}/chunk_{i:02d}.log', 'w'), stderr=subprocess.STDOUT), time.time())
        print(f'start chunk {i} sf{ch[i][0]}-{ch[i][1] - 1} warm {wof(ch[i][0])}', flush=True)
    for i in list(run):
        p, ts = run[i]
        if p.poll() is not None:
            if p.returncode != 0: print(f'chunk {i} FAILED rc {p.returncode}; see {work}/chunk_{i:02d}.log', flush=True); sys.exit(1)
            open(f'{work}/chunk_{i:02d}.mp4.done', 'w').write('ok'); log[str(i)] = round(time.time() - ts, 1); json.dump(log, open(f'{work}/chunk_seconds.json', 'w'))
            print(f'done chunk {i} {log[str(i)]} s', flush=True); del run[i]; pending.remove(i)
            if not A.keep: shutil.rmtree(bdir(i), ignore_errors=True)
    prog('rendering'); time.sleep(3)
prog('merging')
C = None
for i, _ in enumerate(ch):
    c = json.load(open(f'{work}/chunk_{i:02d}_checks.json'))
    if C is None: C = c
    else: C['per_frame'] += c['per_frame']
assert [p['sf'] for p in C['per_frame']] == list(range(A.sf0, sf1)), 'merged checks not contiguous'
C['parallel'] = dict(chunks=ch, workers=A.workers, warm=A.warm, chunk_seconds=log, wall_s_this_run=round(time.time() - t0, 1))
json.dump(C, open(A.out.replace('.mp4', '_checks.json'), 'w'), indent=0)
open(f'{work}/concat.txt', 'w').write(''.join(f"file '{work}/chunk_{i:02d}.mp4'\n" for i, _ in enumerate(ch)))
LL = A.out.replace('.mp4', '_lossless.mp4')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', f'{work}/concat.txt', '-c', 'copy', LL], check=True)
if not A.no_final:
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', LL, '-ss', f'{A.sf0 / 24:.6f}', '-t', f'{A.nf / 24:.6f}', '-i', WAV, '-map', '0:v', '-map', '1:a',
                    '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-x264-params', 'keyint=24',
                    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-movflags', '+faststart', A.out], check=True)
prog('done')
if not A.keep: shutil.rmtree(work)
print('ALL DONE', round(time.time() - t0, 1), 's', flush=True)
