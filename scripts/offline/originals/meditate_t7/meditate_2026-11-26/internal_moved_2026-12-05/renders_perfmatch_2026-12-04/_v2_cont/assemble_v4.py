import sys,os,subprocess,numpy as np; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from render_ending_v2 import load_vid,END,FPS,Y2_START
from render_move import OUT,HERE,enc
S=np.load(f'{HERE}/shot_v4_grained.npy'); end=load_vid(END); assert len(end)==507
CONT=f'{OUT}/ending_graded_v4_zoomout_continuous.mp4'; SHOT=f'{OUT}/y2_shot_v4_zoomout_2p5s.mp4'
assert not os.path.exists(CONT) and not os.path.exists(SHOT)
sh=lambda *a: subprocess.run(a,check=True)
sh('ffmpeg','-v','error','-y','-i',END,'-vn','-c:a','copy',f'{HERE}/v4_a_orig.aac')
sh('ffmpeg','-v','error','-y','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','1.0','-c:a','aac','-b:a','256k',f'{HERE}/v4_a_sil.aac')
open(f'{HERE}/v4_a_full.aac','wb').write(open(f'{HERE}/v4_a_orig.aac','rb').read()+open(f'{HERE}/v4_a_sil.aac','rb').read())
frames=list(end[:Y2_START])+list(S); assert len(frames)==531
enc(frames,CONT+'.tmp.mp4',audio=f'{HERE}/v4_a_full.aac',t=531/24); os.replace(CONT+'.tmp.mp4',CONT)
# shot alone: slice of the original song audio (19.625-21.125 s) then 1 s of silence
pr=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s','720x1280','-r','24','-i','-','-ss',f'{Y2_START/24:.6f}','-t','1.5','-i',END,
  '-map','0:v','-map','1:a','-af','apad=whole_dur=2.5','-c:v','libx264','-crf','16','-preset','slow','-pix_fmt','yuv420p','-r','24','-c:a','aac','-b:a','192k','-movflags','+faststart','-t','2.5',SHOT+'.tmp.mp4'],stdin=subprocess.PIPE)
for f in S: pr.stdin.write(np.ascontiguousarray(f).tobytes())
pr.stdin.close(); assert pr.wait()==0; os.replace(SHOT+'.tmp.mp4',SHOT)
print('ok')
