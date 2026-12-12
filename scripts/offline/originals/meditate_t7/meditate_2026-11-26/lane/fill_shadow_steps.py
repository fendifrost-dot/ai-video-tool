"""Fill the shadow frames a stepped shadow pass skipped, $0: frame i between two rendered frames a < i < b is their
blend by time, in the files' own values. Only the shadow pass (his soft shadow on the seat); never a matte.
usage: fill_shadow_steps.py <shadow_dir> <frames N>"""
import sys, os, cv2, numpy as np
D, N = sys.argv[1], int(sys.argv[2])
have = [i for i in range(1, N + 1) if os.path.exists(os.path.join(D, f"s_{i:04d}.png"))]
assert have and have[0] == 1 and have[-1] == N, ("first and last frame must be rendered", have[:3], have[-3:])
rd = lambda i: cv2.imread(os.path.join(D, f"s_{i:04d}.png"), cv2.IMREAD_UNCHANGED).astype(np.float32)
made = 0
for a, b in zip(have, have[1:]):
    if b - a < 2: continue
    A, B = rd(a), rd(b)
    for i in range(a + 1, b):
        t = (i - a) / (b - a); cv2.imwrite(os.path.join(D, f"s_{i:04d}.png"), ((1 - t) * A + t * B).round().astype(np.uint16)); made += 1
print("rendered", len(have), "blended", made, "largest gap", max(b - a for a, b in zip(have, have[1:])))
