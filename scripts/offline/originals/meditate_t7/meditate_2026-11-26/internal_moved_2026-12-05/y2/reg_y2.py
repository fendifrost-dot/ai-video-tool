"""The AF video registered to the AF still's 4K frame (lane/prep_room.py's rule: ONE affine for the clip, the camera is
locked), $0. 4 Dec 2026. Differences from prep_room.py: the affine is measured on a LATE frame (the dust has settled
there; on frame 1 dust hangs in front of the left rack) and checked on frame 1 and the last frame; no colour gain (the
plate builder brings the video to the still's tone locally); also writes clean_late.png = the median of the late frames
(the place with the dust settled), the reference the dust layer is read against.
usage: reg_y2.py <clip.mp4> <still 2160x3840 png> <out dir> <frames to write> [--roi x0,y0,x1,y1] [--late a,b]"""
import sys, os, json, subprocess, numpy as np, cv2
clip, plate_p, out, NW = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]); opt = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
os.makedirs(out, exist_ok=True); plate = cv2.imread(plate_p); H, W = plate.shape[:2]
raw = subprocess.run(["/opt/homebrew/bin/ffmpeg", "-loglevel", "error", "-i", clip, "-vf", f"scale={W}:{H}:flags=lanczos", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True).stdout
fr = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3); NT = len(fr); x0, y0, x1, y1 = (int(v) for v in opt("--roi", "0,1150,2160,2300").split(",")); la, lb = (int(v) for v in opt("--late", "91,121").split(","))
g = lambda im: cv2.GaussianBlur(cv2.cvtColor(im[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY), (0, 0), 1.5).astype(np.float32) / 255
def ecc(a, b):
    M = np.eye(2, 3, dtype=np.float32); cc, M = cv2.findTransformECC(g(a), g(b), M, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 300, 1e-7), None, 5)
    T = np.array([[1, 0, x0], [0, 1, y0], [0, 0, 1.0]]); M3 = T @ np.vstack([M, [0, 0, 1]]) @ np.linalg.inv(T); return float(cc), M3[:2].astype(np.float32)
res = {}
for k in (1, 37, (la + lb) // 2, NT):
    res[k] = ecc(plate, fr[k - 1]); print("frame %d: plate->clip affine %s ecc %.4f" % (k, np.round(res[k][1], 4).tolist(), res[k][0]), flush=True)
M = res[(la + lb) // 2][1]; pts = np.float32([[0, 0, 1], [W, 0, 1], [0, H, 1], [W, H, 1], [W / 2, H / 2, 1]])
for k in (1, 37, NT): print("frame %d against the late frame: corners and centre move by %s px" % (k, np.round(np.linalg.norm(pts @ res[k][1].T - pts @ M.T, axis=1), 2).tolist()))
warp = lambda im: cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_LANCZOS4 | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
for i in range(NW): cv2.imwrite(os.path.join(out, "f_%04d.png" % (i + 1)), warp(fr[i]), [cv2.IMWRITE_PNG_COMPRESSION, 1])
late = np.median(np.stack([warp(fr[i]) for i in range(la - 1, lb, 3)]), 0).round().astype(np.uint8); cv2.imwrite(os.path.join(out, "clean_late.png"), late)
json.dump({"affine_plate_to_clip": M.tolist(), "measured_on_frame": (la + lb) // 2, "ecc": {str(k): v[0] for k, v in res.items()}, "frames_written": NW, "clip_frames": NT, "note": "reg_y2.py: no colour gain"}, open(os.path.join(out, "prep_room.json"), "w"), indent=1)
print("wrote", NW, "frames and clean_late.png to", out)
