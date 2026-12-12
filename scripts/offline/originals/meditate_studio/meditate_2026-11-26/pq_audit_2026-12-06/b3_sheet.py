from audit_lib import *
from PIL import Image, ImageDraw, ImageFont
i=26; T='test_E4'
cam=cv2.imread(f'frames/E4i1080/f_{i+1:04d}.png')
new=vframes(f'{T}/E4_performer_untouched_A_approved_grade_1080.mov',i,i,1080,1920)[0]
rev=vframes(N+'/renders_reseq_2026-12-05/meditate_reseq_fixv2_720p.mp4',2238+i,2238+i,720,1280)[0]; rev=cv2.resize(rev,(1080,1920),interpolation=cv2.INTER_LANCZOS4)
b=find_face(cam); x,y,w,h=[int(v) for v in b]; cx,cy=x+w//2,y+h//2
def crop(im,s=1.0,half=210): r=int(half/s); c=im[cy-r:cy+r,cx-r:cx+r]; return cv2.resize(c,(420,420),interpolation=cv2.INTER_LANCZOS4)
def crop2(im): c=im[cy-int(h*0.25):cy+int(h*0.55),cx-int(w*0.45):cx+int(w*0.45)]; return cv2.resize(c,(420,int(420*c.shape[0]/c.shape[1])),interpolation=cv2.INTER_NEAREST)
cols=[('CAMERA 4K, same framing (no grade)',cam),('NEW: performer untouched, 1080',new),('fix v2 review 720 (shown at 1080)',rev)]
row1=np.hstack([crop(c) for _,c in cols]); row2=np.hstack([crop2(c) for _,c in cols])
sheet=np.vstack([np.zeros((40,row1.shape[1],3),np.uint8),row1,row2])
im=Image.fromarray(cv2.cvtColor(sheet,cv2.COLOR_BGR2RGB)); d=ImageDraw.Draw(im); F=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',16)
for k,(t,_) in enumerate(cols): d.text((k*420+8,10),t,font=F,fill=(255,255,255))
d.text((8,row1.shape[0]+44),'row 2: eyes + mouth, 2x pixel zoom (nearest, so you see real pixels)',font=F,fill=(255,255,0))
im.save(f'{T}/E4_face_sheet_camera_vs_new_f{i}.jpg',quality=92)
