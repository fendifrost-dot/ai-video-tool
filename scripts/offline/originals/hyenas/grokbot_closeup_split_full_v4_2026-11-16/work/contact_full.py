# One frame per slot contact sheet + v3-vs-v4 wide-panel compare for S2/S4/S6/S7.
import cv2, json, numpy as np, subprocess, os
ACC='accurate_rnd+full_chroma_int+bitexact'
V4='../hyenas_full_v4_split3_closeup_30fps_prores422hq.mov'
V3='/workspace/hyenas_finish/closeup_v1/full_v3/hyenas_full_v3_split3_closeup_30fps_prores422hq.mov'
if not os.path.exists(V4):
    V4='/workspace/hyenas_finish/closeup_v1/full_v4/hyenas_full_v4_split3_closeup_30fps_prores422hq.mov'
LOG=json.load(open('build_log_full.json'))
# pick mid-slot frame, prefer near peak Z if present
picks={}
for r in LOG:
    S=r.get('seg')
    if not S or S in ('cutaway','v6c(skipped slot)'): continue
    picks.setdefault(S,[]).append(r)
want={}
for S,rs in picks.items():
    # peak zoom if mid.Z exists else midpoint
    if rs[0].get('mid') and 'Z' in rs[0]['mid']:
        want[S]=max(rs,key=lambda r:r['mid']['Z'])['p']
    else:
        want[S]=rs[len(rs)//2]['p']
print('picks', {S:want[S] for S in sorted(want)})

def frame_at(path,p):
    pr=subprocess.run(['ffmpeg','-v','error','-sws_flags',ACC,'-i',path,'-vf',f'select=eq(n\\,{p})','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'],stdout=subprocess.PIPE,check=True)
    return np.frombuffer(pr.stdout,np.uint8).reshape(1920,1080,3)

def lab(im,s,y=28):
    im=im.copy(); cv2.putText(im,s,(8,y),cv2.FONT_HERSHEY_SIMPLEX,0.7,(255,255,0),2,cv2.LINE_AA); return im

# main contact: 8 columns, full frame scaled to width 200
cols=[]
order=['S1','S2','S3','S4','S5','S6','S7','S8']
for S in order:
    im=frame_at(V4,want[S])
    z=picks[S][0]
    # find the chosen log row
    row=next(r for r in picks[S] if r['p']==want[S])
    ztxt=f"Z{row['mid']['Z']:.2f}" if row.get('mid') else ''
    thumb=cv2.resize(im,(200,356),interpolation=cv2.INTER_AREA)
    thumb=lab(thumb,f"{S} p{want[S]} {ztxt}",20)
    cols.append(thumb)
sheet=np.hstack(cols)
cv2.imwrite('../hyenas_full_v4_contact_one_frame_per_slot.jpg',cv2.cvtColor(sheet,cv2.COLOR_RGB2BGR),[cv2.IMWRITE_JPEG_QUALITY,90])
print('wrote contact', sheet.shape)

# v3 vs v4 compare for swapped slots: top and bottom of the same frame
CHANGED=['S2','S4','S6','S7']
rows=[]
for S in CHANGED:
    a=frame_at(V3,want[S]); b=frame_at(V4,want[S])
    def pair(pa,pb,name):
        A=cv2.resize(pa,(360,213),interpolation=cv2.INTER_AREA)
        B=cv2.resize(pb,(360,213),interpolation=cv2.INTER_AREA)
        d=np.clip(np.abs(A.astype(int)-B.astype(int))*4,0,255).astype(np.uint8)
        return lab(np.hstack([A,B,d]),f"{S} {name} p{want[S]}  v3 | v4 | |diff|x4")
    rows.append(pair(a[0:640],b[0:640],'TOP'))
    rows.append(pair(a[1280:1920],b[1280:1920],'BOT'))
    # mid should look identical
    rows.append(pair(a[640:1280],b[640:1280],'MID'))
cmp=np.vstack(rows)
cv2.imwrite('../hyenas_full_v4_vs_v3_wide_and_mid_compare.jpg',cv2.cvtColor(cmp,cv2.COLOR_RGB2BGR),[cv2.IMWRITE_JPEG_QUALITY,90])
print('wrote compare', cmp.shape)
