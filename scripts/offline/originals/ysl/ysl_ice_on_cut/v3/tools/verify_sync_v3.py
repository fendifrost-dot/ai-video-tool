"""For every REAL TAKE clip in v3: cross-correlate the clip's own audio (the camera's room bleed of the song)
against the album master at the exact song position the clip is placed at on the timeline.
residual = measured placement error (ms); positive = the take's picture/bleed plays EARLY vs the song."""
import json, subprocess, sys, os, numpy as np
sys.path.insert(0,os.path.dirname(__file__)); from xcorr import load, local_offset, SR
V3=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R=json.load(open(V3+'/work/edl_v3_resolved.json')); FPS=24; T0=R['T0']; H=R['HANDLE']
song=load(V3+'/work/song16k.wav'); rows=[]
for s in R['spots']:
    w=f"/tmp/v3a_{s['tag']}.wav"
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',f"{V3}/media/{s['file']}",'-vn','-ac','1','-ar',str(SR),w],check=True)
    a=load(w); exp=(s['start']-H+T0)/FPS   # song time of media t=0
    res={}
    for nm,(t0,t1) in (('core',(H/FPS,(H+s['n'])/FPS)),('core+handles',(0,len(a)/SR))):
        o,r=local_offset(a,song,t0,t1,center=exp,search=0.25); res[nm]=(o,r)
    o,r=res['core+handles']; oc,rc=res['core']
    rows.append(dict(tag=s['tag'],tl=round(s['start']/FPS,3),expected=round(exp,4),measured=round(o,4),resid_ms=round((o-exp)*1000,1),
                     resid_fr=round((o-exp)*FPS,2),r=round(r,3),core_resid_ms=round((oc-exp)*1000,1),core_r=round(rc,3)))
json.dump(rows,open(V3+'/work/sync_verify_v3.json','w'),indent=1)
print(f"{'spot':6} {'tl_s':>7} {'resid_ms':>8} {'resid_fr':>8} {'r':>6} | core-only {'resid_ms':>8} {'r':>6}")
for x in rows: print(f"{x['tag']:6} {x['tl']:7.3f} {x['resid_ms']:8.1f} {x['resid_fr']:8.2f} {x['r']:6.3f} | {'':9} {x['core_resid_ms']:8.1f} {x['core_r']:6.3f}")
rs=np.array([x['resid_ms'] for x in rows]); print('max |resid| %.1f ms = %.2f frames @24'%(abs(rs).max(),abs(rs).max()*FPS/1000))
