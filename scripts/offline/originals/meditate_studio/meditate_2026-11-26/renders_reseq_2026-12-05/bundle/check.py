#!/usr/bin/env python3
import json, subprocess, hashlib, os
W='/Users/workhard/avt_work/meditate_2026-11-26/renders_reseq_2026-12-05'; C=W+'/chk'; os.makedirs(C+'/sync',exist_ok=True)
pl=json.load(open(W+'/bundle/plan.json'))
REV=W+'/meditate_reseq_previz_mapv5_720p.mp4'; MOV=W+'/meditate_reseq_previz_mapv5_720p_pcm_master.mov'
def out(c): return subprocess.run(c,capture_output=True).stdout
rep={}
def md5pcm(src,extra): return hashlib.md5(out(['ffmpeg','-v','error','-i',src]+extra+['-map','0:a','-f','s16le','-acodec','pcm_s16le','-'])).hexdigest()
rep['song_md5']=md5pcm(pl['song'],[]); rep['master_first158_md5']=md5pcm(MOV,['-t','158'])
rep['song_bit_identical']=rep['song_md5']==rep['master_first158_md5']
tail=out(['ffmpeg','-v','error','-ss','158','-i',MOV,'-map','0:a','-f','s16le','-'])
rep['tail_samples']=len(tail)//4; rep['tail_all_zero']=tail.count(0)==len(tail)
for f in (REV,MOV): rep[os.path.basename(f)+'_frames']=out(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=nb_read_frames','-of','csv=p=0',f]).decode().strip()
y=[float(l) for l in out(['ffprobe','-v','error','-f','lavfi','-i',f'movie={REV},signalstats','-show_entries','frame_tags=lavfi.signalstats.YAVG','-of','csv=p=0']).decode().split() if l]
cuts=set(q['f0'] for q in pl['pieces'])|{3285}
flags=[(i,round(y[i]-y[i-1],1)) for i in range(1,len(y)) if abs(y[i]-y[i-1])>4 and i not in cuts]
rep['luma_frames']=len(y); rep['flicker_flags_noncut_gt4']=flags[:40]; rep['n_flicker_flags']=len(flags)
# sync windows: camera scratch audio at the doc offsets v song
OFF={'6547':18.113,'6548':12.122,'6549':10.166,'6550':12.641}; T='/Volumes/T7/MEDITATE AVT /PERFORMANCE SHOTS'
for t in (30,90,125):
    out(['ffmpeg','-v','error','-y','-ss',str(t),'-t','8','-i',pl['song'],'-ac','1','-ar','8000',f'{C}/sync/song_{t}.wav'])
    for c,o in OFF.items(): out(['ffmpeg','-v','error','-y','-ss',f'{t+o:.3f}','-t','8','-i',f'{T}/IMG_{c}.MOV','-vn','-ac','1','-ar','8000',f'{C}/sync/cam{c}_{t}.wav'])
for t in (60,140): out(['ffmpeg','-v','error','-y','-ss',str(t),'-t','8','-i',REV,'-vn','-ac','1','-ar','8000',f'{C}/sync/review_{t}.wav']); out(['ffmpeg','-v','error','-y','-ss',str(t),'-t','8','-i',pl['song'],'-ac','1','-ar','8000',f'{C}/sync/song_{t}.wav'])
# contact sheet: mid frame of every camera piece
mids=[q['f0']+q['n']//2 for q in pl['pieces'] if q['t']=='cam']
sel='+'.join(f'eq(n\\,{m})' for m in mids)
out(['ffmpeg','-v','error','-y','-i',REV,'-vf',f"select='{sel}',scale=180:320,tile=8x6",'-frames:v','1','-vsync','0',C+'/contact_rap_pieces.jpg'])
rep['contact_mids']=mids
json.dump(rep,open(C+'/check_report.json','w'),indent=1); print(json.dumps({k:v for k,v in rep.items() if k!='contact_mids'},indent=1))
