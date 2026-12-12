"""Meditate ending build 3, stage 1: frames 1-471 from the RAW renders (4 Dec 2026, review ADDENDUM v3 section C).
No frame is shown twice. The fight is native consecutive render frames (no in-betweens: tested, they smear on fast action).
Each hit keeps its impact frame 4 frames before the cut; the old 3-frame freeze on it is now the 3 real frames that follow.
In-betweens (ffmpeg minterpolate, the setting of scripts/edit/swap_rate.py) are used only on the three slow, near-still stretches:
  Z1 (4 in-betweens among its 48 render frames), Z2 (the render repeats every 4th frame: one in-between per 4), the seated wide (10 over 13).
Frames are kept as ffmpeg decodes them (BT.601), the domain the encode keeps, so the file carries the renders' own colour.
Writes work/A_ungraded.npy (471,1280,720,3 uint8 BGR) and work/A_sources.json."""
# Ported from originals/meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/ending_b3/build_b3_frames.py
# Usage: python build_b3_frames.py --shot examples/build_b3_frames.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
shot, _args = settings.load("meditate_ending", "build_b3_frames")
MS, S = shot.method, shot.free
import sys, json, numpy as np
from b3_interp import decode, retime, mids
CLIPS = {}
for k_, v_ in S["clips"].items():
    q_ = Path(v_) if Path(v_).is_absolute() else shot.work / v_
    if not q_.exists(): raise SystemExit("clip %s not found: %s" % (k_, q_))
    CLIPS[k_] = str(q_)
OUT_NPY, OUT_JSON = str(shot.out("out_npy")), str(shot.out("out_sources_json"))
C = {k: decode(v) for k, v in CLIPS.items()}
for k, v in C.items(): assert len(v) == S['clip_frames'], (k, len(v))
frames, log = [], []
def put(slot, items):
    for src, f in items: frames.append(f); log.append({'clip_frame': len(frames), 'slot': slot, 'source': src})
def native(clip, a, b): return [(f'{clip}:R{i}', C[clip][i]) for i in range(a, b+1)]
# Z1: the freeze, ZF scene 1 = R0..R47 (48 frames) over 52: every render frame untouched, plus 4 in-betweens,
# each placed in the largest step of its quarter (the render moves in a 4-frame rhythm; the step into R(4k+1) is the big one).
ZFc = C['ZF']; z1 = []
Z1_MIDS = tuple(S["z1_inbetweens_after"])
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
for slot_, parts_ in S['fight_slots']: put(slot_, [it for c_, a_, b_ in parts_ for it in native(c_, a_, b_)])
# X6: two pieces, the cut between them where it was (after 32 frames). After the impact R68 the render has two bad frames
# (R69, R70: the staff shrinks to a short stick); they are dropped and the next three good frames follow.
# Y1: hit 7 goes on (18), the walk past the fallen men to the cushion (15), seated wide (13). Inner cuts where they were.
# The render's seated wide is almost motionless (frame-to-frame change 0.2-0.9 against 10+ in the walk), which would be a
# new stall: its 10 frames go over 13 and get a slow push-in toward him (6 % over the 13 frames), leading into Y2's close-up.
import cv2
seat, info = retime(C['HW2'][S['seated_first']:S['seated_last'] + 1], S['seated_frames']); print('seated retime', info)
PUSH, CX, CY = S['seated_push'], S['seated_centre'][0], S['seated_centre'][1]
seat2 = []
for j in range(S['seated_frames']):
    sc = 1.0 + PUSH*j/(S['seated_frames']-1.0)
    M = np.float32([[sc, 0, CX*(1-sc)], [0, sc, CY*(1-sc)]])
    seat2.append(seat[j] if j == 0 else cv2.warpAffine(seat[j], M, (720, 1280), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT))
put('Y1', [it for c_, a_, b_ in S['y1_native'] for it in native(c_, a_, b_)] + [(f"HW2:R{S['seated_first']+j*(S['seated_last']-S['seated_first'])/(S['seated_frames']-1):.2f} push {1+PUSH*j/(S['seated_frames']-1):.3f}", seat2[j]) for j in range(S['seated_frames'])])
A = np.stack(frames); TOTAL = sum(S['slot_frames'].values()); assert A.shape == (TOTAL, 1280, 720, 3), A.shape
want = S['slot_frames']
for s, n in want.items(): assert sum(1 for l in log if l['slot'] == s) == n, s
np.save(OUT_NPY, A); json.dump(log, open(OUT_JSON, 'w'))
d = np.array([np.abs(A[i].astype(np.int16)-A[i-1]).mean() for i in range(1, TOTAL)])
print('smallest frame-to-frame differences (clip frame, mean abs):', sorted([(round(float(x), 2), i+2) for i, x in enumerate(d)])[:12])
