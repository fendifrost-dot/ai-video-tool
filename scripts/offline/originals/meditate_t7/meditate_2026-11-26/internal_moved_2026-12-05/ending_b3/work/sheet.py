import cv2, sys, numpy as np
# usage: sheet.py <video> <out.jpg> <cols> <cell width> <frame numbers, 1-indexed, comma or a-b ranges>
p,out,cols,cw=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4])
want=[]
for t in sys.argv[5].split(','):
    if '-' in t: a,b=t.split('-'); want+=list(range(int(a),int(b)+1))
    else: want.append(int(t))
cap=cv2.VideoCapture(p); F={}; i=0
while True:
    ok,f=cap.read()
    if not ok: break
    i+=1
    if i in want: F[i]=f
cells=[]
for k in want:
    f=F[k]; h=int(f.shape[0]*cw/f.shape[1]); c=cv2.resize(f,(cw,h),interpolation=cv2.INTER_AREA)
    cv2.putText(c,str(k),(6,28),cv2.FONT_HERSHEY_SIMPLEX,0.8,(0,0,0),4); cv2.putText(c,str(k),(6,28),cv2.FONT_HERSHEY_SIMPLEX,0.8,(255,255,255),2)
    cells.append(c)
while len(cells)%cols: cells.append(np.zeros_like(cells[0]))
rows=[np.hstack(cells[i:i+cols]) for i in range(0,len(cells),cols)]
cv2.imwrite(out,np.vstack(rows),[cv2.IMWRITE_JPEG_QUALITY,88]); print(out)
