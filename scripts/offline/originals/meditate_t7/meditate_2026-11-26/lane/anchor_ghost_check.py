"""Does the model's copy of him (the size anchor in the plate) show anywhere outside his real cut-out? $0.
usage: anchor_ghost_check.py <room_dir f_####.png> <placed/static_fg dir> <clean_plate_1080.png> [--fix <out_dir>] [--band 40]
Per frame, in a band --band px round his real matte: pixels of the fight frame that are robe-teal (a hue the hall and
the fighters do not have) are the anchor showing past him. Printed: how many, on which frames. --fix writes the room
frames with exactly those pixels (grown 3 px) taken from the clean empty plate; nothing else is touched."""
import argparse, os, glob
import numpy as np, cv2
ap = argparse.ArgumentParser(); ap.add_argument("room"); ap.add_argument("fg"); ap.add_argument("clean"); ap.add_argument("--fix", default=""); ap.add_argument("--band", type=int, default=40)
A = ap.parse_args(); clean = cv2.imread(A.clean)
files = sorted(glob.glob(os.path.join(A.room, "f_*.png"))); ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * A.band + 1, 2 * A.band + 1))
if A.fix: os.makedirs(A.fix, exist_ok=True)
tot = []; worst = (0, 0)
for k, p in enumerate(files, 1):
    im = cv2.imread(p); a = cv2.imread(os.path.join(A.fg, f"f_{k:04d}.png"), cv2.IMREAD_UNCHANGED)[..., 3]
    real = a > 6554                                             # alpha > 0.1
    band = (cv2.dilate(real.astype(np.uint8), ker) > 0) & ~(a > 58982)        # round him, not under his solid matte
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)                   # H 0-179
    teal = (hsv[..., 0] > 78) & (hsv[..., 0] < 100) & (hsv[..., 1] > 90) & (hsv[..., 2] > 40)
    ghost = teal & band & ~real
    n = int(ghost.sum()); tot.append(n)
    if n > worst[0]: worst = (n, k)
    if A.fix:
        if n:
            g = cv2.dilate(ghost.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))) > 0
            im = im.copy(); im[g] = clean[g]
        cv2.imwrite(os.path.join(A.fix, f"f_{k:04d}.png"), im)
t = np.array(tot)
print(f"frames {len(t)}; robe-teal pixels outside his cut-out: total {int(t.sum())}, frames with any {int((t > 0).sum())}, frames with over 50 {int((t > 50).sum())}, worst {worst[0]} px on frame {worst[1]}" + ("; fixed frames written" if A.fix else ""))
