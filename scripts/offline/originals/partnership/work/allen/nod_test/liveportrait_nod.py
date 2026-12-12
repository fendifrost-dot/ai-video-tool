"""TEST (not a verified method): one small closed-mouth nod on a still, head pose only.

Uses LivePortrait's own image-retargeting path with ONLY the head pitch changed: the expression, lips,
eyes, scale and translation stay the still's own values, so no driving clip of another person is needed.
Outside LivePortrait's paste-back mask every pixel is the still's (printed as a proof).

usage: liveportrait_nod.py <still.png> <out_dir> [peak_degrees=6] [fps=24] [seconds=3]
"""
import os
import sys

CODE = "/Volumes/T7/tools/LivePortrait/code"
sys.path.insert(0, CODE)
os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")

import cv2  # noqa: E402
import numpy as np  # noqa: E402
import torch  # noqa: E402

from src.config.crop_config import CropConfig  # noqa: E402
from src.config.inference_config import InferenceConfig  # noqa: E402
from src.live_portrait_wrapper import LivePortraitWrapper  # noqa: E402
from src.utils.camera import get_rotation_matrix  # noqa: E402
from src.utils.crop import paste_back, prepare_paste_back  # noqa: E402
from src.utils.cropper import Cropper  # noqa: E402


def nod_curve(n, fps, peak):
    """Degrees of pitch per frame: still, one dip, back, still. Smooth (raised cosine) in and out."""
    t = np.arange(n) / fps
    start, down, up = 1.0, 0.42, 0.62
    p = np.zeros(n)
    a = (t >= start) & (t < start + down)
    p[a] = peak * 0.5 * (1 - np.cos(np.pi * (t[a] - start) / down))
    b = (t >= start + down) & (t < start + down + up)
    p[b] = peak * 0.5 * (1 + np.cos(np.pi * (t[b] - start - down) / up))
    return p


def main():
    still, out_dir = sys.argv[1], sys.argv[2]
    peak = float(sys.argv[3]) if len(sys.argv) > 3 else 6.0
    fps = int(sys.argv[4]) if len(sys.argv) > 4 else 24
    seconds = float(sys.argv[5]) if len(sys.argv) > 5 else 3.0
    os.makedirs(out_dir, exist_ok=True)

    bgr = cv2.imread(still)
    rgb = np.ascontiguousarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
    h, w = rgb.shape[:2]

    cfg = InferenceConfig(flag_use_half_precision=False, flag_force_cpu=os.environ.get("NOD_CPU") == "1")
    crop_cfg = CropConfig()
    wrap = LivePortraitWrapper(inference_cfg=cfg)
    cropper = Cropper(crop_cfg=crop_cfg)

    with torch.no_grad():
        crop = cropper.crop_source_image(rgb, crop_cfg)
        if crop is None:
            sys.exit("no face found in the still")
        I_s = wrap.prepare_source(crop["img_crop_256x256"])
        info = wrap.get_kp_info(I_s)
        f_s = wrap.extract_feature_3d(I_s)
        x_s = wrap.transform_keypoint(info)
        mask_ori = prepare_paste_back(cfg.mask_crop, crop["M_c2o"], dsize=(w, h))
        dev = wrap.device
        R_s = get_rotation_matrix(info["pitch"], info["yaw"], info["roll"]).to(dev)
        x_c, delta, scale, t = (info[k].to(dev) for k in ("kp", "exp", "scale", "t"))

        n = int(round(seconds * fps))
        curve = nod_curve(n, fps, peak)
        frames = []
        for i, deg in enumerate(curve):
            R_d = get_rotation_matrix(info["pitch"] + float(deg), info["yaw"], info["roll"]).to(dev)
            R_new = (R_d @ R_s.permute(0, 2, 1)) @ R_s
            x_d = scale * (x_c @ R_new + delta) + t          # pose only: exp, scale, t are the still's
            x_d = wrap.stitching(x_s, x_d)
            out = wrap.parse_output(wrap.warp_decode(f_s, x_s, x_d)["out"])[0]
            full = paste_back(out, crop["M_c2o"], rgb, mask_ori)
            frames.append(full)
            if i % 12 == 0:
                print(f"frame {i}/{n} pitch {deg:+.2f}", flush=True)

    m = mask_ori if mask_ori.ndim == 2 else mask_ori[..., 0]
    m = m.astype(np.float32) / (255.0 if m.max() > 1 else 1.0)
    outside = m < 1e-6
    worst = max(int(np.abs(f.astype(np.int16) - rgb.astype(np.int16))[outside].max()) for f in frames)
    print(f"max |out-still| outside the paste-back mask: {worst}  (mask covers {100 * (1 - outside.mean()):.1f}% of the frame)")
    rest = frames[0].astype(np.float32)
    inside = m > 0.5
    err = np.abs(rest - rgb.astype(np.float32))[inside]
    print(f"frame 0 (no nod) vs the still inside the mask: mean {err.mean():.2f}, 99th pct {np.percentile(err, 99):.1f} of 255")

    cv2.imwrite(os.path.join(out_dir, "mask.png"), (m * 255).astype(np.uint8))
    np.save(os.path.join(out_dir, "pitch_curve.npy"), curve)
    for i, f in enumerate(frames):
        cv2.imwrite(os.path.join(out_dir, f"f_{i:04d}.png"), cv2.cvtColor(f, cv2.COLOR_RGB2BGR))
    print("frames written:", len(frames))


if __name__ == "__main__":
    main()
