# head/face box per source frame from OWLv2 detections (eyes+nose core, face, head)
import json, numpy as np
def inside(b,B,m=0.15):
    w,h=B[2]-B[0],B[3]-B[1]; cx,cy=(b[0]+b[2])/2,(b[1]+b[3])/2; return B[0]-m*w<=cx<=B[2]+m*w and B[1]-m*h<=cy<=B[3]+m*h
def area(b): return max(0,b[2]-b[0])*max(0,b[3]-b[1])
def head_box(dets,minscore=0.04):
    if not dets: return None,'none'
    best=lambda q:sorted([d for d in dets if d[1]==q],key=lambda d:-d[0])
    F=best("a hyena's face"); Hd=best("the head of a hyena")
    cand=[d for d in (F[:1]+Hd[:1]) if d[0]>=minscore]
    if not cand: return None,'lowscore'
    box=max(cand,key=lambda d:d[0])[2]
    eyes=[d for d in best("a hyena's eye") if inside(d[2],box)][:2]; nose=[d for d in best("a hyena's nose")+best("a hyena's snout") if inside(d[2],box)][:1]
    parts=[d[2] for d in eyes+nose]
    if len(parts)>=2:
        c=[min(p[0] for p in parts),min(p[1] for p in parts),max(p[2] for p in parts),max(p[3] for p in parts)]; cw,ch=c[2]-c[0],c[3]-c[1]
        H=[c[0]-0.3*cw,c[1]-0.6*ch,c[2]+0.3*cw,c[3]+0.9*ch]
        # face = brow-eyes-snout-mouth (not the ears); never larger than OWL's face box
        H=[max(H[0],box[0]-0.05*cw),max(H[1],box[1]-0.05*ch),min(H[2],box[2]+0.05*cw),min(H[3],box[3]+0.05*ch)]
        return H,'core'
    w,h=box[2]-box[0],box[3]-box[1]
    if h>1.35*w and nose:   # body-inclusive box: cut at the snout
        n=nose[0][2]; return [box[0],box[1],box[2],min(box[3],n[3]+0.3*w)],'face_cut'
    return box,'face'
