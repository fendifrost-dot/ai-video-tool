import cv2, sys, numpy as np
# usage: rsheet.py <out.jpg> <cols> <cell width> <spec> ...   spec = CLIP:a-b,c   (0-indexed render frames)
W='/Users/workhard/avt_work/meditate_2026-11-26'; G=W+'/fight_gen'
CLIPS={"ZF":W+"/zf/dl_reroll1/ZF_reroll1_6463ab97.mp4","H1":G+"/h1/dl_try2/H1_try2_2e23ad4d.mp4","H2":G+"/h2/dl_chain1/H2_chain1_2404713f.mp4",
 "H3":G+"/h3/dl_chain2/H3_chain2_d149dcbc.mp4","H4":G+"/h4/dl_chain1/H4_chain1_6c8a302c.mp4","H5":G+"/h5/dl_chain1/H5_chain1_745ce17e.mp4",
 "H6":G+"/h6/dl_chain1/H6_chain1_694dcc36.mp4","H7":G+"/h7/dl_chain1/H7_chain1_5bbe3f1e.mp4","HW":G+"/hw/dl_try1/HW_try1_9ac71f37.mp4",
 "HW2":W+"/ending_b3/hw2/dl_reroll1/HW2_reroll1_dedd8cd4.mp4"}
def load(p):
    cap=cv2.VideoCapture(p); R=[]
    while True:
        ok,f=cap.read()
        if not ok: break
        R.append(f)
    cap.release(); return R
if __name__=='__main__':
    out,cols,cw=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); cells=[]
    for spec in sys.argv[4:]:
        c,fr=spec.split(':'); R=load(CLIPS[c])
        for t in fr.split(','):
            a,b=(t.split('-')+[t])[:2] if '-' in t else (t,t)
            for k in range(int(a),int(b)+1):
                f=R[k]; h=int(f.shape[0]*cw/f.shape[1]); x=cv2.resize(f,(cw,h),interpolation=cv2.INTER_AREA); s='%s R%d'%(c,k)
                cv2.putText(x,s,(6,28),cv2.FONT_HERSHEY_SIMPLEX,0.8,(0,0,0),4); cv2.putText(x,s,(6,28),cv2.FONT_HERSHEY_SIMPLEX,0.8,(255,255,255),2); cells.append(x)
    while len(cells)%cols: cells.append(np.zeros_like(cells[0]))
    cv2.imwrite(out,np.vstack([np.hstack(cells[i:i+cols]) for i in range(0,len(cells),cols)]),[cv2.IMWRITE_JPEG_QUALITY,88]); print(out,len(cells))
