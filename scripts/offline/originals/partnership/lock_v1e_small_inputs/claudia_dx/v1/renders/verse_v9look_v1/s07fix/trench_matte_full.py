"""S07 fix: RVM (resnet50, downsample 0.5, same as v6work/trench_matte.py; matting only) on the S07u retime plate frames the v9 matte misses
(0-49, 144-153). Joined with the existing v9 matte (50-143 kept bit-identical). Recurrent state warmed through overlaps so the joins are continuous."""
import sys, json, numpy as np, torch
R = '/workspace/partnership/second_half'
sys.path.insert(0, f'{R}/matte_real/rvm_repo')
from model import MattingNetwork
torch.set_num_threads(8)
m = MattingNetwork('resnet50').eval(); m.load_state_dict(torch.load(f'{R}/matte_real/rvm_resnet50.pth', map_location='cpu'))
P = np.memmap(f'{R}/animator/final_v3/_work/plate_S07u_rt154_1280.rgb', np.uint8, 'r', shape=(154, 720, 1280, 3))
OLD = np.load(f'{R}/claudia_dx/v6work/trench_alpha_S07rt_1280.npy', mmap_mode='r')
D = f'{R}/claudia_dx/v1/renders/verse_v9look_v1/s07fix'
def run(seq):
    rec = [None] * 4; res = {}
    with torch.no_grad():
        for i in seq:
            x = torch.from_numpy(np.asarray(P[i]).astype(np.float32) / 255).permute(2, 0, 1)[None]
            fgr, pha, *rec = m(x, *rec, downsample_ratio=0.5)
            res[i] = (pha[0, 0].clamp(0, 1).numpy() * 255 + 0.5).astype(np.uint8)
    return res
# A: warm up backwards 29..1, then forward 0..63 (overlap 50-63 with the v9 matte)
A = run(list(range(29, 0, -1)) + list(range(0, 64))); print('A done', flush=True)
# B: warm from 120 forward through 153 (overlap 120-143)
B = run(list(range(120, 154))); print('B done', flush=True)
out = np.array(OLD).copy()
for i in range(0, 50): out[i] = A[i]
for i in range(144, 154): out[i] = B[i]
np.save(f'{D}/trench_alpha_S07rt_1280_full.npy', out)
mad = lambda a, b: round(float(np.abs(a.astype(np.float32) - b.astype(np.float32)).mean() / 255), 5)
rep = dict(source='animator/final_v3/_work/plate_S07u_rt154_1280.rgb (154 frames, S07 uses idx = sf-4238, 0..153)', settings='RVM resnet50, downsample_ratio 0.5, uint8 alpha 1280x720 (as v6work/trench_matte.py)',
    kept_from_v9='50-143 (bit-identical)', new=['0-49 (warm 29->1 backwards, then forward)', '144-153 (warm from 120)'],
    overlap_new_vs_v9_mad=dict(A={i: mad(A[i], OLD[i]) for i in range(50, 64)}, B={i: mad(B[i], OLD[i]) for i in range(120, 144, 4)}),
    join_49new_vs_50v9=mad(out[49], out[50]), typical_v9_50_51=mad(OLD[50], OLD[51]), typical_new_48_49=mad(out[48], out[49]),
    join_143v9_vs_144new=mad(out[143], out[144]), typical_v9_142_143=mad(OLD[142], OLD[143]), typical_new_144_145=mad(out[144], out[145]),
    fig_px_by_frame={i: int((out[i] > 128).sum()) for i in range(0, 154, 6)}, empty_frames=[i for i in range(154) if (out[i] > 128).sum() < 1000])
json.dump(rep, open(f'{D}/matte_join.json', 'w'), indent=1); print(json.dumps(rep, indent=0))
