import cv2, numpy as np, sys
N='/Users/workhard/avt_work/meditate_2026-11-26'; W='/Volumes/T7/_avt_work/meditate_2026-11-26'; out=sys.argv[1]
e=cv2.imread(N+'/him/env4k_sunB_m/f_0001.png',-1).astype(np.float32)/65535
def over(p):
    f=cv2.imread(p,-1).astype(np.float32)/65535; a=f[...,3:]; return f[...,:3]*a+e*(1-a)
a=over(W+'/him/placed4k/static_fg/f_0001.png'); b=over(N+'/integrate/placed_t1/f_0001.png')
pair=np.hstack([a[1850:3350,300:1700],b[1850:3350,300:1700]]); cv2.imwrite(out,cv2.resize((pair*255).astype(np.uint8),None,fx=0.5,fy=0.5,interpolation=cv2.INTER_AREA),[cv2.IMWRITE_JPEG_QUALITY,90])
hd=np.hstack([a[1930:2330,860:1260],b[1930:2330,860:1260]]); cv2.imwrite(out.replace('.jpg','_head.jpg'),cv2.resize((hd*255).astype(np.uint8),None,fx=1.5,fy=1.5,interpolation=cv2.INTER_CUBIC),[cv2.IMWRITE_JPEG_QUALITY,92])
