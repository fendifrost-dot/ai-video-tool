"""Meditate ending build 3: checks on the finished file against the locked v4 and the raw renders. usage: check_b3.py <new mp4>"""
# Ported from originals/meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/ending_b3/check_b3.py
# Usage: python check_b3.py --shot examples/check_b3.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
shot, _args = settings.load("meditate_ending", "check_b3")
MS, S = shot.method, shot.free
import cv2, numpy as np, json, sys
from b3_load import load
CLIPS = {}
for k_, v_ in S["clips"].items():
    q_ = Path(v_) if Path(v_).is_absolute() else shot.work / v_
    if not q_.exists(): raise SystemExit("clip %s not found: %s" % (k_, q_))
    CLIPS[k_] = str(q_)
new = str(shot.path('new_video')); REPORT = str(shot.out('out_report_json'))
N = load(new); O = load(str(shot.path('locked_video'))); log = json.load(open(str(shot.path('sources_json'))))
TOTAL = S['total_frames']; SPLIT = S['locked_from_frame'] - 1; assert len(N) == TOTAL and len(O) == TOTAL, (len(N), len(O))
d = lambda F: np.array([np.abs(F[i].astype(np.int16)-F[i-1]).mean() for i in range(1, TOTAL)])
dn, do = d(N), d(O); thr = MS['repeat_threshold']
rep = {'file': new, 'frames': len(N),
       'repeat_frames_locked_v4': [i+2 for i in range(SPLIT-1) if do[i] < thr], 'repeat_frames_new': [i+2 for i in range(SPLIT-1) if dn[i] < thr],
       'smallest_changes_new': sorted([(round(float(dn[i]), 2), i+2) for i in range(SPLIT-1)])[:6]}
# every shot boundary of the old file must still be a boundary at the same frame: the change INTO these frames, old and new
bounds = S['boundaries']
rep['change_into_boundary_frames'] = {str(b): {'locked_v4': round(float(do[b-2]), 1), 'new': round(float(dn[b-2]), 1)} for b in bounds}
rep['slot_first_sources'] = {str(b): log[b-1]['source'] for b in bounds if b <= SPLIT}
rep['y2_max_abs_difference'] = max(int(np.abs(N[i].astype(np.int16)-O[i]).max()) for i in range(SPLIT, TOTAL))
R = {k: load(v) for k, v in CLIPS.items()}; off = []
for k in range(*S['colour_sample_range'], MS['colour_sample_stride']):
    c, r = log[k-1]['source'].split(':R')
    if '.' in r or ' ' in r or (S['graded_span'][0] <= k <= S['graded_span'][1]): continue
    off.append((N[k-1].astype(np.int16)-R[c][int(r)]).reshape(-1, 3).mean(0))
rep['colour_offset_new_vs_raw_render_BGR'] = [round(float(x), 2) for x in np.mean(off, 0)]
off = [(O[k-1].astype(np.int16)-R[S['locked_ref'][1]][S['locked_ref'][2]]).reshape(-1, 3).mean(0) for k in (S['locked_ref'][0],)]
rep['colour_offset_locked_v4_vs_raw_render_BGR_hit1'] = [round(float(x), 2) for x in off[0]]
json.dump(rep, open(REPORT, 'w'), indent=1)
for k, v in rep.items(): print(k, v)
