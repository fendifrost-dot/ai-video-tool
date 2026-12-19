import json, subprocess, os, sys
W='/Users/workhard/avt_work/meditate_2026-11-26/renders_reseq_2026-12-05'; X=W+'/plate4k_v1'; S=X+'/seg4k'
pl=json.load(open(W+'/bundle/plan.json')); P=pl['pieces']
def run(c):
    r=subprocess.run(c,capture_output=True,text=True)
    if r.returncode: print('FAIL',' '.join(c)[:300],r.stderr[-800:]); sys.exit(1)
segs=[f"{S}/seg_{q['id']}.mov" for q in P]+[f'{S}/seg_end.mov']
open(X+'/list.txt','w').write(''.join(f"file '{s}'\n" for s in segs))
V=X+'/video_4k_prores422hq.mov'; M=X+'/meditate_reseq_plate4k_v1_2160_prores422hq_master.mov'
PH=X+'/meditate_reseq_plate4k_v1_1080_phone.mp4'; RV=X+'/meditate_reseq_plate4k_v1_1080_review.mp4'
run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',X+'/list.txt','-c','copy',V])
run(['ffmpeg','-v','error','-y','-i',V,'-i',pl['song'],'-map','0:v','-map','1:a','-c:v','copy','-af','apad=whole_dur=159','-c:a','pcm_s16le','-t','159',M]); print('master ok',flush=True)
col=['-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709']
run(['ffmpeg','-v','error','-y','-i',M,'-map','0:v','-map','0:a','-vf','scale=1080:1920:flags=lanczos+accurate_rnd,format=yuv420p','-c:v','libx264','-preset','slow','-crf','13','-profile:v','high']+col+['-c:a','aac','-b:a','320k','-movflags','+faststart',PH]); print('phone ok',flush=True)
# review: single encode from the master, slot labels (fix v2 label track) on top, 2-pass to stay chat-sized
FC="[0:v]scale=1080:1920:flags=lanczos+accurate_rnd[m];[1:v]scale=1080:1920:flags=lanczos[l];[m][l]overlay=0:0:format=auto,format=yuv420p[v]"
base=['ffmpeg','-v','error','-y','-i',M,'-i',W+'/fix_v2/labels.mov','-filter_complex',FC,'-map','[v]','-c:v','libx264','-preset','slow','-b:v','2300k','-maxrate','4000k','-bufsize','8000k','-profile:v','high']+col
run(base+['-pass','1','-passlogfile',X+'/x264rv','-an','-f','mp4','/dev/null'])
run(base+['-pass','2','-passlogfile',X+'/x264rv','-map','0:a','-c:a','aac','-b:a','160k','-movflags','+faststart',RV]); print('review ok',flush=True)
