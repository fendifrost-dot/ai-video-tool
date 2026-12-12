#!/bin/zsh
# Y2 / Z1: matte -> his prepared frames -> placed frames, with the LOCKED shot's frame 1 (here frame 63) fed to
# level_and_place.py first (that tool fixes scale and seat from the first frame it sees; s05/place_s05.sh).
# Output frames 1-62 = take frames 4191-4252; frame 63 = the locked shot's frame 1, kept only as the check.
set -e
export PATH=/opt/homebrew/bin:$PATH; N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; B=/Users/workhard/Projects/ai-video-tool/scripts/edit/blender; PY=~/.avt-venv/bin/python; cd $N/z2
rm -rf alpha_pillow perf4k perf4k_ref placed4k
$PY -I build_matte_z2.py $N/z2/beeble/passes_k0446_0472 $N/z2/alpha_pillow 2>/dev/null
$PY -I $B/prep_performer.py "take_pillow/f_%04d.png" "alpha_pillow/f_%04d.png" perf4k --roll 0 --scale 1 --size 2160x3840 2>&1 | tail -1
mkdir perf4k_ref; ln -s $N/z2/perf4k/p_0028.png perf4k_ref/p_0001.png; for i in $(seq 1 28); do ln -s $N/z2/perf4k/p_$(printf %04d $i).png perf4k_ref/p_$(printf %04d $((i+1))).png; done
$PY -I $B/level_and_place.py perf4k_ref $W/shot1b/cam/vps_6547_solved.json placed4k --plate 2160,3840,3128.9,1080,1852 --depth 2.2461 --x 1010 --lens-height 1.0 --src 2160x3840 2>&1 | tail -1
$PY -I - <<'PYEOF'
import os, json, cv2, numpy as np
d='placed4k/static_fg/'; os.remove(d+'f_0001.png')
for i in range(2,30): os.rename(d+'f_%04d.png'%i, d+'f_%04d.png'%(i-1))
P=json.load(open('placed4k/placement.json')); P['feet_row_per_frame']=P['feet_row_per_frame'][1:]; P['depth_m_per_frame']=P['depth_m_per_frame'][1:]; P['_z2']="placed with the locked shot's frame 1 (here frame 28) as the reference frame"; json.dump(P,open('placed4k/placement.json','w'),indent=1)
Q=json.load(open('/Volumes/T7/_avt_work/meditate_2026-11-26/him/placed4k/placement.json')); fr=P['feet_row_per_frame']
print('scale Z2 %.7f locked %.7f; feet row frames 1-27: %.2f to %.2f; locked %.2f'%(P['scale'],Q['scale'],min(fr[:27]),max(fr[:27]),Q['feet_row_per_frame'][0]))
a=cv2.imread(d+'f_0028.png',cv2.IMREAD_UNCHANGED).astype(np.int32); b=cv2.imread('/Volumes/T7/_avt_work/meditate_2026-11-26/him/placed4k/static_fg/f_0001.png',cv2.IMREAD_UNCHANGED).astype(np.int32); print('placed frame 28 vs the locked shot frame 1: max difference %d of 65535'%np.abs(a-b).max())
PYEOF
rm -rf perf4k_ref; find . -name '._*' -delete; echo PLACED
