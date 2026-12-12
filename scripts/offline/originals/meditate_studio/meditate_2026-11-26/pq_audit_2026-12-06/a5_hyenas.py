from audit_lib import *
H='/Volumes/T7/Hyenas AVT edit/_avt_work/grokbot_4k_rebuild_2026-11-16/v06.62'
n=37; SAMP=list(range(2,n,4))
ref=vframes(H+'/work/comp4k_1080_ffv1.mkv',0,n-1,1080,1920)
ref4=None
ST={'phone mp4 (1080 crf14)':vframes(H+'/hyenas_perf_v06.62_lit_v4_4k_final_phone.mp4',0,n-1,1080,1920),
    'ProRes 422HQ 1080':vframes(H+'/hyenas_perf_v06.62_lit_v4_4k_final_prores422hq.mov',0,n-1,1080,1920)}
B={j:find_face(ref[j]) for j in SAMP}; print('face w @1080',np.mean([B[j][2] for j in SAMP if B[j]]))
res={}
for k,V in ST.items():
    res[k]=agg([measure_vs(V[j],ref[j],inset(B[j])) for j in SAMP if B[j]]); print(k,res[k])
br={p:subprocess.run(['ffprobe','-v','error','-show_entries','format=bit_rate','-of','csv=p=0',H+'/'+p],capture_output=True,text=True).stdout.strip() for p in ('hyenas_perf_v06.62_lit_v4_4k_final_phone.mp4','hyenas_perf_v06.62_lit_v4_4k_final_prores422hq.mov')}
print(br); json.dump(dict(res=res,br=br),open('a5_hyenas.json','w'),indent=1)
