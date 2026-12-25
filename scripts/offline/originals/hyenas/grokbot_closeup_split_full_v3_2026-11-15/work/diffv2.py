import subprocess,numpy as np,json,sys
def rd(p): return subprocess.Popen(['ffmpeg','-v','error','-i',p,'-map','0:v','-f','rawvideo','-pix_fmt','yuv422p10le','-'],stdout=subprocess.PIPE)
A=rd('../../full_v2/hyenas_full_v2_split3_closeup_30fps_prores422hq.mov'); B=rd(sys.argv[1]); W,H=1080,1920; n=W*H*2*2
topmid_diff_frames=0; bot_changed=0; botmax=0; botmean=[]; k=0
while True:
    a=A.stdout.read(n); b=B.stdout.read(n)
    if len(a)<n or len(b)<n: assert len(a)==len(b)==0 or (len(a)<n and len(b)<n); break
    a=np.frombuffer(a,np.uint16); b=np.frombuffer(b,np.uint16)
    Ya,Yb=a[:W*H].reshape(H,W),b[:W*H].reshape(H,W); c=W*H//2
    Ua,Ub=a[W*H:W*H+c].reshape(H,W//2),b[W*H:W*H+c].reshape(H,W//2); Va,Vb=a[W*H+c:].reshape(H,W//2),b[W*H+c:].reshape(H,W//2)
    if not (np.array_equal(Ya[:1280],Yb[:1280]) and np.array_equal(Ua[:1280],Ub[:1280]) and np.array_equal(Va[:1280],Vb[:1280])): topmid_diff_frames+=1
    d=np.abs(Ya[1280:].astype(int)-Yb[1280:]); 
    if d.max()>0: bot_changed+=1
    botmax=max(botmax,int(d.max())); botmean.append(float(d.mean())); k+=1
out=dict(frames_compared=k,top_and_middle_rows_0_1279_frames_not_bit_identical=topmid_diff_frames,bottom_rows_1280_1919_frames_changed=bot_changed,bottom_Y10_max_diff=botmax,bottom_Y10_mean_diff_max=round(max(botmean),3))
print(out); json.dump(out,open('../diff_vs_v2_full_v3.json','w'),indent=1)
