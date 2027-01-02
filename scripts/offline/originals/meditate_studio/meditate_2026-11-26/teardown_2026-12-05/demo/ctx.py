import json,subprocess
R='/Users/workhard/avt_work/meditate_2026-11-26'; pl=json.load(open(R+'/renders_reseq_2026-12-05/bundle/plan.json'))
P={p['id']:p for p in pl['pieces']}
ENC=['-an','-c:v','libx264','-preset','fast','-crf','16','-pix_fmt','yuv420p','-r','24','-g','48','-video_track_timescale','24000']
pad='fps=24,tpad=stop_mode=clone:stop_duration=3'
def run(c): r=subprocess.run(c,capture_output=True,text=True); assert r.returncode==0,r.stderr[-500:]
for i in ('009','012'):
    q=P[i]; run(['ffmpeg','-v','error','-y','-ss',f"{q['ss']:.5f}",'-i',q['src'],'-vf',f'scale=720:1280:flags=bicubic,setsar=1,{pad}','-frames:v',str(q['n'])]+ENC+[f'seg_{i}.mp4'])
q=P['011']; N=q['n']; zs,zr,ze,A=q['zs'],q['zr'],q['ze'],q['A']; f='(t*24)'
Z=f"if(lt({f},{A}),{zs}+({zr}-{zs})*(1-pow(1-{f}/{A},3)),{zr}+({ze}-{zr})*({f}-{A})/{max(1,N-A)})" if A else f"{zr}+({ze}-{zr})*{f}/{N}"
X=f"clip({q['fx']}*in_w-{q['hx']}*720+({q['D']})*pow(1-min({f}/{max(A,1)},1),3),0,in_w-720)"; Y=f"clip({q['fy']}*in_h-0.36*1280,0,in_h-1280)"
run(['ffmpeg','-v','error','-y','-hwaccel','videotoolbox','-ss',f"{q['ss']:.5f}",'-i',q['src'],'-vf',f"scale=w='2*trunc(360*({Z})+0.5)':h='2*trunc(640*({Z})+0.5)':eval=frame:flags=bicubic,crop=720:1280:x='{X}':y='{Y}',setsar=1,{pad}",'-frames:v',str(N)]+ENC+['seg_011.mp4'])
open('list.txt','w').write("file 'seg_009.mp4'\nfile 'seg_C3a_native.mp4'\nfile 'seg_011.mp4'\nfile 'seg_012.mp4'\n")
run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i','list.txt','-c','copy','v.mp4'])
f0=P['009']['f0']; n=P['012']['f0']+P['012']['n']-f0
run(['ffmpeg','-v','error','-y','-i','v.mp4','-ss',f'{f0/24:.6f}','-t',f'{n/24:.6f}','-i',pl['song'],'-map','0:v','-map','1:a','-c:v','libx264','-crf','20','-preset','medium','-pix_fmt','yuv420p','-c:a','aac','-b:a','256k','-shortest','-movflags','+faststart','meditate_C2-C4_demo_native4k_recomp_720p.mp4'])
print(f0,n)
