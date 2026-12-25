"""Meditate ending build 3, stage 3: encode frames 1-471 once and join them to the LOCKED last shot without re-encoding it.
Frames 472-531 (Y2) are the locked file's own video packets (it has a keyframe on frame 472), copied bit for bit; the audio
is the locked file's own audio stream, copied bit for bit. Encode settings of frames 1-471 = the locked file's (x264 crf 16, slow)."""
import sys, subprocess, numpy as np
FF = '/opt/homebrew/bin/ffmpeg'
W = '/Users/workhard/avt_work/meditate_2026-11-26'; B = W+'/ending_b3'
LOCKED = W+'/renders_perfmatch_2026-12-04/ending_graded_v4_zoomout_continuous.mp4'
out = sys.argv[1]
A = np.load(B+'/work/A_graded.npy', mmap_mode='r'); assert A.shape == (471, 1280, 720, 3)
partA = B+'/work/partA_471.mp4'
p = subprocess.Popen([FF, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', '720x1280', '-r', '24', '-i', '-',
                      '-sws_flags', 'accurate_rnd+full_chroma_int+bicubic', '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-video_track_timescale', '12288', partA], stdin=subprocess.PIPE)
for f in A: p.stdin.write(np.ascontiguousarray(f).tobytes())
p.stdin.close(); assert p.wait() == 0
lst = B+'/work/concat_list.txt'
open(lst, 'w').write(f"file '{partA}'\nfile '{LOCKED}'\ninpoint {471/24:.6f}\n")
subprocess.run([FF, '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-i', LOCKED, '-map', '0:v:0', '-map', '1:a:0',
                '-c', 'copy', '-movflags', '+faststart', out], check=True)
print('wrote', out)
