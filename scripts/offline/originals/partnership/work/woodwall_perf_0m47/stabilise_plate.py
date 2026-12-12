"""Lock off a pushing-in plate, $0: every frame is warped onto the LAST frame's framing (frame-to-frame ECC affine,
chained), so the camera stands still while the room's own life (lights coming on, exhaust smoke) keeps playing.
A static performer over a dollying plate would tear off it. Soft focus added last. usage: stabilise_plate.py in.mp4 ss n out.mp4"""
import subprocess, sys, numpy as np, cv2
src, ss, n, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]; W, H = 1920, 1080
raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", ss, "-i", src, "-vf", f"fps=30,scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}",
                      "-frames:v", str(n), "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True).stdout
fr = np.frombuffer(raw, np.uint8).reshape((-1, H, W, 3)); n = len(fr); s = 4
g = [cv2.GaussianBlur(cv2.cvtColor(cv2.resize(f, (W // s, H // s), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY), (0, 0), 1.5).astype(np.float32) for f in fr]
crit = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6)
step = []                                     # step[i]: maps frame i+1 coords -> frame i coords (small scale)
for i in range(n - 1):
    M = np.eye(2, 3, dtype=np.float32)
    try: _, M = cv2.findTransformECC(g[i + 1], g[i], M, cv2.MOTION_AFFINE, crit, None, 5)
    except cv2.error: pass
    step.append(np.vstack([M, [0, 0, 1]]).astype(np.float64))
S = np.diag([s, s, 1.0]); Si = np.diag([1 / s, 1 / s, 1.0])
p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "30", "-i", "-",
                      "-c:v", "libx264", "-crf", "10", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
acc = np.eye(3); mats = [None] * n; mats[n - 1] = np.eye(3)
for i in range(n - 2, -1, -1):
    acc = step[i] @ acc                        # maps last-frame coords -> frame i coords (small scale)
    mats[i] = acc.copy()
for i in range(n):
    M = (S @ mats[i] @ Si)[:2].astype(np.float32)
    f = cv2.warpAffine(fr[i], M, (W, H), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    p.stdin.write(cv2.GaussianBlur(f, (0, 0), 2.0).tobytes())
p.stdin.close(); p.wait()
print("frames", n, "zoom removed on frame 0:", round(float(np.sqrt(abs(np.linalg.det(mats[0][:2, :2])))), 3))
