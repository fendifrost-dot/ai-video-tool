from common import *
d=json.load(open(P+'/m1_detail.json')); BX=d['boxes']; CB=d['cam_boxes']
i=27; V={k:frames(p)[i-1] for k,p in CLIPS.items()}
TW,TH=320,400
def tile(img,b,label):
    cx=b[0]+b[2]/2; cy=b[1]+b[3]/2-0.05*b[3]; w=b[2]*2.0; h=w*TH/TW
    M=np.array([[TW/w,0,TW/2-cx*TW/w],[0,TW/w,TH/2-cy*TW/w]],np.float32)
    # camera is downscaled with area-style filter first when scale<1 (avoid aliasing), clips are enlarged with Lanczos
    sc=TW/w
    if sc<1: img=cv2.resize(img,None,fx=sc*1.0,fy=sc*1.0,interpolation=cv2.INTER_AREA); M=np.array([[1,0,TW/2-cx*sc],[0,1,TH/2-cy*sc]],np.float32)
    t=cv2.warpAffine(img,M,(TW,TH),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_REPLICATE)
    cv2.rectangle(t,(0,0),(TW,34),(0,0,0),-1); cv2.putText(t,label,(8,23),cv2.FONT_HERSHEY_SIMPLEX,0.55,(255,255,255),1,cv2.LINE_AA); return t
c=cam(i)
v2=cv2.imread(f'v2fr/E4_{2243+int(52*0.4)-int(2243-2238)+0}.png') if False else None
tiles=[tile(c,CB[i-1],'camera 4K, shrunk to fit'),
       tile(V['delivered'],BX['delivered'][i-1],f"as delivered (face {BX['delivered'][i-1][2]:.0f}px)"),
       tile(V['fx'],BX['fx'][i-1],f"fixed, same framing (face {BX['fx'][i-1][2]:.0f}px)"),
       tile(V['fz'],BX['fz'][i-1],f"fixed, pushed in (face {BX['fz'][i-1][2]:.0f}px)")]
sheet=np.hstack(tiles); cv2.imwrite(P+'/view/E6_face_detail_sheet_f27.jpg',sheet,[cv2.IMWRITE_JPEG_QUALITY,92]); print(sheet.shape)
# him vs the fight behind him, E6fz frame 27, one image at 720 scale (crop, 2x)
fz=V['fz']; b=BX['fz'][i-1]; x0=max(int(b[0]-150),0); y0=max(int(b[1]-140),0); crop=fz[y0:y0+520,x0:x0+420]; crop=cv2.resize(crop,None,fx=2,fy=2,interpolation=cv2.INTER_LANCZOS4)
cv2.imwrite(P+'/view/E6fz_f27_him_with_fight_2x.jpg',crop,[cv2.IMWRITE_JPEG_QUALITY,92]); print(crop.shape)
