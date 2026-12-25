import cv2, sys, numpy as np, json
p=sys.argv[1]; cap=cv2.VideoCapture(p); prev=None; d=[]; n=0
while True:
    ok,f=cap.read()
    if not ok: break
    g=cv2.cvtColor(f,cv2.COLOR_BGR2GRAY).astype(np.float32)
    if prev is not None: d.append(float(np.abs(g-prev).mean()))
    prev=g; n+=1
json.dump(d,open(sys.argv[2],'w'))
print('frames',n)
# print clip frames (1-indexed, the second of the pair) with diff < 0.25
low=[(i+2,round(x,2)) for i,x in enumerate(d) if x<0.25]
print('near-dups (frame, diff to previous):',low)
