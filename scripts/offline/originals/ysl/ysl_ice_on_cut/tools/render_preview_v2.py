import json, subprocess, os, sys
ROOT='/workspace/ysl_ice_on_cut'; FPS=24
which=sys.argv[1]  # cold|full
out=sys.argv[2]
R=json.load(open(sys.argv[3] if len(sys.argv)>3 else ROOT+'/analysis/edl_v2_resolved.json'))
segs=R[which]; T0f=R['T0_cold'] if which=='cold' else 0
tmp=f'/tmp/ysl_prev_v2_{which}_{os.getpid()}'; os.makedirs(tmp,exist_ok=True)
font='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
lst=[]
for i,s in enumerate(segs):
    n=s['end']-s['start']
    t1=f"{s['key']}  {('SLIP '+format(s.get('shift',0),'+d')+'fr'+(' HOLD' if s['mode']=='hold' else '')) if s['lipsync'] else ('INTRO-SCRAPPED' if s['label'].startswith('INTRO') else ('b-roll' if s['mode']=='free' else 'sync'))}"
    col='red' if s['lipsync'] else 'white'
    vf=(f"trim=start_frame={s['src_in']}:end_frame={s['src_out']},setpts=PTS-STARTPTS,scale=360:640,"
        f"drawtext=fontfile={font}:text='{t1}':x=8:y=8:fontsize=16:fontcolor={col}:box=1:boxcolor=black@0.55,"
        f"drawtext=fontfile={font}:text='%{{pts\\:hms}}':x=8:y=h-26:fontsize=13:fontcolor=yellow:box=1:boxcolor=black@0.5")
    fn=f'{tmp}/s{i:03d}.mp4'
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',f"{ROOT}/media/{s['file']}",'-vf',vf,'-frames:v',str(n),'-r','24','-an','-c:v','libx264','-crf','26','-preset','veryfast','-pix_fmt','yuv420p',fn],check=True)
    lst.append(f"file '{fn}'")
open(f'{tmp}/list.txt','w').write('\n'.join(lst))
dur=segs[-1]['end']/FPS
subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',f'{tmp}/list.txt',
    '-ss',f'{T0f/FPS:.6f}','-t',f'{dur:.6f}','-i',f'{ROOT}/media/song_master_24bit.wav',
    '-map','0:v','-map','1:a','-c:v','libx264','-crf','24','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-shortest','-movflags','+faststart',out],check=True)
print(out, subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',out],capture_output=True,text=True).stdout)
