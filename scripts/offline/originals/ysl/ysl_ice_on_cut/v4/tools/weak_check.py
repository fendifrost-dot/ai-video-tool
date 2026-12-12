import json,cv2,numpy as np,sys
sys.path.insert(0,'tools'); from composite_v4 import read
V4='/workspace/ysl_ice_on_cut/v4'
rep=json.load(open('work/composite_report.json'))
rows=[]
for t in sys.argv[1:]:
    pro=read(f'work/pro/{t}.mp4'); host=read(f'work/hosted/{t}.mp4')
    raw=[cv2.GaussianBlur(np.abs(a.astype(np.float32)-b.astype(np.float32)).mean(2),(0,0),3) for a,b in zip(pro,host)]
    E=np.sum(raw,0); E=(255*E/E.max()).astype(np.uint8)
    bx,by,bw,bh=rep[t]['box']; cx,cy=bx+bw//2,by+bh//2; r=110
    x0=int(np.clip(cx-r,0,720-2*r)); y0=int(np.clip(cy-r,0,1280-2*r)); j=len(pro)//2
    hm=cv2.applyColorMap(E,cv2.COLORMAP_JET); full=cv2.resize(cv2.addWeighted(host[j],0.5,hm,0.5,0),(225,400))
    cv2.rectangle(full,(x0*225//720,y0*400//1280),((x0+2*r)*225//720,(y0+2*r)*400//1280),(255,255,255),2)
    c=[cv2.resize(f[y0:y0+2*r,x0:x0+2*r],(400,400)) for f in (host[j],pro[j],hm)]
    row=np.hstack([full]+c); cv2.putText(row,t,(5,25),cv2.FONT_HERSHEY_SIMPLEX,0.9,(255,255,255),2); rows.append(row)
cv2.imwrite('work/weak_check.jpg',np.vstack(rows))
