"""Meditate ending build 3: checks on the finished file against the locked v4 and the raw renders. usage: check_b3.py <new mp4>"""
import cv2, numpy as np, json, sys
sys.path.insert(0, '/Users/workhard/avt_work/meditate_2026-11-26/ending_b3/work')
from rsheet import load, CLIPS
W = '/Users/workhard/avt_work/meditate_2026-11-26'; B = W+'/ending_b3'; new = sys.argv[1]
N = load(new); O = load(W+'/renders_perfmatch_2026-12-04/ending_graded_v4_zoomout_continuous.mp4'); log = json.load(open(B+'/work/A_sources.json'))
assert len(N) == 531 and len(O) == 531
d = lambda F: np.array([np.abs(F[i].astype(np.int16)-F[i-1]).mean() for i in range(1, 531)])
dn, do = d(N), d(O); thr = 0.6
rep = {'file': new, 'frames': len(N),
       'repeat_frames_locked_v4': [i+2 for i in range(470) if do[i] < thr], 'repeat_frames_new': [i+2 for i in range(470) if dn[i] < thr],
       'smallest_changes_new': sorted([(round(float(dn[i]), 2), i+2) for i in range(470)])[:6]}
# every shot boundary of the old file must still be a boundary at the same frame: the change INTO these frames, old and new
bounds = [53, 80, 112, 165, 217, 269, 322, 354, 374, 444, 459, 472]
rep['change_into_boundary_frames'] = {str(b): {'locked_v4': round(float(do[b-2]), 1), 'new': round(float(dn[b-2]), 1)} for b in bounds}
rep['slot_first_sources'] = {str(b): log[b-1]['source'] for b in bounds if b <= 471}
rep['y2_max_abs_difference'] = max(int(np.abs(N[i].astype(np.int16)-O[i]).max()) for i in range(471, 531))
R = {k: load(v) for k, v in CLIPS.items() if k != 'HW'}; off = []
for k in range(5, 440, 23):
    c, r = log[k-1]['source'].split(':R')
    if '.' in r or ' ' in r or (80 <= k <= 111): continue
    off.append((N[k-1].astype(np.int16)-R[c][int(r)]).reshape(-1, 3).mean(0))
rep['colour_offset_new_vs_raw_render_BGR'] = [round(float(x), 2) for x in np.mean(off, 0)]
off = [(O[k-1].astype(np.int16)-R['H1'][43]).reshape(-1, 3).mean(0) for k in (94,)]
rep['colour_offset_locked_v4_vs_raw_render_BGR_hit1'] = [round(float(x), 2) for x in off[0]]
json.dump(rep, open(new.replace('.mp4', '_checks.json'), 'w'), indent=1)
for k, v in rep.items(): print(k, v)
