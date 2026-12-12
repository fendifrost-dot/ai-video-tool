import json,subprocess,hashlib,os
W='/Users/workhard/avt_work/meditate_2026-11-26/renders_reseq_2026-12-05'; X=W+'/fix_v2'
pl=json.load(open(W+'/bundle/plan.json')); REV=W+'/meditate_reseq_fixv2_720p.mp4'; MOV=W+'/meditate_reseq_fixv2_720p_pcm_master.mov'
o=lambda c: subprocess.run(c,capture_output=True).stdout
md=lambda src,ex: hashlib.md5(o(['ffmpeg','-v','error','-i',src]+ex+['-map','0:a','-f','s16le','-acodec','pcm_s16le','-'])).hexdigest()
r={}; r['song_md5']=md(pl['song'],[]); r['master_first158_md5']=md(MOV,['-t','158']); r['song_bit_identical']=r['song_md5']==r['master_first158_md5']
t=o(['ffmpeg','-v','error','-ss','158','-i',MOV,'-map','0:a','-f','s16le','-']); r['tail_1s_silent']=t.count(0)==len(t) and len(t)==192000
for f in (REV,MOV): r[os.path.basename(f)+'_frames']=o(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=nb_read_frames','-of','csv=p=0',f]).decode().strip()
y=[float(l) for l in o(['ffprobe','-v','error','-f','lavfi','-i',f'movie={X}/video_nolabel.mp4,signalstats','-show_entries','frame_tags=lavfi.signalstats.YAVG','-of','csv=p=0']).decode().split() if l]
cuts=set(q['f0'] for q in pl['pieces'])|{3285}
fl=[(i,round(y[i]-y[i-1],1)) for i in range(1,len(y)) if abs(y[i]-y[i-1])>4 and i not in cuts and i<3285]
r['flicker_flags_pre_ending']=fl; b=json.load(open(X+'/build_report.json'))['built']
r['mouth']=[(x['slot'],x['mouth_best_lag'],x['mouth_corr']) for x in b]
# review AAC alignment windows
for tt in (60,140):
    o(['ffmpeg','-v','error','-y','-ss',str(tt),'-t','8','-i',REV,'-vn','-ac','1','-ar','8000',f'{X}/rev_{tt}.wav']); o(['ffmpeg','-v','error','-y','-ss',str(tt),'-t','8','-i',pl['song'],'-ac','1','-ar','8000',f'{X}/song_{tt}.wav'])
json.dump(r,open(X+'/check_report.json','w'),indent=1); print(json.dumps(r,indent=0))
