from audit_lib import *
import wave, hashlib
T='test_E4'; f0=2238; n=52
for tag in ('A_approved_grade',):
    mov=f'{T}/E4_performer_untouched_{tag}_1080.mov'
    pcm=subprocess.run(['ffmpeg','-v','error','-i',mov,'-map','0:a','-f','s16le','-'],stdout=subprocess.PIPE).stdout
    w=wave.open('/Volumes/T7/_avt_work/meditate_2026-11-26/MEDITATE_cut_0-158.00.wav'); w.setpos(f0*2000); ref=w.readframes(n*2000)
    print('audio bytes',len(pcm),len(ref),'identical',pcm==ref,hashlib.md5(pcm).hexdigest(),hashlib.md5(ref).hexdigest())
    V=vframes(mov,0,n-1,1080,1920); print('frames',len(V))
    ID=[cv2.imread(f'frames/E4i1080/f_{j+1:04d}.png') for j in range(n)]
    SAMP=list(range(2,n,4)); rows=[]
    for j in SAMP:
        b=find_face(ID[j]); rows.append(measure_vs(V[j],ID[j],inset(b)))
    print(tag,agg(rows))
    for p in (mov,f'{T}/E4_performer_untouched_{tag}_2160_prores4444.mov'):
        print(p,subprocess.run(['ffprobe','-v','error','-show_entries','stream=codec_name,width,height,pix_fmt,nb_frames,bit_rate,sample_rate:format=duration,bit_rate','-of','compact',p],capture_output=True,text=True).stdout)
