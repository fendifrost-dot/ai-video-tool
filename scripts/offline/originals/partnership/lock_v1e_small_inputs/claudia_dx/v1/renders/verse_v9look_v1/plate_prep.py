"""Verse storm plates: slot retime (OpenCV DIS optical flow, single-source forward warp of the nearest source frame by its fractional time; no blending,
no duplicated/dropped frames; same method as Animator v3 #14) + trench-figure matte (RVM resnet50, segmentation only). $0, nothing generated."""
import sys, json, subprocess, numpy as np, cv2, torch
R = '/workspace/partnership/second_half'; OUT = f'{R}/claudia_dx/v1/renders/verse_v9look_v1/_plates'
sys.path.insert(0, f'{R}/matte_real/rvm_repo'); from model import MattingNetwork
SLOTS = json.load(open(f'{OUT}/../slots.json'))['slots']
def load(name):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{R}/inputs/storm/{name}.mp4', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(b, np.uint8).reshape(-1, 720, 1280, 3)
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
gy, gx = np.mgrid[0:720, 0:1280].astype(np.float32)
torch.set_num_threads(int(sys.argv[2]) if len(sys.argv) > 2 else 8)
m = MattingNetwork('resnet50').eval(); m.load_state_dict(torch.load(f'{R}/matte_real/rvm_resnet50.pth', map_location='cpu'))
for s in SLOTS:
    if sys.argv[1] != 'all' and s['id'] not in sys.argv[1].split(','): continue
    if s.get('reuse'): continue
    src = load(s['plate']); a, b = s['src_range']; N = s['sf1'] - s['sf0'] + 1
    P = np.lib.format.open_memmap(f"{OUT}/{s['id']}_rt.npy", 'w+', np.uint8, (N, 720, 1280, 3))
    Al = np.lib.format.open_memmap(f"{OUT}/{s['id']}_trench_alpha.npy", 'w+', np.uint8, (N, 720, 1280))
    flows = {}; rec = [None] * 4
    for j in range(N):
        t = a + (b - a) * j / max(N - 1, 1); i0 = int(np.floor(t)); fr = t - i0
        if fr < 1e-4 or i0 >= b: P[j] = src[min(i0, b)]
        else:
            if i0 not in flows:
                flows = {i0: dis.calc(cv2.cvtColor(src[i0], cv2.COLOR_RGB2GRAY), cv2.cvtColor(src[i0 + 1], cv2.COLOR_RGB2GRAY), None)}
            f = flows[i0]; P[j] = cv2.remap(src[i0], gx - fr * f[..., 0], gy - fr * f[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        if s.get('figure', True):
            with torch.no_grad():
                x = torch.from_numpy(np.asarray(P[j]).astype(np.float32) / 255).permute(2, 0, 1)[None]
                fgr, pha, *rec = m(x, *rec, downsample_ratio=0.5)
                Al[j] = (pha[0, 0].clamp(0, 1).numpy() * 255 + 0.5).astype(np.uint8)
        if j % 40 == 0: print(s['id'], j, '/', N, flush=True)
    P.flush(); Al.flush(); open(f"{OUT}/{s['id']}.done", 'w').write(str(N)); print('done', s['id'], N, flush=True)
