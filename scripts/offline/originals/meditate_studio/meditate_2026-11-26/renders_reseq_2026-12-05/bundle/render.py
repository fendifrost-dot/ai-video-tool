#!/usr/bin/env python3
"""Meditate re-sequence previz (map v5), 720x1280 24 fps. ffmpeg only. One pass.
Rap slots: his real takes (built 6547 terrace comps or raw 4K camera files), native-resolution crop/zoom <=2.2x, no AI.
Fight slots: existing made/found clips re-ordered in story order; not-made beats are cards. Ending = locked v4 file (read only)."""
import json, subprocess, os, sys
W='/Users/workhard/avt_work/meditate_2026-11-26/renders_reseq_2026-12-05'
B=W+'/bundle'; S=W+'/seg'; os.makedirs(S,exist_ok=True)
pl=json.load(open(B+'/plan.json'))
ENC=['-an','-c:v','libx264','-preset','fast','-crf','16','-pix_fmt','yuv420p','-r','24','-g','48','-video_track_timescale','24000']
def run(cmd):
    p=subprocess.run(cmd,capture_output=True,text=True)
    if p.returncode: print('FAIL',' '.join(cmd)[:400],p.stderr[-800:]); sys.exit(1)
def nframes(f):
    return int(subprocess.run(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=nb_read_frames','-of','csv=p=0',f],capture_output=True,text=True).stdout.strip())
segs=[]
for q in pl['pieces']:
    out=f"{S}/seg_{q['id']}.mp4"; N=q['n']; lab=f"{B}/png/label_{q['id']}.png"
    pad='fps=24,tpad=stop_mode=clone:stop_duration=3'
    if q['t']=='cam':
        zs,zr,ze,A=q['zs'],q['zr'],q['ze'],q['A']; f='(t*24)'
        if A: Z=f"if(lt({f},{A}),{zs}+({zr}-{zs})*(1-pow(1-{f}/{A},3)),{zr}+({ze}-{zr})*({f}-{A})/{max(1,N-A)})"; X=f"clip({q['fx']}*in_w-{q['hx']}*720+({q['D']})*pow(1-min({f}/{A},1),3),0,in_w-720)"
        else: Z=f"{zr}+({ze}-{zr})*{f}/{N}"; X=f"clip({q['fx']}*in_w-{q['hx']}*720,0,in_w-720)"
        Y=f"clip({q['fy']}*in_h-0.36*1280,0,in_h-1280)"
        vf=f"[0:v]scale=w='2*trunc(360*({Z})+0.5)':h='2*trunc(640*({Z})+0.5)':eval=frame:flags=bicubic,crop=720:1280:x='{X}':y='{Y}',setsar=1,{pad}[v];[v][1:v]overlay=0:0[o]"
        cmd=['ffmpeg','-v','error','-y','-hwaccel','videotoolbox','-ss',f"{q['ss']:.5f}",'-i',q['src'],'-loop','1','-i',lab,'-filter_complex',vf,'-map','[o]','-frames:v',str(N)]+ENC+[out]
    elif q['t'] in ('clip','locked'):
        ss=q.get('ss',0.0)
        vf=f"[0:v]scale=720:1280:flags=bicubic,setsar=1,{pad}[v];[v][1:v]overlay=0:0[o]"
        cmd=['ffmpeg','-v','error','-y','-ss',f'{ss:.5f}','-i',q['src'],'-loop','1','-i',lab,'-filter_complex',vf,'-map','[o]','-frames:v',str(N)]+ENC+[out]
    else:
        vf="[0:v]scale=720:1280,setsar=1,format=yuv420p[v];[v][1:v]overlay=0:0[o]"
        cmd=['ffmpeg','-v','error','-y','-loop','1','-r','24','-i',f"{B}/png/card_{q['id']}.png",'-loop','1','-i',lab,'-filter_complex',vf,'-map','[o]','-frames:v',str(N)]+ENC+[out]
    run(cmd); k=nframes(out); assert k==N,(q['id'],k,N); segs.append(out); print(q['id'],q['slot'],q['t'],N,'ok',flush=True)
out=f'{S}/seg_end.mp4'
run(['ffmpeg','-v','error','-y','-i',pl['ending'],'-vf','setsar=1,fps=24','-frames:v',str(pl['ending_n'])]+ENC+[out]); assert nframes(out)==531; segs.append(out)
open(S+'/list.txt','w').write(''.join(f"file '{s}'\n" for s in segs))
V=W+'/reseq_video_only.mp4'
run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',S+'/list.txt','-c','copy',V])
REV=W+'/meditate_reseq_previz_mapv5_720p.mp4'; MOV=W+'/meditate_reseq_previz_mapv5_720p_pcm_master.mov'
run(['ffmpeg','-v','error','-y','-i',V,'-i',pl['song'],'-filter_complex','[1:a]apad=whole_dur=159[a]','-map','0:v','-map','[a]','-c:v','libx264','-crf','21','-preset','medium','-pix_fmt','yuv420p','-c:a','aac','-b:a','256k','-t','159','-movflags','+faststart',REV])
run(['ffmpeg','-v','error','-y','-i',V,'-i',pl['song'],'-filter_complex','[1:a]apad=whole_dur=159[a]','-map','0:v','-map','[a]','-c:v','copy','-c:a','pcm_s16le','-t','159',MOV])
print('DONE',nframes(V),nframes(REV))
