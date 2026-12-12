"""Meditate ending build 3, stage 2: the cushion matched across the generated shots (review ADDENDUM v3 item C2).
Measured in display colour (Lab hue angle / chroma / lightness, 8-bit L): the freeze Z1 22 deg / 37 / 58; the locked Y2 27 / 30 / 49;
hit 1 (X1) in sun 17 / 49 / 124 and in shade 3 / 26 / 55 (a lighter raspberry); the walk 'HW2' -2 / 28 / 58; the seated wide 12 / 29 / 32.
One fixed setting per shot (nothing is estimated per frame, so nothing can flicker); the key is the crimson cushion only, below a row
where nothing else red is; his skin (hue 30+ deg in Lab, low chroma) and the gold trim are outside it. Reads work/A_ungraded.npy, writes work/A_graded.npy."""
import sys, json, numpy as np
sys.path.insert(0, '/Users/workhard/avt_work/meditate_2026-11-26/ending_b3/work')
from cushion import disp, ckey2, cstat, turn
B = '/Users/workhard/avt_work/meditate_2026-11-26/ending_b3'
A = np.load(B+'/work/A_ungraded.npy'); G = A.copy()
#        first, last (clip frames, 1-indexed), key top row, hue turn deg, chroma gain, lightness gain
GRADES = [('X1 hit 1',        80, 111, 780,  8.0, 0.80, 0.65),
          ('Y1 walk',        444, 458, 700, 26.0, 1.10, 1.00),
          ('Y1 seated wide', 459, 471, 700, 14.0, 1.05, 1.40)]
rep = []
for name, a, b, ytop, deg, cg, lg in GRADES:
    before, after = [], []
    for k in range(a, b+1):
        d = disp(A[k-1]); m = ckey2(d, ytop)
        if m.sum() < 300: continue
        G[k-1] = turn(A[k-1], m, deg, cg, lg)
        before.append(cstat(d, m)); after.append(cstat(disp(G[k-1]), m))
    f = lambda r, q: round(float(np.median([x[q] for x in r])), 1)
    line = {'shot': name, 'frames': [a, b], 'graded_frames': len(before), 'setting': {'hue_turn_deg': deg, 'chroma_gain': cg, 'lightness_gain': lg},
            'before': {q: f(before, q) for q in ('L', 'hue_deg', 'chroma')}, 'after': {q: f(after, q) for q in ('L', 'hue_deg', 'chroma')}}
    rep.append(line); print(line)
changed = [int(k+1) for k in range(471) if not np.array_equal(A[k], G[k])]
print('frames changed:', len(changed), 'first', changed[0], 'last', changed[-1])
np.save(B+'/work/A_graded.npy', G); json.dump(rep, open(B+'/work/A_grade_report.json', 'w'), indent=1)
