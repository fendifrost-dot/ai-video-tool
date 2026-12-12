"""Meditate ending build 3, stage 3: encode frames 1-471 once and join them to the LOCKED last shot without re-encoding it.
Frames 472-531 (Y2) are the locked file's own video packets (it has a keyframe on frame 472), copied bit for bit; the audio
is the locked file's own audio stream, copied bit for bit. Encode settings of frames 1-471 = the locked file's (x264 crf 16, slow)."""
# Ported from originals/meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/ending_b3/build_b3_encode.py
# Usage: python build_b3_encode.py --shot examples/build_b3_encode.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
shot, _args = settings.load("meditate_ending", "build_b3_encode")
MS, S = shot.method, shot.free
import sys, os, subprocess, numpy as np
FF = settings.ffmpeg()
LOCKED = str(shot.path('locked_video'))
out = str(shot.out('out_video')); FPS = MS['fps']; SPLIT = S['locked_from_frame'] - 1
A = np.load(str(shot.path('graded_npy')), mmap_mode='r'); assert A.shape == (SPLIT, 1280, 720, 3), A.shape
partA = out + '.partA.mp4'
if os.path.exists(partA) or os.path.exists(out + '.concat.txt'): raise SystemExit('part or list file exists, not overwriting')
p = subprocess.Popen([FF, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', '720x1280', '-r', str(FPS), '-i', '-',
                      '-sws_flags', MS['sws_flags'], '-c:v', 'libx264', '-crf', str(MS['crf']), '-preset', MS['preset'], '-pix_fmt', 'yuv420p', '-video_track_timescale', str(MS['timescale']), partA], stdin=subprocess.PIPE)
for f in A: p.stdin.write(np.ascontiguousarray(f).tobytes())
p.stdin.close(); assert p.wait() == 0
lst = out + '.concat.txt'
open(lst, 'w').write(f"file '{partA}'\nfile '{LOCKED}'\ninpoint {SPLIT/FPS:.6f}\n")
subprocess.run([FF, '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-i', LOCKED, '-map', '0:v:0', '-map', '1:a:0',
                '-c', 'copy', '-movflags', '+faststart', out], check=True)
print('wrote', out)
