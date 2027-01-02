import sys; sys.path.insert(0,'.')
import cv2,numpy as np
from render_ending_v3 import *
O='/Users/workhard/avt_work/meditate_2026-11-26/renders_perfmatch_2026-12-04/'
D=load_vid(V2CONT)[Y2_START:]; V=load_vid(O+'ending_graded_v3_continuous.mp4')[Y2_START:]
i=18
fg=cv2.imread(f"{FGDIR}/f_{i+1:04d}.png",cv2.IMREAD_UNCHANGED); a=cv2.resize(fg[...,3],(W,H),interpolation=cv2.INTER_AREA); a=(a/257).round().astype(np.uint8)
ys,xs=np.where(a>127); y0=ys.min(); hp=ys.max()-y0
head=np.zeros((H,W),bool); hrows=slice(y0,y0+int(0.22*hp)); head[hrows]=cv2.erode((a>127).astype(np.uint8),np.ones((5,5),np.uint8))[hrows]>0
cx=int(np.where(head)[1].mean()); wd=np.ptp(np.where(head)[1])
print('head box rows',y0,y0+int(0.22*hp),'cx',cx,'width',wd)
def rgb(img,m): return img[m][:,::-1].mean(0).round(1)
print('whole head silhouette  D',rgb(D[i],head),'v3',rgb(V[i],head))
# central face box: lower 3/5 of head height, central 50% width
hh=int(0.22*hp); box=np.zeros((H,W),bool); box[y0+int(0.30*hh):y0+int(0.95*hh), cx-int(0.25*wd):cx+int(0.25*wd)]=True; box&=head
print('central face box       D',rgb(D[i],box),'v3',rgb(V[i],box))
# cheeks/forehead box
box2=np.zeros((H,W),bool); box2[y0+int(0.15*hh):y0+int(0.60*hh), cx-int(0.30*wd):cx+int(0.30*wd)]=True; box2&=head
print('forehead+eye box       D',rgb(D[i],box2),'v3',rgb(V[i],box2))
fm=face_matte(cv2.resize(cv2.imread('/dev/null') if False else load_vid(COMP,size=(W,H))[i],(W,H)),np.zeros((H,W,1),np.float32)+(a>127)[...,None])[0]
print('skin-key matte px',int((fm[...,0]>.5).sum()),' D',rgb(D[i],fm[...,0]>.5),'v3',rgb(V[i],fm[...,0]>.5))
