"""Meditate ending build 3, stage 1: frames 1-471 from the RAW renders (4 Dec 2026, review ADDENDUM v3 section C).
No frame is shown twice. The fight is native consecutive render frames (no in-betweens: tested, they smear on fast action).
Each hit keeps its impact frame 4 frames before the cut; the old 3-frame freeze on it is now the 3 real frames that follow.
In-betweens (ffmpeg minterpolate, the setting of scripts/edit/swap_rate.py) are used only on the three slow, near-still stretches:
  Z1 (4 in-betweens among its 48 render frames), Z2 (the render repeats every 4th frame: one in-between per 4), the seated wide (10 over 13).
Frames are kept as ffmpeg decodes them (BT.601), the domain the encode keeps, so the file carries the renders' own colour.
Writes work/A_ungraded.npy (471,1280,720,3 uint8 BGR) and work/A_sources.json."""
import sys, json, numpy as np
sys.path.insert(0, '/Users/workhard/avt_work/meditate_2026-11-26/ending_b3/work')
from interp import decode, retime, mids
from rsheet import CLIPS
B = '/Users/workhard/avt_work/meditate_2026-11-26/ending_b3'
C = {k: decode(v) for k, v in CLIPS.items() if k != 'HW'}
for k, v in C.items(): assert len(v) == 97, (k, len(v))
frames, log = [], []
def put(slot, items):
    for src, f in items: frames.append(f); log.append({'clip_frame': len(frames), 'slot': slot, 'source': src})
def native(clip, a, b): return [(f'{clip}:R{i}', C[clip][i]) for i in range(a, b+1)]
# Z1: the freeze, ZF scene 1 = R0..R47 (48 frames) over 52: every render frame untouched, plus 4 in-betweens,
# each placed in the largest step of its quarter (the render moves in a 4-frame rhythm; the step into R(4k+1) is the big one).
ZFc = C['ZF']; z1 = []
Z1_MIDS = (4, 16, 28, 40)
for i in range(48):
    z1.append((f'ZF:R{i}', ZFc[i]))
    if i in Z1_MIDS:
        m, _ = mids(ZFc[i], ZFc[i+1], ZFc[i-1], ZFc[i+2]); z1.append((f'ZF:R{i}.5', m[0]))
put('Z1', z1)
# Z2: eyes open, ZF scene 2. The render shows R(b+2) twice and jumps a double step from R(b) to R(b+1): put the missing frame back.
ZF = C['ZF']; z2 = [('ZF:R53', ZF[53])]
for b in range(55, 76, 4):
    m, _ = mids(ZF[b], ZF[b+1], ZF[b-1], ZF[b+2])
    z2 += [(f'ZF:R{b}', ZF[b]), (f'ZF:R{b}.5', m[0]), (f'ZF:R{b+1}', ZF[b+1]), (f'ZF:R{b+2}', ZF[b+2])]
m, _ = mids(ZF[79], ZF[80], ZF[78], ZF[81]); z2 += [('ZF:R79', ZF[79]), ('ZF:R79.5', m[0])]
put('Z2', z2)
put('X1', native('H1', 28, 59)); put('X2', native('H2', 21, 73)); put('X3', native('H3', 15, 66))
put('X4', native('H4', 8, 59)); put('X5', native('H5', 24, 76))
# X6: two pieces, the cut between them where it was (after 32 frames). After the impact R68 the render has two bad frames
# (R69, R70: the staff shrinks to a short stick); they are dropped and the next three good frames follow.
put('X6', native('H6', 3, 34) + native('H6', 52, 68) + native('H6', 71, 73))
put('X7', native('H7', 14, 65))
# Y1: hit 7 goes on (18), the walk past the fallen men to the cushion (15), seated wide (13). Inner cuts where they were.
# The render's seated wide is almost motionless (frame-to-frame change 0.2-0.9 against 10+ in the walk), which would be a
# new stall: its 10 frames go over 13 and get a slow push-in toward him (6 % over the 13 frames), leading into Y2's close-up.
import cv2
seat, info = retime(C['HW2'][87:97], 13); print('seated retime', info)
PUSH, CX, CY = 0.06, 360.0, 860.0
seat2 = []
for j in range(13):
    sc = 1.0 + PUSH*j/12.0
    M = np.float32([[sc, 0, CX*(1-sc)], [0, sc, CY*(1-sc)]])
    seat2.append(seat[j] if j == 0 else cv2.warpAffine(seat[j], M, (720, 1280), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT))
put('Y1', native('H7', 66, 83) + native('HW2', 41, 55) + [(f'HW2:R{87+j*9/12:.2f} push {1+PUSH*j/12:.3f}', seat2[j]) for j in range(13)])
A = np.stack(frames); assert A.shape == (471, 1280, 720, 3), A.shape
want = {'Z1': 52, 'Z2': 27, 'X1': 32, 'X2': 53, 'X3': 52, 'X4': 52, 'X5': 53, 'X6': 52, 'X7': 52, 'Y1': 46}
for s, n in want.items(): assert sum(1 for l in log if l['slot'] == s) == n, s
np.save(B+'/work/A_ungraded.npy', A); json.dump(log, open(B+'/work/A_sources.json', 'w'))
d = np.array([np.abs(A[i].astype(np.int16)-A[i-1]).mean() for i in range(1, 471)])
print('smallest frame-to-frame differences (clip frame, mean abs):', sorted([(round(float(x), 2), i+2) for i, x in enumerate(d)])[:12])
