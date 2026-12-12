# $0 local RVM (same model/settings as rvm_run.py: resnet50, downsample 0.125, recurrent warm-up), run CONTINUOUSLY across the c1->c2 seam
import sys, os, time, subprocess, json, numpy as np, cv2
shot = os.environ.get('VSHOT') or sys.argv[1]
R = json.load(open('register.json'))
CFG = {'head': ('head_c1_file242.0', 'head_c2_file268.0', -2789, 'alpha16_head_verse'), 'body': ('body_c1_file054.0', 'body_c2_file080.0', 1711, 'alpha16_body_verse_raw')}
c1, c2, off, outdir = CFG[shot]; os.makedirs(outdir, exist_ok=True)
a0 = R[c1]['chunk_frame0_file_frame_adopted']; b0 = R[c2]['chunk_frame0_file_frame_adopted']; seam = R['_seams'][shot]['seam_file_frame']
SONG0, SONG1, WARM = 3070, 4247, 29                   # 3070..4223 delivered; 4224..4247 only for the continuity check vs the existing matte
f_first = SONG0 - off - WARM; f_last = SONG1 - off
def src_cmd(pix):
    fc = (f"[0:v]select='between(n\\,{f_first - a0}\\,{seam - 1 - a0})',setpts=N/24/TB[p1];"
          f"[1:v]select='between(n\\,{seam - b0}\\,{f_last - b0})',setpts=N/24/TB[p2];[p1][p2]concat=n=2:v=1:a=0,setpts=N/24/TB,format={pix}[o]")
    return ['ffmpeg', '-v', 'error', '-i', f'../src_verse/{c1}.mov', '-i', f'../src_verse/{c2}.mov', '-filter_complex', fc, '-map', '[o]', '-vsync', '0', '-f', 'rawvideo', '-']
if __name__ == '__main__':
    import torch; sys.path.insert(0, '../rvm_repo'); from model import MattingNetwork; torch.set_num_threads(int(sys.argv[2]))
    m = MattingNetwork('resnet50').eval(); m.load_state_dict(torch.load('../rvm_resnet50.pth', map_location='cpu'))
    W, H = 3840, 2160; p = subprocess.Popen(src_cmd('rgb48le'), stdout=subprocess.PIPE, bufsize=W * H * 6)
    rec = [None] * 4; i = 0; t0 = time.time()
    with torch.no_grad():
        while True:
            b = p.stdout.read(W * H * 6)
            if len(b) < W * H * 6: break
            x = torch.from_numpy(np.frombuffer(b, np.uint16).reshape(H, W, 3).astype(np.float32) / 65535.).permute(2, 0, 1)[None]
            fgr, pha, *rec = m(x, *rec, downsample_ratio=0.125)
            if i >= WARM:
                cv2.imwrite(f'{outdir}/alpha_{f_first + off + i:05d}.png', (pha[0, 0].clamp(0, 1).numpy() * 65535 + 0.5).astype(np.uint16), [cv2.IMWRITE_PNG_COMPRESSION, 3])
            i += 1
            if i % 48 == 0: print(shot, i, 'frames', round((time.time() - t0) / i, 2), 's/f', flush=True)
    print('done', shot, i - WARM, 'frames', round(time.time() - t0), 's', flush=True)
