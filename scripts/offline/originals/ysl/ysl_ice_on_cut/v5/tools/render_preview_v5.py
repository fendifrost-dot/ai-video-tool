"""Render v5 previews with the album master.
  render_preview_v5.py preview   -> preview_v5.mp4 (whole 47.208 s, clean)
  render_preview_v5.py synccheck -> sync_check_v5.mp4 (17.5 s, labelled, TL clock): part A TL 2.250-5.750 s (c009 Fendi + c010 AI),
                                    then a jump to part B TL 33.250-47.208 s (c027 c028 c030a c030b c033 c034, all Fendi). Song follows each part."""
import json, subprocess, os, sys
V5=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R=json.load(open(V5+'/work/edl_v5_resolved.json')); FPS=24; T0=R['T0']; END=R['segs'][-1]['end']
which=sys.argv[1] if len(sys.argv)>1 else 'preview'
parts,label,out=(([(0,END)],False,V5+'/preview_v5.mp4') if which=='preview' else ([(54,138),(798,END)],True,V5+'/sync_check_v5.mp4'))
font='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
tmp=f'/tmp/ysl_v5_{which}'; os.makedirs(tmp,exist_ok=True); plist=[]
for k,(a,b) in enumerate(parts):
    lst=[]
    for i,s in enumerate(R['segs']):
        st,en=max(s['start'],a),min(s['end'],b)
        if en<=st: continue
        si=s['src_in']+(st-s['start']); n=en-st
        vf=f"trim=start_frame={si}:end_frame={si+n},setpts=PTS-STARTPTS,scale=720:1280,setsar=1"
        if label:
            t,col={'take':(f"REAL TAKE {s['tag']} (Fendi)",'lime'),'pro':(f"PRO LIP-SYNC {s['tag']} (AI character)",'cyan')}.get(s['kind'],(f"{s['key']} b-roll (AI)",'white'))
            vf+=(f",drawtext=fontfile={font}:text='{t}':x=14:y=14:fontsize=26:fontcolor={col}:box=1:boxcolor=black@0.55"
                 f",drawtext=fontfile={font}:text='TL %{{eif\\:{st/FPS:.4f}+t\\:d\\:0}}.%{{eif\\:mod(({st}+n)*1000/24\\,1000)\\:d\\:3}}':x=14:y=h-44:fontsize=22:fontcolor=yellow:box=1:boxcolor=black@0.5")
        fn=f'{tmp}/p{k}s{i:03d}.mp4'
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',f"{V5}/media/{s['file']}",'-vf',vf,'-frames:v',str(n),'-r','24','-an','-c:v','libx264','-crf','18','-preset','medium','-pix_fmt','yuv420p',fn],check=True)
        lst.append(f"file '{fn}'")
    open(f'{tmp}/list{k}.txt','w').write('\n'.join(lst)); pf=f'{tmp}/part{k}.mp4'
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',f'{tmp}/list{k}.txt',
        '-ss',f'{(T0+a)/FPS:.6f}','-t',f'{(b-a)/FPS:.6f}','-i',f'{V5}/media/song_master_24bit.wav',
        '-map','0:v','-map','1:a','-c:v','libx264','-crf','20','-preset','medium','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-ar','48000','-shortest',pf],check=True)
    plist.append(pf)
if len(plist)==1: os.replace(plist[0],out)
else:
    ins=sum([['-i',p] for p in plist],[]); fc=''.join(f'[{i}:v][{i}:a]' for i in range(len(plist)))+f'concat=n={len(plist)}:v=1:a=1[v][a]'
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y',*ins,'-filter_complex',fc,'-map','[v]','-map','[a]','-c:v','libx264','-crf','20','-preset','medium','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k',out],check=True)
subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',out,'-c','copy','-movflags','+faststart',out+'.tmp.mp4'],check=True); os.replace(out+'.tmp.mp4',out)
print(out, subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',out],capture_output=True,text=True).stdout.strip())
