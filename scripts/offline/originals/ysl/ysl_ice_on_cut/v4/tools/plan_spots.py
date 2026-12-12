"""v4 lip-sync plan: for each of the 14 LIPSYNC spots, the frames of the Seedance clip that are SHOWN (v1 source range,
no slip, so the montage's internal AI cuts land on the timeline cuts and no freeze holds are needed), the sub-range where
HIM is on screen (picked from contact sheets in work/sheets), the frames SENT to Sync (that range + up to 6 handle frames
inside the same sub-shot) and the song window that drives them: song time of src frame n = (tl_start + n - src_in + 331)/24."""
import json,cv2,numpy as np,subprocess,os
ROOT='/workspace/ysl_ice_on_cut'; V4=ROOT+'/v4'; FPS=24; T0=331; HANDLE=6
cold=json.load(open(ROOT+'/analysis/edl_v1_resolved.json'))['cold']
# tag -> (cold index, him range [a,b) in src frames, note)
HIM={'c009':(2,51,80,'profile, sunglasses; a 2nd man stands in the background'),
     'c010':(4,44,84,'REUSED from the c010 test (Pro output for src 44-84, driven from song 17.685 s)'),
     'c011':(7,77,92,'wide, face ~15 px'),
     'c013':(9,44,61,'HIM sub-shot only (16-43 = dash monitor + crew member filming, 61-74 = wide)'),
     'c016':(14,28,63,'profile against the lockers'),
     'c017':(15,42,68,'HIM with mannequins (21-23 tiny wide, 24-41 ring hand)'),
     'c023':(25,45,75,'profile at the carousel rail'),
     'c025':(28,36,64,'low angle, face mostly in shadow under the hood'),
     'c027':(31,63,74,'HIM alone at the rail (39-62 the model in the foreground, not driven)'),
     'c028':(33,60,81,'medium, bucket hat (81-95 suitcase b-roll, him tiny behind)'),
     'c030a':(34,28,57,'HIM at the pillar (2-27 car / pillar b-roll)'),
     'c030b':(36,83,96,'full body at the pillar, small face'),
     'c033':(40,45,56,'HIM on the island (28-44 SUV headlights)'),
     'c034':(42,31,51,'full body, small face')}
NOHEAD={'c027','c033'}
def frames(f):
    c=cv2.VideoCapture(ROOT+'/media/'+f);o=[]
    while True:
        ok,x=c.read()
        if not ok:break
        o.append(cv2.resize(cv2.cvtColor(x,cv2.COLOR_BGR2GRAY),(90,160)).astype(float))
    return o
plan=[]
for tag,(ci,a,b,note) in HIM.items():
    s=cold[ci]; assert s['lipsync'] and s['src_in']<=a<b<=s['src_out'], tag
    g=frames(s['file']); N=len(g)
    cut=lambda n: np.abs(g[n]-g[n-1]).mean()>18   # cut between n-1 and n
    sa=a
    while sa>0 and a-sa<HANDLE and not cut(sa): sa-=1
    sb=b
    while sb<N and sb-b<HANDLE and not cut(sb): sb+=1
    if tag in NOHEAD: sa=a   # handle frames before would include another person / a transition
    songt=lambda n:(s['start']+n-s['src_in']+T0)/FPS
    plan.append(dict(tag=tag,ci=ci,key=s['key'],file=s['file'],src_in=s['src_in'],src_out=s['src_out'],tl_start=s['start'],tl_end=s['end'],
        him_a=a,him_b=b,send_a=sa,send_b=sb,song_a=round(songt(sa),4),send_s=round((sb-sa)/FPS,4),note=note,reuse=(tag=='c010')))
tot=sum(p['send_s'] for p in plan if not p['reuse'])
for p in plan: print(f"{p['tag']:6} shown {p['src_in']}-{p['src_out']} him {p['him_a']}-{p['him_b']} send {p['send_a']}-{p['send_b']} ({p['send_s']:.3f}s) song {p['song_a']:.4f}")
print('total sent %.3f s -> Pro $%.3f'%(tot,tot*5/60))
json.dump(plan,open(V4+'/work/plan.json','w'),indent=1)
