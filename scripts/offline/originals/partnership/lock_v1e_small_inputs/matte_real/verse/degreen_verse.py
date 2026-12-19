# body_v2 step for the verse: the SAME quilt/backdrop removal as ../degreen.py (removes only), on the same continuous c1->c2 RGB stream
import os, sys, subprocess, json, numpy as np, cv2
os.environ['VSHOT'] = 'body'; sys.argv = ['x', 'body']
import rvm_verse_lib as RV
W, H = 3840, 2160; ind = 'alpha16_body_verse_raw'; outd = 'alpha16_body_v2_verse'; os.makedirs(outd, exist_ok=True)
p = subprocess.Popen(RV.src_cmd('bgr24'), stdout=subprocess.PIPE, bufsize=W * H * 3)
E = lambda k: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
log = []; i = 0
while True:
    b = p.stdout.read(W * H * 3)
    if len(b) < W * H * 3: break
    f = RV.f_first + RV.off + i; i += 1
    if i <= RV.WARM: continue
    fg = np.frombuffer(b, np.uint8).reshape(H, W, 3)
    al = cv2.imread(f'{ind}/alpha_{f:05d}.png', cv2.IMREAD_UNCHANGED).astype(np.float32)
    hsv = cv2.cvtColor(fg, cv2.COLOR_BGR2HSV)
    green = ((hsv[..., 0] > 30) & (hsv[..., 0] < 88) & (hsv[..., 1] > 40) & (hsv[..., 2] > 20)).astype(np.uint8)
    green = cv2.morphologyEx(green, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    keep = 1 - cv2.GaussianBlur(cv2.dilate(green, np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 2.4)
    a = al * keep; solid = (a > 32767).astype(np.uint8)
    ff = solid.copy(); cv2.floodFill(ff, np.zeros((H + 2, W + 2), np.uint8), (0, 0), 2); hole = cv2.dilate((ff == 0).astype(np.uint8), np.ones((13, 13), np.uint8)) > 0
    a[hole] = al[hole]; solid = (a > 32767).astype(np.uint8)
    body = cv2.morphologyEx(solid, cv2.MORPH_OPEN, E(17))
    c, lab, st, _ = cv2.connectedComponentsWithStats(body)
    if c > 1:
        big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
        reach = cv2.GaussianBlur(cv2.dilate((lab == big).astype(np.uint8), E(41)).astype(np.float32), (0, 0), 2.0)
        a = a * reach
    o = np.clip(a, 0, 65535).astype(np.uint16)
    cv2.imwrite(f'{outd}/alpha_{f:05d}.png', o, [cv2.IMWRITE_PNG_COMPRESSION, 3])
    log.append((f, int((al > 32767).sum()) - int((o > 32767).sum())))
    if i % 96 == 0: print('degreen', f, flush=True)
json.dump(log, open('degreen_verse_log.json', 'w')); r = np.array([l[1] for l in log]); print('solid px removed median', np.median(r), 'max', r.max())
