"""Render v3 previews with the album master.
  render_preview_v3.py preview  -> preview_v3.mp4 (whole 47.208 s cold open, clean picture)
  render_preview_v3.py synccheck -> sync_check_v3.mp4 (timeline 2.0-19.5 s: c009 c010 c011 c013 c016 c017, labelled)"""
import json, subprocess, os, sys
V3=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); ROOT=os.path.dirname(V3)
R=json.load(open(V3+'/work/edl_v3_resolved.json')); FPS=24; T0=R['T0']
which=sys.argv[1] if len(sys.argv)>1 else 'preview'
a,b,label,out=((0,R['segs'][-1]['end'],False,V3+'/preview_v3.mp4') if which=='preview' else (48,468,True,V3+'/sync_check_v3.mp4'))
font='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
tmp=f'/tmp/ysl_v3_{which}'; os.makedirs(tmp,exist_ok=True); lst=[]
for i,s in enumerate(R['segs']):
    st,en=max(s['start'],a),min(s['end'],b)
    if en<=st: continue
    si=s['src_in']+(st-s['start']); n=en-st
    src=f"{V3}/media/{s['file']}" if s['kind']=='take' else f"{ROOT}/media/{s['file']}"
    vf=f"trim=start_frame={si}:end_frame={si+n},setpts=PTS-STARTPTS,scale=720:1280,setsar=1"
    if label:
        t=(f"REAL TAKE {s['key']}  cam {s['cam_in']:.2f}s" if s['kind']=='take' else f"{s['key']} b-roll (AI)")
        vf+=(f",drawtext=fontfile={font}:text='{t}':x=14:y=14:fontsize=26:fontcolor={'lime' if s['kind']=='take' else 'white'}:box=1:boxcolor=black@0.55"
             f",drawtext=fontfile={font}:text='TL %{{eif\\:{st/FPS:.4f}+t\\:d\\:0}}.%{{eif\\:mod(({st}+n)*1000/24\\,1000)\\:d\\:3}}':x=14:y=h-44:fontsize=22:fontcolor=yellow:box=1:boxcolor=black@0.5")
    fn=f'{tmp}/s{i:03d}.mp4'
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',src,'-vf',vf,'-frames:v',str(n),'-r','24','-an','-c:v','libx264','-crf','18','-preset','medium','-pix_fmt','yuv420p',fn],check=True)
    lst.append(f"file '{fn}'")
open(f'{tmp}/list.txt','w').write('\n'.join(lst))
subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',f'{tmp}/list.txt',
    '-ss',f'{(T0+a)/FPS:.6f}','-t',f'{(b-a)/FPS:.6f}','-i',f'{ROOT}/media/song_master_24bit.wav',
    '-map','0:v','-map','1:a','-c:v','libx264','-crf','20','-preset','medium','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-shortest','-movflags','+faststart',out],check=True)
print(out, subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',out],capture_output=True,text=True).stdout.strip())
