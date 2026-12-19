import cv2,numpy as np,json,subprocess
from PIL import Image,ImageDraw,ImageFont
F=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',22); Fs=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',18)
def load(p):
    i=cv2.imread(p,-1)
    if i.dtype==np.uint16: i=(i/257).astype(np.uint8)
    if i.shape[2]==4: f=i[:,:,3:]/255.; i=(i[:,:,:3]*f+128*(1-f)).astype(np.uint8)
    return i
def L(g):
    g=g.astype(np.float32); g=(g-g.mean())/(g.std()+1e-6); return float(cv2.Laplacian(g,cv2.CV_32F).var())
def facemetric(p,b,w=78):
    i=cv2.cvtColor(load(p),cv2.COLOR_BGR2GRAY); x,y,bw,bh=b; c=i[y:y+bh,x:x+bw]; return L(cv2.resize(c,(w,int(w*1.25)),interpolation=cv2.INTER_AREA))
M={}
for p,b in [('s0_raw4k.png',[991,2014,186,241]),('s6_previz.png',[323,462,81,97]),('s8_demo_native.png',[304,398,119,158]),('b3_ending_X1.png',[298,308,78,96]),('s5_graded720.png',[306,711,55,69])]:
    M[p]=round(facemetric(p,b,55),2)
print('detail at common 55px (z-scored Laplacian var):',M)
json.dump(M,open('detail_common55.json','w'))
def tile(imgs,labels,h):
    ims=[]
    for im,l in zip(imgs,labels):
        im=Image.fromarray(cv2.cvtColor(im,cv2.COLOR_BGR2RGB)); s=h/im.height; im=im.resize((int(im.width*s),h),Image.NEAREST if s>1.5 else Image.LANCZOS)
        c=Image.new('RGB',(max(im.width,330),h+78),(20,20,20)); c.paste(im,(0,78)); d=ImageDraw.Draw(c)
        for k,t in enumerate(l.split('\n')[:3]): d.text((6,4+k*24),t,font=F if k==0 else Fs,fill=(255,255,255))
        ims.append(c)
    W=sum(i.width for i in ims)+6*len(ims); out=Image.new('RGB',(W,h+78),(0,0,0)); x=0
    for i in ims: out.paste(i,(x,0)); x+=i.width+6
    return out
def crop(p,cx,cy,w,h):
    i=load(p); return i[max(0,cy-h//2):cy+h//2,max(0,cx-w//2):cx+w//2]
# A: the chain at 100% (native pixels, same moment, song frame 654)
A=tile([crop('s0_raw4k.png',1084,2134,420,520),crop('s2_placed_graded.png',1002,2135,420,520),crop('s3_blender_fgcard.png',1006,2247,380,470),crop('s4_terrace4k.png',1006,2247,380,470),cv2.resize(crop('s5_graded720.png',335,748,140,173),None,fx=3,fy=3,interpolation=cv2.INTER_NEAREST)],
 ['1 RAW 4K take (T7)\nface 186 px wide\nfine detail 100%','2 after Beeble relight + grade\nface 186 px (scale 1.0)\nfine detail 63%, contrast -11%','3 after Blender card render\nscale 0.9, cubic resample\nfine detail 45%','4 finished 4K comp\n(+wrap, grain) 106 Mbps\nfine detail 67% (grain)','5 graded 720p as delivered\nface 55 px wide (x3 nearest)\n6% of frame height'],520)
A.save('teardown_A_face_chain_100pct.jpg',quality=92)
# B: what plays: room shot vs terrace build vs generated fight vs the free fix
B=tile([load('s7_previz_raw6548_E.png'),load('s6_previz.png'),load('b1_H1_hisfight.png'),load('b3_ending_X1.png'),load('s8_demo_native.png')],
 ['ROOM: raw cam 6548 (reseq E6)\nface ~160 px, untouched','TERRACE BUILD (reseq C3)\nface 81 px, figure small','GENERATED: his fight H1\nbody fills ~80% of frame','GENERATED: X1 (locked ending)\nface 78 px','FREE FIX demo (C3, same moment)\nface 119 px, raw 4K, 1 resample'],900)
B.save('teardown_B_delivered_720_compare.jpg',quality=90)
# C: storming unison strip from G3 (C2 climb, C8 pour-through)
G3='/Volumes/T7/_avt_work/meditate_2026-11-26/gate/g3/G3_fb56356a.mp4'
def fr(src,t):
    p=subprocess.run(['ffmpeg','-v','error','-ss',f'{t:.3f}','-i',src,'-frames:v','1','-f','rawvideo','-pix_fmt','bgr24','-vf','scale=360:640','-'],capture_output=True).stdout
    return np.frombuffer(p,np.uint8).reshape(640,360,3)
r1=tile([fr(G3,0.5+k*0.33) for k in range(8)],[f'G3 climb (C2) {0.5+k*0.33:.2f}s' for k in range(8)],560)
r2=tile([fr(G3,7.67+k*0.5) for k in range(8)],[f'G3 pour-through (C8) {7.67+k*0.5:.2f}s' for k in range(8)],560)
W=max(r1.width,r2.width); c=Image.new('RGB',(W,r1.height+r2.height+60),(0,0,0)); d=ImageDraw.Draw(c)
d.text((8,8),'Storming (Seedance 2.5 via Higgsfield, job fb56356a): the column moves in lockstep (vertical-motion correlation 0.97 on the climb), moving bodies sharper than the still stone (no motion blur)',font=F,fill=(255,220,120))
c.paste(r1,(0,50)); c.paste(r2,(0,50+r1.height+10)); c.save('teardown_C_storming_unison_strip.jpg',quality=88)
print('ok')
