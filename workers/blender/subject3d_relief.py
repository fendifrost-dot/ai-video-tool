"""Turn a stored front-view relief (his profile) into the depth one shot's card needs. $0, on the Studio, before Blender starts.

usage: python -I subject3d_relief.py --subject subject.json --fg-dir DIR --out relief.npy
        [--frames 192] [--card-m 2.2461] [--focal 1564.45] [--tilt-cam 0] [--prow 960] [--head-until F] [--head-blend F]
        [--setback 0.08] [--smooth 0.012] [--step 6] [--models DIR]

The subject holds how far each height of him reaches forward and back, measured once from his takes
(subject3d_build.py). This step lays that over THIS shot's own foreground frames: his outline is read from
their alpha, his height in metres from where the shot placed him. The file it writes is what
terrace_set2.py --fg-relief reads: one depth per grid point of the still camera's 1080x1920 frame, metres from
the card, 0 = the card. The last line printed is one JSON object.

--focal, --tilt-cam and --prow are the still camera the shot's set is rendered with (terrace_set2.py --F, --tilt-cam,
--prow), so his height in metres is read through the lens that filmed him. The defaults are the set's own. The
subject itself carries no camera: its profile is in fractions of his height (subject3d_build.py reads no focal).
"""
import glob
import json
import os
import sys

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import subject3d as S  # noqa: E402

FRAME_W, FRAME_H = 1080, 1920


def options(argv):
    opt = {argv[i]: argv[i + 1] for i in range(0, len(argv) - 1, 2)}
    need = [k for k in ("--subject", "--fg-dir", "--out") if not opt.get(k)]
    if need:
        raise SystemExit("missing " + ", ".join(need))
    return opt


def classes_in(rgba, outline, masker, pad=0.15):
    """The segmenter's class for every pixel of a foreground picture, 0 outside his outline. It reads a crop
    round the outline over dark grey: on the whole frame he is too small for it, and on a lighter grey it takes
    the background for a person."""
    top, bottom, left, right = S.rows_of(outline)
    x0, x1 = int(np.nanmin(left)), int(np.nanmax(right))
    m = int(pad * max(bottom - top, x1 - x0))
    y0, y1, x0, x1 = max(0, top - m), min(outline.shape[0], bottom + m + 1), max(0, x0 - m), min(outline.shape[1], x1 + m + 1)
    a = rgba[y0:y1, x0:x1, 3:4] / 255.0
    comp = np.ascontiguousarray((rgba[y0:y1, x0:x1, :3] * a + 64 * (1 - a)).astype(np.uint8))
    full = np.zeros(outline.shape, np.uint8)
    full[y0:y1, x0:x1] = masker(comp)
    full[~outline] = 0
    return full


def person_in(rgba, outline, masker, pad=0.15):
    """Him alone inside a foreground picture."""
    full = classes_in(rgba, outline, masker, pad) > 0
    return S.clean_mask(full) if full.any() else full


HEAD_MARGIN = 0.03      # below the lowest face skin, as a share of his height: his beard and the turn of his jaw
HEAD_FALLBACK = S.TORSO[0]
# The height, as a share of his, over which the head plane eases into his chest. His chest sits about 5 cm behind
# his face; over 8 % that step is steep enough for a camera 0.6 m above him at 1 m to draw his collar at a third of
# its height, over 16 % at about two thirds.
HEAD_BLEND = 0.16


def head_until(class_maps, top, bottom):
    """Where his head ends, as a fraction of his height: the lowest face skin over the shot's frames, with a margin.
    Hands are body skin to the segmenter, and anything below 45 % of him is not his face. Only the largest piece
    of face skin in a frame counts, so a hand or a collar misread as face cannot pull his chin down to his chest.
    The lowest over the frames is kept on purpose: a real nod has to stay inside the plane. None when no face shows."""
    hpx = float(bottom - top + 1)
    ends = []
    for cls in class_maps:
        face = cls == S.FACE_SKIN
        face[: max(0, top)] = False
        face[int(top + 0.45 * hpx):] = False
        if face.sum() < 20:
            continue
        rows = np.where(S.clean_mask(face).sum(axis=1) >= 2)[0]
        if len(rows) == 0:
            continue
        ends.append((rows.max() - top) / hpx)
    if not ends:
        return None
    return float(np.clip(max(ends) + HEAD_MARGIN, 0.08, 0.45))


def read_rgba(path, height=S.WORK_H):
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if im is None or im.ndim != 3 or im.shape[2] != 4:
        raise SystemExit(f"{os.path.basename(path)} is not a picture with alpha")
    if im.dtype == np.uint16:
        im = (im / 257.0).astype(np.uint8)
    w = int(round(im.shape[1] * height / im.shape[0]))
    return cv2.resize(im, (w, height), interpolation=cv2.INTER_AREA)


def main(argv):
    opt = options(argv)
    num = lambda k, d: float(opt.get(k, d))
    with open(opt["--subject"]) as fh:
        subject = json.load(fh)
    profile = subject.get("profile") or {}
    if not profile.get("front") or not profile.get("back"):
        raise SystemExit("the subject has no profile")
    files = sorted(glob.glob(os.path.join(opt["--fg-dir"], "f_[0-9][0-9][0-9][0-9].png")))
    frames = int(num("--frames", len(files)))
    files = files[:frames] if frames > 0 else files
    if not files:
        raise SystemExit("no foreground frames in the folder")
    picks = [files[i] for i in sorted(set(np.linspace(0, len(files) - 1, min(9, len(files))).round().astype(int)))]
    stack = [read_rgba(p) for p in picks]
    alpha = np.stack([f[..., 3] > 127 for f in stack])
    most = alpha.mean(axis=0) >= 0.5                       # where he is on most of the shot: a gesture does not move it
    if most.sum() < 0.0005 * most.size:
        raise SystemExit("he is not in most of this shot's foreground frames, so there is nothing to give depth to. Switch the front-view relief off on this shot, or check his card folder.")
    outline = S.clean_mask(most)
    mid = stack[len(stack) // 2]
    masker = S.load_segmenter(S.models_dir(opt.get("--models")))
    note = None
    person = outline
    if masker is None:
        # without it what he sits on would be read as part of him and his depth laid over the wrong height
        raise SystemExit(S.model_problem(S.models_dir(opt.get("--models")), S.SEGMENTER_FILE) or "the person segmenter could not be started on this machine.")
    else:
        found = person_in(mid, outline, masker)
        if found.sum() > 0.3 * outline.sum():
            person = found
        else:
            note = "the segmenter did not find him in the foreground, so his whole outline is used"
    top, bottom, _l, _r = S.rows_of(person)
    px_to_frame = FRAME_H / float(outline.shape[0])
    focal, tilt_cam, prow = num("--focal", 1564.45), num("--tilt-cam", 0.0), num("--prow", 960.0)
    height_m = S.card_height_m(top, bottom, px_to_frame, num("--card-m", 2.2461), focal, tilt_cam, prow)
    # on a camera that tilts, each row's place on his card (the middle of the row); None on a level camera
    row_drop = S.card_drop((np.arange(outline.shape[0]) + 0.5) * px_to_frame, focal, prow, tilt_cam) if tilt_cam else None
    # his head is held as one flat plane, so a close camera shows perspective and never a bent face
    # --head-until sets where his head ends by hand (0 leaves his head rounded, as his body is)
    head_end, head_from = (float(opt["--head-until"]) if "--head-until" in opt else None), "given"
    if head_end is None:
        head_end, head_from = head_until([classes_in(f, outline, masker) for f in stack], top, bottom), "face"
    if head_end is None:
        head_end, head_from = HEAD_FALLBACK, "height"
        said = "his face was not found in the foreground, so the top quarter of his height is held flat as his head"
        note = f"{note}; {said}" if note else said
    # what is applied is what is reported: a head is at least 2 % of him, and the ease has to finish above his lap
    if head_end > 0:
        head_end = float(np.clip(head_end, 0.02, 0.6))
    head_blend = float(np.clip(num("--head-blend", HEAD_BLEND), 0.02, max(0.02, 0.9 - head_end)))
    z = S.relief(outline, person, profile, height_m, setback_m=num("--setback", 0.08), smooth=num("--smooth", 0.012),
                 head_until=head_end if head_end > 0 else None, head_blend=head_blend, row_drop=row_drop)
    step = max(2.0, num("--step", 6))
    cols, rows = int(round(FRAME_W / step)) + 1, int(round(FRAME_H / step)) + 1
    # one value at each point terrace_set2.py places: the points run edge to edge of the frame (0..1080, 0..1920)
    zh, zw = z.shape
    soft = cv2.GaussianBlur(z, (0, 0), max(0.5, 0.5 * step * zh / FRAME_H))
    mx = np.clip(np.linspace(0.0, zw, cols) - 0.5, 0, zw - 1).astype(np.float32)
    my = np.clip(np.linspace(0.0, zh, rows) - 0.5, 0, zh - 1).astype(np.float32)
    grid = cv2.remap(soft, np.tile(mx[None, :], (rows, 1)), np.tile(my[:, None], (1, cols)), cv2.INTER_LINEAR).astype(np.float32)
    os.makedirs(os.path.dirname(os.path.abspath(opt["--out"])), exist_ok=True)
    np.save(opt["--out"], grid)
    # measured on the file the set reads, not on the surface it was made from
    head_last = top + head_end * (bottom - top + 1)
    head_grid = grid[my <= head_last] if head_end > 0 and (my <= head_last).any() else grid[:1]
    inside = z[outline]
    print(json.dumps({
        "ok": True, "out": opt["--out"], "grid": [rows, cols], "frames_read": len(picks),
        "his_height_m": round(float(height_m), 3),
        **({"camera": {"focal": focal, "tilt_cam": tilt_cam, "prow": prow}} if ("--focal" in opt or tilt_cam) else {}),
        "nearest_m": round(float(inside.max()), 3), "furthest_m": round(float(inside.min()), 3),
        "head_flat_to": round(float(head_end), 3), "head_from": head_from,
        "head_blend": round(float(head_blend), 3),
        "head_m": round(float(np.median(head_grid)), 3), "head_bow_mm": round(float(np.ptp(head_grid)) * 1000, 2),
        **({"note": note} if note else {}),
    }))


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except ValueError as e:
        raise SystemExit(f"his depth could not be laid over this shot's frames ({e}). Switch the front-view relief off on this shot, or check his card folder.")
