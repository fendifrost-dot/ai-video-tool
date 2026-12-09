"""Measure the face on a foreground card. Does not move a camera.

subject_auto uses the centre of the face, over the lock range. A box around
the alpha is not the face: on the 6547 card that landed at row 2054, the
torso. Plate pixels: row 0 is the top, column 0 is the left. The 6547 plate
is 2160 wide by 3840 tall. Prints one JSON object.
"""
import json
import os
import struct
import sys
import zlib

from subject_lock import PLATE_H, PLATE_W


def _paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def read_rgba(path):
    data = open(path, "rb").read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a png")
    pos = 8
    width = height = bit = color = None
    idat = b""
    while pos + 8 <= len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        kind = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + length]
        pos += 12 + length
        if kind == b"IHDR":
            width, height, bit, color = struct.unpack(">IIBB", chunk[:10])
        elif kind == b"IDAT":
            idat += chunk
        elif kind == b"IEND":
            break
    if color not in (4, 6) or bit not in (8, 16):
        raise ValueError("the card needs an 8-bit or 16-bit alpha png")
    channels = 4 if color == 6 else 2
    raw = zlib.decompress(idat)
    stride = width * channels * (2 if bit == 16 else 1)
    rows = []
    prev = bytearray(stride)
    offset = 0
    for _ in range(height):
        filt = raw[offset]
        row = bytearray(raw[offset + 1:offset + 1 + stride])
        offset += 1 + stride
        for i, value in enumerate(row):
            left = row[i - channels * (bit // 8)] if i >= channels * (bit // 8) else 0
            up = prev[i]
            ul = prev[i - channels * (bit // 8)] if i >= channels * (bit // 8) else 0
            if filt == 1:
                value = (value + left) & 255
            elif filt == 2:
                value = (value + up) & 255
            elif filt == 3:
                value = (value + ((left + up) // 2)) & 255
            elif filt == 4:
                value = (value + _paeth(left, up, ul)) & 255
            row[i] = value
        prev = row
        rows.append(row)
    alpha = []
    sample = 2 if bit == 16 else 1
    for row in rows:
        line = []
        for col in range(width):
            at = (col * channels + (channels - 1)) * sample
            line.append(row[at] if bit == 8 else row[at])
        alpha.append(line)
    return width, height, alpha


def head_point(alpha, width, height):
    """Alpha-box fraction. Not used by subject_auto: it sat on the torso."""
    rows = [y for y in range(height) if any(alpha[y][x] > 16 for x in range(width))]
    if not rows:
        return None
    top, bottom = rows[0], rows[-1]
    cols = [x for y in range(top, bottom + 1) for x in range(width) if alpha[y][x] > 16]
    left, right = min(cols), max(cols)
    box_h = bottom - top + 1
    head_row = top + 0.08 * box_h
    band = max(1, int(round(0.2 * box_h)))
    band_cols = [x for y in range(top, min(height, top + band)) for x in range(width) if alpha[y][x] > 16]
    if not band_cols:
        band_cols = [left, right]
    return {"row": int(round(head_row)), "col": int(round(sum(band_cols) / len(band_cols)))}


def png_size(path):
    data = open(path, "rb").read(32)
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a png")
    return struct.unpack(">II", data[16:24])


def frame_paths(folder):
    names = sorted(name for name in os.listdir(folder) if name.lower().endswith(".png"))
    return [os.path.join(folder, name) for name in names]


def _frame_number(path):
    digits = "".join(ch if ch.isdigit() else " " for ch in os.path.basename(path)).split()
    return int(digits[-1]) if digits else None


def select_frames(paths, frame_from, frame_to, limit=12):
    chosen = []
    for path in paths:
        number = _frame_number(path)
        if frame_from is not None and number is not None and number < frame_from:
            continue
        if frame_to is not None and number is not None and number > frame_to:
            continue
        chosen.append(path)
    if len(chosen) <= limit:
        return chosen
    indexes = [round(i * (len(chosen) - 1) / (limit - 1)) for i in range(limit)]
    return [chosen[index] for index in indexes]


def _median(values):
    ordered = sorted(values)
    return ordered[len(ordered) // 2]


def plate_point(col, row, width, height):
    return (
        int(round(float(col) * PLATE_W / width)),
        int(round(float(row) * PLATE_H / height)),
    )


def _largest(faces):
    if faces is None or len(faces) == 0:
        return None
    box = max(faces, key=lambda item: int(item[2]) * int(item[3]))
    return (int(box[0]), int(box[1]), int(box[2]), int(box[3]))


def _matte_bgr(image):
    import cv2

    if image.ndim == 2:
        return cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)
    if image.shape[2] == 4:
        bgr = image[:, :, :3].astype("float32")
        alpha = image[:, :, 3:4].astype("float32") / 255.0
        return (bgr * alpha + 128.0 * (1.0 - alpha)).astype("uint8")
    return image[:, :, :3]


def _haar_boxes(gray):
    import cv2

    found = []
    frontal = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    if not frontal.empty():
        found.extend(frontal.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=4, minSize=(32, 32)))
    if len(found) == 0:
        profile = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_profileface.xml")
        if not profile.empty():
            found.extend(profile.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=4, minSize=(32, 32)))
            flipped = cv2.flip(gray, 1)
            for box in profile.detectMultiScale(flipped, scaleFactor=1.1, minNeighbors=4, minSize=(32, 32)):
                x, y, w, h = (int(v) for v in box)
                found.append((gray.shape[1] - x - w, y, w, h))
    return found


def _mediapipe_box(bgr):
    try:
        import cv2
        import mediapipe as mp
    except ImportError:
        return None
    if not hasattr(mp, "solutions"):
        return None
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    height, width = rgb.shape[:2]
    with mp.solutions.face_detection.FaceDetection(model_selection=1, min_detection_confidence=0.4) as detector:
        result = detector.process(rgb)
    if not result or not result.detections:
        return None
    best = None
    best_area = 0
    for detection in result.detections:
        box = detection.location_data.relative_bounding_box
        bw = box.width * width
        bh = box.height * height
        area = bw * bh
        if area > best_area:
            best_area = area
            best = (int(box.xmin * width), int(box.ymin * height), int(bw), int(bh))
    return best


def detect_face_box(path):
    """Largest face on the alpha-matted frame, or None. Raises if no detector is installed."""
    try:
        import cv2
    except ImportError as error:
        raise RuntimeError("face detector is not installed (opencv or mediapipe)") from error
    image = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if image is None:
        return None
    bgr = _matte_bgr(image)
    gray = cv2.equalizeHist(cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY))
    box = _largest(_haar_boxes(gray))
    if box is not None:
        return {"box": box, "detector": "haar"}
    other = _mediapipe_box(bgr)
    if other is not None:
        return {"box": other, "detector": "mediapipe"}
    return None


def measure_folder(folder, frame_from=None, frame_to=None, detect=None):
    """Face centre on the plate, from frames in the lock range. No torso stand-in."""
    detect = detect or detect_face_box
    paths = select_frames(frame_paths(folder), frame_from, frame_to)
    if not paths:
        return {"row": None, "error": "the card folder has no png in the lock range", "source": "face"}
    centres = []
    width = height = None
    detector = None
    for path in paths:
        try:
            width, height = png_size(path)
            found = detect(path)
        except (OSError, ValueError, zlib.error, RuntimeError) as error:
            return {"row": None, "error": str(error), "source": "face"}
        if not found:
            continue
        box = found["box"] if isinstance(found, dict) else found
        if isinstance(found, dict) and found.get("detector"):
            detector = found["detector"]
        x, y, w, h = box
        centres.append((x + w / 2.0, y + h / 2.0))
    if not centres or width is None:
        return {"row": None, "error": "no face on the card in the lock range", "source": "face", "frames": 0}
    image_col = _median(point[0] for point in centres)
    image_row = _median(point[1] for point in centres)
    col, row = plate_point(image_col, image_row, width, height)
    return {
        "row": row,
        "col": col,
        "image_row": int(round(image_row)),
        "image_col": int(round(image_col)),
        "source": "face",
        "detector": detector or "face",
        "frames": len(centres),
        "width": width,
        "height": height,
    }


def _option(argv, name):
    if name not in argv:
        return argv, None
    at = argv.index(name)
    value = argv[at + 1] if at + 1 < len(argv) else ""
    return argv[:at] + argv[at + 2:], value


def main(argv):
    if len(argv) < 2:
        print(json.dumps({"row": None, "error": "no card folder"}))
        return 0
    folder = argv[1]
    rest, frame_from = _option(argv[2:], "--from")
    rest, frame_to = _option(rest, "--to")
    if not os.path.isdir(folder):
        print(json.dumps({"row": None, "error": "the card folder is not on this machine"}))
        return 0
    start = int(frame_from) if frame_from else None
    end = int(frame_to) if frame_to else None
    print(json.dumps(measure_folder(folder, start, end)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
