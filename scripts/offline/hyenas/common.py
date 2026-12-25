# Port of originals/hyenas/.../full_v3/work/common.py (slot tables and box paths now come from the shot file)
# Maths unchanged. Locked numbers: method_settings/; per-shot values: --shot (see README.md).
import math
def wide_f(T0,p,n): return min(max(int(round((p/30-T0)*24)),0),n-1)
def cu_f(T0,p,n): return min(max(int(round((p/30-T0)*24)),0),n-1)
def ss(t): t=min(max(t,0.0),1.0); return t*t*(3-2*t)
def snap_frame(snap_slots,slot,a,p): s0,_=snap_slots[slot]; return min(s0+int(math.floor((p-a)*24/30+1e-6)),96)
def snap_win(f): u=ss((f-53)/43); return (0.0,300+200*u,720.0)
def src_of(name):
    for t in ('seg17','seg20','seg12','seg18','seg23','iv3','c010'):
        if f' {t} ' in f' {name} ': return t
    return None
