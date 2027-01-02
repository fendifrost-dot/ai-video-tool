# Compare full_v4 vs locked full_v3. Middle panel should be unchanged; only S2/S4/S6/S7 wide panels should change.
import json, subprocess, numpy as np, os
ACC='accurate_rnd+full_chroma_int+bitexact'
V3='/workspace/hyenas_finish/closeup_v1/full_v3/hyenas_full_v3_split3_closeup_30fps_prores422hq.mov'
V4='../hyenas_full_v4_split3_closeup_30fps_prores422hq.mov'
if not os.path.exists(V4):
    V4='/workspace/hyenas_finish/closeup_v1/full_v4/hyenas_full_v4_split3_closeup_30fps_prores422hq.mov'
LOG=json.load(open('build_log_full.json'))
CHANGED={'S2','S4','S6','S7'}
def dec(path):
    pr=subprocess.Popen(['ffmpeg','-v','error','-sws_flags',ACC,'-i',path,'-f','rawvideo','-pix_fmt','yuv422p10le','-'],stdout=subprocess.PIPE)
    n=1080*1920*2*2  # 2 planes packed? actually yuv422p10le is 1080*1920*2 + 540*1920*2 * 2 (U,V) = 2*1080*1920*2
    # yuv422p10le: Y 16bit 1080x1920, U 16bit 540x1920, V 16bit 540x1920 = 1080*1920*2 * 2 bytes
    n=1080*1920*2*2
    return pr,n
# Use RGB48 for simpler panel slicing (same method as facecheck)
def seq(path):
    pr=subprocess.Popen(['ffmpeg','-v','error','-sws_flags',ACC,'-i',path,'-f','rawvideo','-pix_fmt','rgb48le','-'],stdout=subprocess.PIPE)
    n=1080*1920*3*2
    while True:
        b=pr.stdout.read(n)
        if len(b)<n: break
        yield np.frombuffer(b,np.uint16).reshape(1920,1080,3)
    pr.wait(); assert pr.returncode==0

slots={}; cut={'n':0,'max':0,'sum':0}
by={'top':{},'mid':{},'bot':{}}
def acc(d,S,arr):
    x=d.setdefault(S,dict(n=0,max=0,sum=0,changed=0))
    m=int(arr.max()) if arr.size else 0
    x['n']+=1; x['max']=max(x['max'],m); x['sum']+=float(arr.mean()) if arr.size else 0
    if m>0: x['changed']+=1

n=0
for r,a,b in zip(LOG,seq(V3),seq(V4)):
    d=np.abs(a.astype(np.int32)-b.astype(np.int32))
    S=r.get('seg') or 'cutaway'
    if S in ('cutaway','v6c(skipped slot)'):
        m=int(d.max()); cut['n']+=1; cut['max']=max(cut['max'],m); cut['sum']+=float(d.mean())
        if m>0: cut['changed']=cut.get('changed',0)+1
    else:
        acc(by['top'],S,d[0:640]); acc(by['mid'],S,d[640:1280]); acc(by['bot'],S,d[1280:1920])
    n+=1
    if n%200==0: print('compared',n,flush=True)

def fin(d):
    return {S:dict(frames=v['n'],changed=v['changed'],max=v['max'],mean=round(v['sum']/max(v['n'],1),4)) for S,v in d.items()}
out=dict(frames_compared=n,
         cutaways=dict(frames=cut['n'],changed=cut.get('changed',0),max=cut['max'],mean=round(cut['sum']/max(cut['n'],1),4)),
         top=fin(by['top']), mid=fin(by['mid']), bot=fin(by['bot']),
         expect_wide_change_slots=sorted(CHANGED),
         mid_should_be_unchanged=True)
# flags
flags=[]
for S,v in out['mid'].items():
    if v['max']>0: flags.append(f"MID {S} max={v['max']} changed={v['changed']}/{v['frames']}")
for panel in ('top','bot'):
    for S,v in out[panel].items():
        if S in CHANGED and v['changed']==0:
            flags.append(f"{panel} {S} expected change but none")
        if S not in CHANGED and v['max']>0:
            flags.append(f"{panel} {S} unexpected change max={v['max']} changed={v['changed']}/{v['frames']}")
if out['cutaways']['max']>0:
    flags.append(f"cutaways changed max={out['cutaways']['max']}")
out['flags']=flags
print(json.dumps(out,indent=1)); json.dump(out,open('../diff_vs_v3_full_v4.json','w'),indent=1)
