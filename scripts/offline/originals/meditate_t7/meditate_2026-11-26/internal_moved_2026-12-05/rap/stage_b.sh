#!/bin/zsh
# Rap shot stage B ($0): matte -> prepared frames -> placed (the locked shot's frame 1 fed first) -> relight -> grade.
# usage: stage_b.sh <TAG> <n frames>      (needs rap/TAG/beeble/passes with the merged Beeble passes)
set -e
export PATH=/opt/homebrew/bin:$PATH; N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; B=/Users/workhard/Projects/ai-video-tool/scripts/edit/blender; PY=~/.avt-venv/bin/python
TAG=$1; n=$2; D=$N/rap/$TAG; cd $D; mkdir -p log
rm -rf alpha_pillow perf4k perf4k_ref placed4k
$PY -I $N/rap/build_matte_rap.py $D $D/beeble/passes $n 2>/dev/null
$PY -I $B/prep_performer.py "take_pillow/f_%04d.png" "alpha_pillow/f_%04d.png" perf4k --roll 0 --scale 1 --size 2160x3840 2>&1 | tail -1
mkdir perf4k_ref; ln -s $D/perf4k/p_$(printf %04d $((n+1))).png perf4k_ref/p_0001.png; for i in $(seq 1 $((n+1))); do ln -s $D/perf4k/p_$(printf %04d $i).png perf4k_ref/p_$(printf %04d $((i+1))).png; done
$PY -I $B/level_and_place.py perf4k_ref $W/shot1b/cam/vps_6547_solved.json placed4k --plate 2160,3840,3128.9,1080,1852 --depth 2.2461 --x 1010 --lens-height 1.0 --src 2160x3840 2>&1 | tail -1
$PY -I - $n <<'PYEOF'
import os, sys, json, cv2, numpy as np
n=int(sys.argv[1]); d='placed4k/static_fg/'; os.remove(d+'f_0001.png')
for i in range(2,n+3): os.rename(d+'f_%04d.png'%i, d+'f_%04d.png'%(i-1))
P=json.load(open('placed4k/placement.json')); P['feet_row_per_frame']=P['feet_row_per_frame'][1:]; P['depth_m_per_frame']=P['depth_m_per_frame'][1:]; P['_rap']="placed with the locked shot's frame 1 (here frame n+1) as the reference frame"; json.dump(P,open('placed4k/placement.json','w'),indent=1)
Q=json.load(open('/Volumes/T7/_avt_work/meditate_2026-11-26/him/placed4k/placement.json')); fr=P['feet_row_per_frame']
print('scale %.7f locked %.7f; feet row frames 1-%d: %.2f to %.2f; locked %.2f'%(P['scale'],Q['scale'],n,min(fr[:n]),max(fr[:n]),Q['feet_row_per_frame'][0]))
a=cv2.imread(d+'f_%04d.png'%(n+1),cv2.IMREAD_UNCHANGED).astype(np.int32); b=cv2.imread('/Volumes/T7/_avt_work/meditate_2026-11-26/him/placed4k/static_fg/f_0001.png',cv2.IMREAD_UNCHANGED).astype(np.int32); print('placed frame %d vs the locked shot frame 1: max difference %d of 65535'%(n+1,np.abs(a-b).max()))
PYEOF
rm -rf perf4k_ref; find . -name '._*' -delete; echo PLACED
cd $N/integrate
$PY -I relight_plate.py $W/beeble_test/relight/model.npz $D/beeble/passes $D/take_pillow $D/placed4k/static_fg $N/relight_sunB/take_to_placed_H.npy $N/integrate/fold_dump.npy 1 $n $D/rel --rim-dir 0.5,0.77 --sun-colour 0.85,1.0,1.14 > $D/log/rel.log 2>&1
echo RELIT; tail -3 $D/log/rel.log
$PY -I apply_grade_placed.py $D/rel $D/placed4k/static_fg $N/relight_sunB/take_to_placed_H.npy $D/static_fg_d1 1 $n --sat 0.8 --pillow-soft 2.0 --pillow-sat 0.85 > $D/log/grade.log 2>&1
echo GRADED; tail -3 $D/log/grade.log
