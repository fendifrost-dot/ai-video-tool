#!/bin/bash
# Mux locked v3 audio (identical to WAV trim sha 904abc85...) onto the v4 video, then phone encode.
set -euo pipefail
ROOT=/workspace/hyenas_finish/closeup_v1/full_v4
VID=$ROOT/work/hyenas_full_v4_split3_closeup_30fps_prores422hq_video.mov
V3=/workspace/hyenas_finish/closeup_v1/full_v3/hyenas_full_v3_split3_closeup_30fps_prores422hq.mov
WAV=/workspace/hyenas_finish/in/HYENAS_verse_cut_02.06.21_from_45.849.wav
MASTER=$ROOT/hyenas_full_v4_split3_closeup_30fps_prores422hq.mov
PHONE=$ROOT/hyenas_full_v4_split3_closeup_30fps_phone.mp4
# copy audio from v3 master so PCM is bit-identical
ffmpeg -v error -y -i "$VID" -i "$V3" -map 0:v -map 1:a -c copy -shortest "$MASTER"
echo "muxed $MASTER"
# verify
python3 - <<PY
import subprocess
def pcm(path):
    p=subprocess.run(['ffmpeg','-v','error','-i',path,'-map','0:a','-c:a','pcm_s24le','-f','s24le','-'],stdout=subprocess.PIPE,check=True)
    import hashlib; return hashlib.sha256(p.stdout).hexdigest()
exp='904abc859f9b81c7bd6c4f07b269e721217e3948d1fcb296edd613d17629ef86'
got=pcm("$MASTER")
print('audio_pcm_sha',got,'match',got==exp)
assert got==exp, got
PY
# phone: same recipe as v2/v3 README (H.264 crf 14, AAC 320k)
ffmpeg -v error -y -i "$MASTER" -c:v libx264 -crf 14 -preset slower -pix_fmt yuv420p -c:a aac -b:a 320k -movflags +faststart "$PHONE"
echo "phone $PHONE"
ffprobe -v error -show_entries stream=codec_name,nb_frames,duration,width,height -show_entries format=duration,size -of default=nokey=0:noprint_wrappers=1 "$MASTER"
ffprobe -v error -show_entries stream=codec_name,nb_frames,duration,width,height -show_entries format=duration,size -of default=nokey=0:noprint_wrappers=1 "$PHONE"
