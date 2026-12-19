# independent check: frames of the locked v1e single pass (render_verse_v9look_v1e.py, -threads 3, run 13:24 from sf3070; stills in v1e_work/_stills)
# vs the v1e_p single-pass ref md5 (rgb24 bytes) - covers both reader seams (body 3637, head 3651)
import glob, hashlib, json, cv2, numpy as np, os
T = os.path.dirname(os.path.abspath(__file__)); ST = f'{T}/../v1e_work/_stills'
ref = dict((int(a), b) for a, b in (l.split() for l in open(f'{T}/ref_md5.txt')))
R = []
for f in sorted(glob.glob(f'{ST}/full_sf*.png')):
    sf = int(os.path.basename(f)[7:-4])
    if sf not in ref: continue
    im = cv2.imread(f, cv2.IMREAD_UNCHANGED)[..., ::-1]
    R.append([sf, hashlib.md5(np.ascontiguousarray(im).tobytes()).hexdigest() == ref[sf]])
out = dict(frames=len(R), identical=sum(x[1] for x in R), per_frame=R); json.dump(out, open(f'{T}/IDENTITY_v1e_stills.json', 'w'), indent=1); print(out)
