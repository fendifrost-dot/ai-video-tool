import cv2,numpy as np
H,W=1280,720
def lin(x): x=x/255.; return np.where(x<=0.04045,x/12.92,((x+0.055)/1.055)**2.4)
def masks(img,person=None):
    hsv=cv2.cvtColor(img,cv2.COLOR_BGR2HSV); h,s,v=hsv[...,0],hsv[...,1],hsv[...,2]
    yy=np.arange(H)[:,None]*np.ones((1,W))
    teal=(h>=80)&(h<=100)&(s>70)&(v>60)
    # robe: only central-ish connected area of teal
    n,lab,st,_=cv2.connectedComponentsWithStats(teal.astype(np.uint8),8)
    if n>1:
        k=1+np.argmax(st[1:,4]); robe=lab==k
    else: robe=teal
    stone=(yy>0.55*H)&(s<70)&(v>110)
    if person is not None: 
        stone&=~cv2.dilate(person.astype(np.uint8),np.ones((15,15),np.uint8)).astype(bool)
    stone&=~cv2.dilate(robe.astype(np.uint8),np.ones((15,15),np.uint8)).astype(bool)
    g=cv2.cvtColor(img,cv2.COLOR_BGR2GRAY)
    thr=np.median(g[stone]) if stone.sum()>500 else 0
    lit=stone&(g>=thr)
    return robe,stone,lit
def stats(img,person=None):
    robe,stone,lit=masks(img,person)
    g=cv2.cvtColor(img,cv2.COLOR_BGR2GRAY).astype(np.float32)
    hsv=cv2.cvtColor(img,cv2.COLOR_BGR2HSV)
    out={}
    out['stone_lin_BGR']=lin(img[lit].astype(np.float32)).mean(0)
    out['stone_luma_lin']=float((lin(img[lit].astype(np.float32))@np.array([0.0722,0.7152,0.2126])).mean())
    sk=img[26:128,36:360].astype(np.float32); out['sky_BGR8']=sk.reshape(-1,3).mean(0)
    out['sky_B-R']=float(out['sky_BGR8'][0]-out['sky_BGR8'][2])
    sh=cv2.cvtColor(img,cv2.COLOR_BGR2HSV)[26:128,36:360]; out['sky_hue_deg']=float(sh[...,0].mean()*2); out['sky_sat']=float(sh[...,1].mean())
    if robe.sum()>300:
        s=hsv[...,1][robe]; v=hsv[...,2][robe]; top=v>=np.median(v)
        out['robe_sat_lit']=float(s[top].mean()); out['robe_V_lit']=float(v[top].mean())
        out['robe_lin_luma_lit']=float((lin(img[robe][top].astype(np.float32))@np.array([0.0722,0.7152,0.2126])).mean())
        out['robe_hue_deg']=float(hsv[...,0][robe].mean()*2)
    else: out['robe_sat_lit']=out['robe_V_lit']=out['robe_lin_luma_lit']=out['robe_hue_deg']=float('nan')
    er=cv2.erode(lit.astype(np.uint8),np.ones((5,5),np.uint8)).astype(bool)
    lap=cv2.Laplacian(g,cv2.CV_32F); out['floor_lapvar']=float(lap[er].var()) if er.sum()>500 else float('nan')
    gg=g[26:128,36:360]; out['sky_grain_hp1']=float((gg-cv2.GaussianBlur(gg,(0,0),1)).std())
    # grain in flat floor? skip
    out['n_lit']=int(lit.sum())
    return out
