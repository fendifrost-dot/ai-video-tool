"""The --keys grammar terrace_set2.py reads.

One key is f:side,push,rise,tilt,pan,zoom[,zrow,zcol]:ease
Keys are separated by semicolons. Ease is one letter: e sine, l linear,
i ease-in, o ease-out, c cubic, n snap.
"""


def parse_keys(text):
    keys = []
    for part in str(text).split(";"):
        part = part.strip()
        if not part:
            continue
        frame_s, rest = part.split(":", 1)
        if ":" in rest:
            nums_s, ease = rest.rsplit(":", 1)
        else:
            nums_s, ease = rest, "e"
        nums = [float(piece) for piece in nums_s.split(",") if piece != ""]
        if len(nums) < 6:
            raise ValueError(f"a key needs side, push, rise, tilt, pan, zoom: {part}")
        key = {
            "frame": int(frame_s),
            "side": nums[0],
            "push": nums[1],
            "rise": nums[2],
            "tilt": nums[3],
            "pan": nums[4],
            "zoom": nums[5],
            "ease": ease,
        }
        if len(nums) >= 8:
            key["zrow"] = nums[6]
            key["zcol"] = nums[7]
        keys.append(key)
    return keys
