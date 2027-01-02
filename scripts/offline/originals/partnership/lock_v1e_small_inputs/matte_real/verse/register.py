# frame-register each chunk to the take's file-frame index (via the full-file 540p proxy), then audio-check vs the song (sync.py/fine.py onset method)
import subprocess, numpy as np, json
from scipy.signal import stft
S = '../src_verse'; PROX = '../../inputs/silhouette_proxy_540p.mp4'
def frames(path, start=0, n=None):
    vf = f"select=gte(n\\,{start}),scale=160:90,format=gray"
    cmd = ['ffmpeg', '-v', 'error', '-i', path, '-vf', vf, '-vsync', '0'] + (['-frames:v', str(n)] if n else []) + ['-f', 'rawvideo', '-']
    return np.frombuffer(subprocess.run(cmd, capture_output=True).stdout, np.uint8).reshape(-1, 90, 160).astype(np.float32)
prox = frames(PROX); print('proxy', len(prox))
CH = {'head_c1_file242.0': (242.0, -116.194), 'head_c2_file268.0': (268.0, -116.194), 'body_c1_file054.0': (54.0, 71.316), 'body_c2_file080.0': (80.0, 71.316)}
sr = 11025; hop = 32; fr = sr / hop
def env(x):
    f, t, Z = stft(x, sr, nperseg=512, noverlap=512 - hop); Sx = np.log1p(np.abs(Z) * 100); fl = np.maximum(np.diff(Sx, axis=1), 0).sum(0)
    return fl - np.convolve(fl, np.ones(301) / 301, 'same')
song = np.fromfile('../sync/song.f32', np.float32); es = env(song)
out = {}
for name, (ss, off) in CH.items():
    p = f'{S}/{name}.mov'; c = frames(p); n = len(c)
    res = {}
    for tag, i0 in [('start', 0), ('end', n - 48)]:
        seg = c[i0:i0 + 48]; base = int(round(ss * 24)) + i0
        best = sorted((float(np.mean((prox[k:k + 48] - seg) ** 2)), k) for k in range(base - 96, base + 96))
        res[tag] = dict(chunk_frame=i0, file_frame=best[0][1] - 0, mse=round(best[0][0], 2), next_mse=round(best[1][0], 2))
    f0 = res['start']['file_frame']; f0e = res['end']['file_frame'] - (n - 48)
    # audio: chunk audio vs song, expected song t = file t + off, file t = f0/24 + chunk t
    a = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-map', '0:a:0', '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True).stdout
    a = np.frombuffer(a, np.float32); ea = env(a); seg = ea[int(1 * fr):int((len(a) / sr - 1) * fr)]
    rr = []
    for d in np.arange(-0.15, 0.15, 1 / fr):
        s0 = int(round((f0 / 24 + 1 + off + d) * fr)); rr.append((np.corrcoef(seg, es[s0:s0 + len(seg)])[0, 1], d))
    r, d = max(rr)
    out[name] = dict(frames=n, chunk_frame0_file_frame=f0, chunk_frame0_file_s=round(f0 / 24, 4), requested_ss=ss, end_check_file_frame0=f0e, no_drop=f0 == f0e,
                     video_mse_start=res['start']['mse'], video_mse_next=res['start']['next_mse'],
                     audio_offset_song_minus_file_s=round(off + d, 4), audio_residual_vs_note_s=round(d, 4), audio_residual_frames=round(d * 24, 2), audio_r=round(float(r), 3),
                     song_frame_of_chunk_frame0=round(f0 + off * 24, 2), covers_song=[round(f0 / 24 + off, 3), round((f0 + n - 1) / 24 + off, 3)])
    print(name, out[name], flush=True)
json.dump(out, open('register.json', 'w'), indent=1)
