import json, math, numpy as np
RV='/workspace/director/hyenas_hype/review_v4'
# slot table: Director SLOTS (wide shot, wide T0, first/last preview frame) + close-up take (handoff table: first-frame verse time)
SLOTS=[('S1','v01.40',1.400,45,116,'v01.40',1.386),('S2','v06.62',6.617,199,225,'v06.62',6.596),('S3','v11.10',11.100,333,446,'v11.10',11.096),
       ('S4','v18.73',18.733,566,616,'v18.73',18.723),('S5','v26.13',26.133,786,840,'v26.14',26.139),('S6','v30.13',30.133,905,958,'v30.13',30.141),
       ('S7','v35.72',35.717,1073,1120,'v35.72',35.725),('S8','v41.53',41.533,1246,1341,'v41.53',41.518)]
NCU={'v01.40':69,'v06.62':37,'v11.10':98,'v18.73':57,'v26.14':57,'v30.13':57,'v35.72':52,'v41.53':90}
NW={'v01.40':69,'v06.62':37,'v11.10':98,'v18.73':57,'v26.13':57,'v30.13':57,'v35.72':52,'v41.53':90}
def wide_f(T0,p,n): return min(max(int(round((p/30-T0)*24)),0),n-1)
def cu_f(T0,p,n): return min(max(int(round((p/30-T0)*24)),0),n-1)
def ss(t): t=min(max(t,0.0),1.0); return t*t*(3-2*t)
SNAP_SLOTS={'S2':(76,0),'S5':(53,0),'S6':(54,1),'S7':(59,1)}   # bottom B = c010 snap (start frame, mirrored)
def snap_frame(slot,a,p): s0,_=SNAP_SLOTS[slot]; return min(s0+int(math.floor((p-a)*24/30+1e-6)),96)
def snap_win(f): u=ss((f-53)/43); return (0.0,300+200*u,720.0)
def src_of(name):
    for t in ('seg17','seg20','seg12','seg18','seg23','iv3','c010'):
        if f' {t} ' in f' {name} ': return t
    return None
