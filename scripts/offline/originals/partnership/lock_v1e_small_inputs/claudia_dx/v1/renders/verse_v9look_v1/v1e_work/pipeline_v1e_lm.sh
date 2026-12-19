#!/bin/bash
# v1e full verse, resumable by stage: just re-run this script (setsid nohup) - finished stages are skipped via .done markers.
# render is single-pass (sf3070, 1911 frames); an interrupted render restarts from sf3070 (chunked resume is not proven bit-identical).
R=/workspace/partnership/second_half/claudia_dx/v1; D=$R/renders/verse_v9look_v1; W=$D/v1e_work; PY=/workspace/venv_comp/bin/python
cd $R; export S07_TAL=$D/s07fix/trench_alpha_S07rt_1280_full.npy BODYPLACE=$D/s07fix/probe_need.json ENC_LOSSLESS=1
STILLS=3172,3268,3276,3446,3453,3645,3653,3657,3661,3764,3868,3876,4230,4238,4245,4392,4612,4620,4682,3522
log(){ echo "[$(date '+%F %T')] $*" >> $W/pipeline_v1e.log; }
if pgrep -f "render_verse_v9look_v1e_lm.py --sf0 3070" > /dev/null; then log "a v1e render is already running - exiting"; exit 1; fi
( while true; do echo "$(date +%T) $(free -m | awk '/Mem:/{print "used",$3,"avail",$7}') $(ps -eo rss,args --sort=-rss | grep -E 'render_verse|ffmpeg' | grep -v grep | awk '{s+=$1} END {print "pipe_rss_mb", int(s/1024)}')" >> $W/mem_v1e.log; sleep 30; done ) & MON=$!
trap "kill $MON 2>/dev/null" EXIT
if [ ! -f $W/render.done ]; then
  log "render start"; T0=$(date +%s)
  $PY render_verse_v9look_v1e_lm.py --sf0 3070 --nf 1911 --out $W/v1e_lossless.mp4 --stills $STILLS --stilldir $W/_stills > $W/render_v1e.log 2>&1; rc=$?
  n=$($PY -c "import json;print(len(json.load(open('$W/v1e_lossless_checks.json'))['per_frame']))" 2>/dev/null)
  log "render rc $rc frames_in_checks $n wall $(( $(date +%s) - T0 )) s"
  [ "$rc" = 0 ] && [ "$n" = 1911 ] && touch $W/render.done || { log "render FAILED"; exit 2; }
fi
if [ ! -f $W/encode.done ]; then
  log "encode start"; T0=$(date +%s)
  ffmpeg -v error -y -i $W/v1e_lossless.mp4 -i $D/verse_v9look_v1.mp4 -map 0:v -map 1:a -vf format=yuv420p -r 24 -c:v libx264 -preset slow -crf 14 -pix_fmt yuv420p -profile:v high -x264-params keyint=24 \
    -color_primaries bt709 -color_trc bt709 -colorspace bt709 -video_track_timescale 12288 -c:a copy -movflags +faststart $D/verse_v9look_v1e.mp4 > $W/encode_v1e.log 2>&1; rc=$?
  log "encode rc $rc wall $(( $(date +%s) - T0 )) s"; [ "$rc" = 0 ] && touch $W/encode.done || { log "encode FAILED"; exit 3; }
fi
if [ ! -f $W/verify.done ]; then
  $PY $W/verify_v1e.py > $W/verify_v1e.log 2>&1; rc=$?; log "verify rc $rc"; [ "$rc" = 0 ] && touch $W/verify.done || { log "verify FAILED"; exit 4; }
  $PY $W/sheets_verse_v1e.py >> $W/verify_v1e.log 2>&1; log "sheet rc $?"
fi
if [ -f $W/v1e_lossless.mp4 ]; then
  ok=$($PY -c "import json;v=json.load(open('$D/VERIFY_v1e.json'));print(int(v['frames']==1911 and v['frames_expected']==1911))")
  if [ "$ok" = 1 ]; then s=$(du -h $W/v1e_lossless.mp4 | cut -f1); rm -f $W/v1e_lossless.mp4; log "deleted v1e_lossless.mp4 ($s) - final verified 1911 frames"; else log "final not 1911 frames - lossless KEPT"; fi
fi
log "PIPELINE DONE"
