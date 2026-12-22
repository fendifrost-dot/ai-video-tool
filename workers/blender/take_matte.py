#!/usr/bin/env python3
"""A take's matte, made on the Studio (method "take-matte", SQL queue_take_matte). $0. No provider, no network.

Run by takeMatte.mjs with the matting venv's Python (AVT_MATTING_PYTHON, default ~/avt-tools/matting-venv/bin/python),
never by a job row: every argument is built by the worker. What it does, in order:

  1. hashes the two models' weights. MatAnyone2's weights must be the file the worker expects
     (--matanyone-sha256); a different file stops the run in words. SAM 3's hash is recorded.
  2. decodes the take's frames with one fixed ffmpeg command, as 8-bit RGB, one frame at a time, at the take's own
     size as a player shows it (a file that asks for a quarter turn is turned). Nothing of the take is held whole in
     memory: a 4K take of minutes would not fit.
  3. finds him on the take's FIRST frame with SAM 3 (transformers Sam3Model / Sam3Processor, the text prompt,
     "person" unless the job says otherwise). Among the instances it returns, the one picked is the one that holds
     the job's point, or that best covers the job's box, or else the largest. No instance stops the run in words.
     For each prompt in the job's "also" (his stool, a chair he sits on), the instance that touches him most is joined
     to his mask, so MatAnyone2 tracks him and it as one; one that touches nothing of him stops the run in words.
     That mask is the first-frame mask MatAnyone2 needs; SAM 3 is then let go before MatAnyone2 is loaded.
  4. runs MatAnyone2 over every frame exactly the way its own inference_matanyone2.py does (the same dilate then
     erode of the first mask with the job's two kernels, the same 10 warm-up passes on the first frame, the same
     "area" resize when a shorter side over max_size is asked to be brought down, the mask resized "nearest"), and
     writes each frame's alpha as an 8-bit grey PNG, a_000001.png for the take's frame 1. Its own script writes a
     lossy mp4 through imageio; this writes PNGs, and the worker encodes them once.
  5. prints one JSON line per few frames ({"progress": i, "of": n}) and, last, one result line ({"ok": true, ...})
     or a refusal ({"ok": false, "error": "..."}), and writes the same result to --report.

The frames it writes are counted by the worker, which holds them to the take's own count of frames.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import time

WARMUP = 10  # MatAnyone2's own default (inference_matanyone2.py, -w 10)


def say(obj: dict) -> None:
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


class Refusal(Exception):
    pass


def sha256_of(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            block = f.read(8 * 1024 * 1024)
            if not block:
                break
            h.update(block)
    return h.hexdigest()


def sam3_weights(sam3_dir: str) -> list[str]:
    names = sorted(n for n in os.listdir(sam3_dir) if n.endswith(".safetensors"))
    if not names:
        raise Refusal("the SAM 3 folder holds no .safetensors weights")
    return [os.path.join(sam3_dir, n) for n in names]


def decode_command(ffmpeg: str, take: str) -> list[str]:
    # one fixed command: the take's first picture stream, every frame it plays, 8-bit RGB, in the flags a recut uses
    return [
        ffmpeg, "-hide_banner", "-nostdin", "-v", "error",
        "-i", take,
        "-map", "0:v:0", "-an", "-sn", "-dn",
        "-fps_mode", "passthrough",
        "-sws_flags", "accurate_rnd+full_chroma_int+bicubic",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ]


class Frames:
    """The take's frames, one at a time, from an ffmpeg pipe."""

    def __init__(self, ffmpeg: str, take: str, width: int, height: int):
        self.size = width * height * 3
        self.width = width
        self.height = height
        self.proc = subprocess.Popen(decode_command(ffmpeg, take), stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=self.size)

    def next(self):
        import numpy as np

        buf = self.proc.stdout.read(self.size)
        if not buf:
            return None
        if len(buf) != self.size:
            raise Refusal(f"the take's last frame came out short ({len(buf)} of {self.size} bytes): it is not {self.width} by {self.height}")
        return np.frombuffer(buf, dtype=np.uint8).reshape(self.height, self.width, 3).copy()

    def close(self) -> str:
        try:
            self.proc.stdout.close()
        except Exception:
            pass
        try:
            self.proc.kill()
        except Exception:
            pass
        err = b""
        try:
            err = self.proc.stderr.read() or b""
        except Exception:
            pass
        self.proc.wait()
        return err.decode("utf-8", "replace").strip()[-600:]


def pick_instance(masks, scores, width: int, height: int, point, box):
    """Which of SAM 3's instances is him: the one holding the point, or best covering the box, or the largest.
    `masks` are boolean arrays of the frame's size. Returns (index, why) or (None, why)."""
    import numpy as np

    if len(masks) == 0:
        return None, "SAM 3 found nothing for the prompt on the take's first frame"
    areas = [int(m.sum()) for m in masks]
    if point is not None:
        x = min(width - 1, max(0, int(round(point[0] * (width - 1)))))
        y = min(height - 1, max(0, int(round(point[1] * (height - 1)))))
        holding = [i for i, m in enumerate(masks) if bool(m[y, x])]
        if not holding:
            return None, f"none of SAM 3's {len(masks)} instances on the first frame holds the point ({x}, {y})"
        best = max(holding, key=lambda i: (float(scores[i]), areas[i]))
        return best, f"the instance holding the point ({x}, {y})"
    if box is not None:
        x0, y0, x1, y1 = (int(round(box[0] * width)), int(round(box[1] * height)), int(round(box[2] * width)), int(round(box[3] * height)))
        rect = np.zeros((height, width), dtype=bool)
        rect[y0:y1, x0:x1] = True
        ious = []
        for m in masks:
            inter = int((m & rect).sum())
            union = int((m | rect).sum())
            ious.append(inter / union if union else 0.0)
        best = int(np.argmax(ious))
        if ious[best] <= 0:
            return None, f"none of SAM 3's {len(masks)} instances on the first frame touches the box"
        return best, f"the instance that best covers the box (IoU {ious[best]:.3f})"
    best = int(np.argmax(areas))
    return best, "the largest instance"


def sam3_instances(model, processor, image, prompt: str, device):
    """SAM 3's instances for one text prompt on one picture: (boolean masks, scores)."""
    import torch

    with torch.inference_mode():
        inputs = processor(images=image, text=prompt, return_tensors="pt").to(device)
        outputs = model(**inputs)
        result = processor.post_process_instance_segmentation(outputs, threshold=0.5, mask_threshold=0.5, target_sizes=inputs.get("original_sizes").tolist())[0]
    masks = [m.detach().to("cpu").numpy().astype(bool) for m in result["masks"]]
    scores = [float(s) for s in result["scores"].detach().to("cpu").tolist()] if "scores" in result else [1.0] * len(masks)
    del inputs, outputs, result
    return masks, scores


def pick_touching(masks, person, reach: int):
    """Of an extra prompt's instances, the one that touches his mask most (his mask grown by `reach` pixels).
    Returns (index, overlap pixels) or (None, 0) when none touches him."""
    import cv2
    import numpy as np

    grown = cv2.dilate(person.astype(np.uint8), np.ones((2 * reach + 1, 2 * reach + 1), np.uint8)) > 0
    best, best_n = None, 0
    for i, m in enumerate(masks):
        n = int((m & grown).sum())
        if n > best_n:
            best, best_n = i, n
    return best, best_n


def first_frame_mask(sam3_dir: str, frame, prompt: str, point, box, device, also=()):
    import numpy as np
    import torch
    from PIL import Image
    from transformers import Sam3Model, Sam3Processor

    model = Sam3Model.from_pretrained(sam3_dir).to(device)
    model.eval()
    processor = Sam3Processor.from_pretrained(sam3_dir)
    image = Image.fromarray(frame)
    masks, scores = sam3_instances(model, processor, image, prompt, device)
    height, width = frame.shape[:2]
    index, why = pick_instance(masks, scores, width, height, point, box)
    joined = []
    if index is not None and also:
        person = masks[index]
        reach = max(4, int(round(min(width, height) * 0.01)))
        union = person.copy()
        for extra in also:
            emasks, _ = sam3_instances(model, processor, image, extra, device)
            ei, touch = pick_touching(emasks, person, reach)
            if ei is None:
                del model, processor
                raise Refusal(f'SAM 3 found {len(emasks)} instance(s) of "{extra}" on the first frame and none touches him (within {reach} px). Queue it again without "{extra}" or with another word for it.')
            union |= emasks[ei]
            joined.append({"prompt": extra, "instances": len(emasks), "pixels": int(emasks[ei].sum()), "touching_px": touch})
        masks = list(masks)
        masks[index] = union
        why = why + ", joined with " + ", ".join(f'the touching "{j["prompt"]}"' for j in joined)
    del model, processor
    if device.type == "mps":
        torch.mps.empty_cache()
    if index is None:
        raise Refusal(f"{why}. Queue it again with another prompt, a point on him or a box round him.")
    chosen = masks[index]
    record = {
        "instances": len(masks),
        "picked": why,
        "score": round(scores[index], 4),
        "area_share": round(float(chosen.sum()) / float(width * height), 5),
        "scores": [round(s, 4) for s in scores[:20]],
    }
    if joined:
        record["also"] = joined
    return (chosen.astype(np.uint8) * 255), record


def morph(mask, dilate: int, erode: int):
    """inference_matanyone2.py's own step, with its kernel fixed at the job's number (its random.randint(k, k) is k)."""
    import cv2
    import numpy as np

    out = mask.astype(np.float32)
    if dilate > 0:
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (dilate, dilate))
        out = cv2.dilate(np.not_equal(out, 0).astype(np.float32), kernel, iterations=1) * 255
    if erode > 0:
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (erode, erode))
        out = cv2.erode(np.equal(out, 255).astype(np.float32), kernel, iterations=1) * 255
    return out.astype(np.float32)


def processing_size(width: int, height: int, max_size):
    if max_size and min(width, height) > max_size:
        side = min(width, height)
        return int(width / side * max_size), int(height / side * max_size), True
    return width, height, False


def run(args) -> dict:
    started = time.time()
    settings = json.loads(open(args.settings, "r", encoding="utf-8").read())
    prompt = str(settings.get("prompt") or "person")
    point = settings.get("point")
    box = settings.get("box")
    also = [str(a) for a in (settings.get("also") or [])][:3]
    max_size = settings.get("max_size")
    erode = int(settings.get("erode", 10))
    dilate = int(settings.get("dilate", 10))
    width, height, frames_expected = int(args.width), int(args.height), int(args.frames)

    weights = os.path.join(args.matanyone_dir, "pretrained_models", "matanyone2.pth")
    if not os.path.isfile(weights):
        raise Refusal("MatAnyone2's weights are not on this machine (pretrained_models/matanyone2.pth under AVT_MATANYONE2_DIR)")
    mat_sha = sha256_of(weights)
    if args.matanyone_sha256 and mat_sha != args.matanyone_sha256:
        raise Refusal(f"MatAnyone2's weights on this machine are not the file this worker expects (sha256 {mat_sha[:12]}..., expected {args.matanyone_sha256[:12]}...)")
    sam_files = sam3_weights(args.sam3_dir)
    sam_sha = {os.path.basename(p): sha256_of(p) for p in sam_files}
    hashed = time.time()

    import numpy as np
    import torch
    import torch.nn.functional as F
    import cv2

    if torch.backends.mps.is_available():
        device = torch.device("mps")
    elif torch.cuda.is_available():
        device = torch.device("cuda")
    else:
        device = torch.device("cpu")

    frames = Frames(args.ffmpeg, args.take, width, height)
    try:
        first = frames.next()
        if first is None:
            raise Refusal(f"the take decoded no frame: {frames.close() or 'ffmpeg said nothing'}")
        mask, sam_record = first_frame_mask(args.sam3_dir, first, prompt, point, box, device, also)
        cv2.imwrite(os.path.join(args.out_dir, "first_mask.png"), mask)
        sam_done = time.time()

        import transformers
        from matanyone2.inference.inference_core import InferenceCore
        from matanyone2.utils.get_default_model import get_matanyone2_model

        model = get_matanyone2_model(weights, device)
        processor = InferenceCore(model, cfg=model.cfg)
        pw, ph, resized = processing_size(width, height, max_size)

        mask_t = torch.from_numpy(morph(mask, dilate, erode)).float().to(device)
        if resized:
            mask_t = F.interpolate(mask_t.unsqueeze(0).unsqueeze(0), size=(ph, pw), mode="nearest")[0, 0]

        def tensor_of(frame):
            t = torch.from_numpy(np.ascontiguousarray(frame)).permute(2, 0, 1).float()
            if resized:
                t = F.interpolate(t.unsqueeze(0), size=(ph, pw), mode="area")[0]
            return (t / 255.0).float().to(device)

        written = 0
        frame = first
        ti = 0
        last_say = 0.0
        with torch.inference_mode():
            first_t = tensor_of(first)
            # the warm-up: the first frame, WARMUP times, exactly as inference_matanyone2.py runs it
            for ti in range(WARMUP):
                if ti == 0:
                    processor.step(first_t, mask_t, objects=[1])
                processor.step(first_t, first_frame_pred=True)
            ti = WARMUP
            while frame is not None:
                image = first_t if written == 0 else tensor_of(frame)
                if ti <= WARMUP:
                    output = processor.step(image, first_frame_pred=True)
                else:
                    output = processor.step(image)
                alpha = processor.output_prob_to_mask(output)
                pha = np.round(np.clip(alpha.detach().to("cpu").numpy() * 255.0, 0, 255)).astype(np.uint8)
                written += 1
                if not cv2.imwrite(os.path.join(args.out_dir, f"a_{written:06d}.png"), pha):
                    raise Refusal(f"the matte of frame {written} could not be written")
                ti += 1
                now = time.time()
                if now - last_say > 5 or written == frames_expected:
                    say({"progress": written, "of": frames_expected})
                    last_say = now
                if written > frames_expected:
                    # more frames play than the take counts: stop here, the worker says so with both numbers
                    break
                frame = frames.next()
    finally:
        tail = frames.close()

    done = time.time()
    return {
        "ok": True,
        "frames": written,
        "width": width,
        "height": height,
        "processing": {"width": pw, "height": ph, "resized": resized, "max_size": max_size if resized else None, "asked_max_size": max_size},
        "device": device.type,
        "sam3": sam_record,
        "prompt": prompt,
        "point": point,
        "box": box,
        "also": also,
        "erode": erode,
        "dilate": dilate,
        "warmup": WARMUP,
        "weights": {
            "matanyone2": {"file": "matanyone2.pth", "sha256": mat_sha},
            "sam3": [{"file": name, "sha256": digest} for name, digest in sam_sha.items()],
        },
        "versions": {"torch": torch.__version__, "transformers": transformers.__version__, "python": sys.version.split()[0]},
        "seconds": {"hash": round(hashed - started, 2), "sam3": round(sam_done - hashed, 2), "matanyone2": round(done - sam_done, 2), "total": round(done - started, 2)},
        "decode_note": tail or None,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--take", required=True)
    parser.add_argument("--ffmpeg", required=True)
    parser.add_argument("--width", required=True, type=int)
    parser.add_argument("--height", required=True, type=int)
    parser.add_argument("--frames", required=True, type=int)
    parser.add_argument("--settings", required=True)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--report", required=True)
    parser.add_argument("--matanyone-dir", required=True)
    parser.add_argument("--matanyone-sha256", default="")
    parser.add_argument("--sam3-dir", required=True)
    args = parser.parse_args()
    try:
        result = run(args)
        code = 0
    except Refusal as why:
        result = {"ok": False, "error": str(why)}
        code = 3
    except Exception as e:  # a plain sentence, never a traceback the job log cannot hold
        result = {"ok": False, "error": f"the matting stopped: {type(e).__name__}: {str(e)[:400]}"}
        code = 4
    with open(args.report, "w", encoding="utf-8") as f:
        json.dump(result, f)
    say(result)
    return code


if __name__ == "__main__":
    sys.exit(main())
