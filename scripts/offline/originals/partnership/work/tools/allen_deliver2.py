#!/usr/bin/env python3
"""Second pass (21 Nov 2026, Fendi: the first pass was too subtle to notice; everyone moves; the prompt carries the feeling).
Moves the first-pass picks to clips/pass1_subtle/, files the movement picks as clips/<name>.mp4 and rewrites the manifest."""
import hashlib, json, os, shutil, subprocess

W = "/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/work/allen_imagine"
PKG = os.path.expanduser("~/Desktop/Grok Ops/AVT/video-directives/partnership/allen_imagine")
POST = "https://grok.com/imagine/post/"
MAIN = {
 "01_812CE019": (11, None, "8680afdc-57db-42cc-8a57-009fc71b9e27", "the four loosen up, laugh, lean in, one waves; lettering stays put; small faces, checked by eye"),
 "02_D593AEDD": (11, None, "003f4eb8-52c8-46a5-a89b-3bbae063eafd", "they talk, turn to each other and laugh"),
 "03_IMG_1757": (11, None, "4119cd17-a1a9-4fff-b5a4-424935a0e9d3", "nods, grins, lifts the cocktail"),
 "04_IMG_1758": (11, None, "c973332a-b741-45f8-8daa-a9764328f178", "they turn to each other and laugh; fountain runs"),
 "05_IMG_1760": (11, None, "49a5452a-b1de-400f-a69f-476111016e2b", "laughs, straightens his stole, sways; the top of his head, cropped off in the photo, is drawn"),
 "06_IMG_1763": (12, None, "014d4de4-da0a-4878-b845-44be0828c5e4", "re-roll; the group laughs, sings, squeezes in (the first roll grew a second bottle)"),
 "07_IMG_3056": (12, 3.0, "38146f70-9440-40ab-a415-e5636113838b", "re-roll, first 3.0 s kept: two laugh and throw signs, the man on the left kicks sand with his head down; cut before he looks up, because his face is hidden in the photo and the clip makes one up"),
 "08_IMG_3070": (11, None, "24ccd6f3-bbf8-4080-aa5a-c795b0b8ef94", "they laugh, lean on each other, raise the bottle"),
 "09_IMG_3071": (11, None, "04880541-a10c-4631-854e-da01fcabc1ba", "they grin, turn to each other, throw their heads back laughing"),
 "10_IMG_3072": (11, None, "774baa2b-955e-48c7-8bee-b1aad1655dcb or 30b80cda-18f5-423b-b5a2-2827fe453efe", "one of two versions Grok made (the other did not download); they sip, laugh, one reaches toward the lens at the end; the phone is gone after the first second"),
 "11_IMG_3073": (11, None, "01d6db9c-44c0-4fa3-b8a6-fd948da0e531", "they laugh and lean in together"),
 "12_IMG_3074": (11, None, "3785be9b-07b7-4b46-8293-52d4e54cf4ef", "they raise their cups, turn to each other and laugh; small faces, checked by eye"),
 "13_IMG_3075": (11, None, "9c4a81e6-82f1-47a0-a20f-cc5571d571a9", "centre man gestures and laughs, all lean in; the man cut off at the right edge of the photo comes fully into frame and most of him is drawn (from about 3 s)"),
 "14_IMG_3076": (11, None, "bbee60c5-8879-4ae8-a52d-00c62b7e6dc9", "he waves, they hug and bounce; the lower face of the man in sunglasses is hidden by his hand in the photo, so it is drawn; skin reads a little smooth"),
 "15_IMG_3337": (11, None, "38f56a7b-2933-473a-b149-edf4449745a1", "tilts his head, looks down, laughs, smiles at the camera"),
 "16_IMG_3339": (11, None, "c7411848-2564-4663-951f-baf7aefdc07e", "raises his cup in a toast and breaks into a smile"),
 "17_IMG_3341": (11, None, "fb59c41e-e538-4859-9ad2-3d8b000a4507", "cracks up, head back laughing"),
 "18_IMG_3342": (11, None, "db402c6b-96d9-4959-9227-c9541cca9a1d", "chin-up nod, steps in, hands on hips, ends on a smile"),
 "19_IMG_3343": (11, None, "b66e33fb-da6a-435e-bfe7-34f22245fdd5", "adjusts his sweater, then looks up smiling; the photo only shows him looking down in near profile, so the front of his face is drawn (from about 3 s); small face, checked by eye"),
 "20_IMG_3344": (11, None, "b6fa768c-3ab5-402e-87be-ea0b6938190b", "they look down, glance at each other, end smiling"),
}
CUTS = [("06_IMG_1763", 11, 3.0, "880e65d7-0605-4dbb-8970-66ace9c82467", "first roll, first 3.0 s, before a second bottle appears")]

def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()
def nframes(p):
    o = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", p], capture_output=True, text=True, check=True).stdout
    return int(o.strip().split(",")[0])
def make(raw, out, end):
    if end is None:
        cmd = ["ffmpeg", "-y", "-v", "error", "-i", raw, "-map", "0:v:0", "-an", "-c:v", "copy", "-movflags", "+faststart", out]
    else:
        cmd = ["ffmpeg", "-y", "-v", "error", "-i", raw, "-map", "0:v:0", "-an", "-frames:v", str(int(round(end * 24))), "-c:v", "libx264", "-preset", "slow", "-crf", "12", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]
    subprocess.run(cmd, check=True)

clips = os.path.join(PKG, "clips")
old = os.path.join(clips, "pass1_subtle")
if not os.path.isdir(old):
    os.makedirs(old)
    for f in sorted(os.listdir(clips)):
        p = os.path.join(clips, f)
        if f != "pass1_subtle":
            shutil.move(p, os.path.join(old, f))  # the first-pass picks and their cuts/ folder are kept, not deleted
os.makedirs(os.path.join(clips, "cuts"), exist_ok=True)

mp = os.path.join(PKG, "manifest.json")
m = json.load(open(mp))
if "pass1" not in m:
    m["pass1"] = {"note": "first pass, rejected by Fendi as too subtle to notice; files moved to clips/pass1_subtle/", "items": json.loads(json.dumps(m["items"])), "extra_cuts": m.get("extra_cuts", []), "run": m.get("run", {})}
items = {it["name"]: it for it in m["items"]}
assert set(items) == set(MAIN)
for name, (t, end, post, note) in sorted(MAIN.items()):
    out = os.path.join(clips, name + ".mp4")
    make(f"{W}/raw/{name}_t{t}.mp4", out, end)
    n = nframes(out)
    items[name].update(imagine_job=(POST + post) if " or " not in post else "one of: " + post, output="clips/" + name + ".mp4", output_sha256=sha(out), accepted=True,
                       notes=note, tries=t - 10, kept_seconds=round(n / 24, 2), frames=n, size="960x960", fps="24/1", trimmed=end is not None,
                       audio="removed (Grok adds generated sound)", **{"pass": 2})
    print(f"{name}  {n} frames {n/24:.2f}s  {'trimmed' if end else 'whole'}")
extra = []
for name, t, end, post, note in CUTS:
    rel = f"clips/cuts/{name}_roll{t - 10}_0-{end:.1f}s.mp4"
    out = os.path.join(PKG, rel)
    make(f"{W}/raw/{name}_t{t}.mp4", out, end)
    n = nframes(out)
    extra.append(dict(name=name, source_try=t - 10, imagine_job=POST + post, output=rel, output_sha256=sha(out), kept_seconds=round(n / 24, 2), frames=n, notes=note))
    print("cut", rel, n)
m["extra_cuts"] = extra
m["rules"] = "Second pass, on Fendi's word (21 Nov): everyone in the picture moves, him included; natural movement and photorealism only; the feeling is a celebration of life and remembrance."
m["run"] = {
 "date": "2026-11-21", "pass": 2,
 "route": "Grok Imagine in Chrome, image-to-video, 1:1, 6 s, 720p (960x960 out), on the existing subscription, no credits bought",
 "weekly_limit": "82% used after both passes (79% before the job); resets Sun 22 Nov 2:12 PM",
 "prompt": "See PROMPTS_USED.md, 'Second pass'. One line of who is there and what they naturally do, then the feeling.",
 "fendi": "Disregard the direction saying that I'm never generated. The whole image, everybody in the pictures can have movement. Right now, the movement is so subtle that it's hard to even notice ... limited to natural movement, photorealism ... the prompt should invoke a feeling, and the feeling is it's a celebration of life and remembrance.",
 "what_is_drawn": "Every laugh, smile and turned head is the model's drawing from the photo, not photo pixels, for everyone including Fendi. Where a face or part of one is hidden or cut off in the photo (05, 07, 13, 14, 19) the model makes that part up; see each clip's notes.",
 "qa": "per clip: face sheet (photo face beside the clip's face at 6 times, following the face as it moves); sheets in qa/ named *_t11.jpg / *_t12.jpg",
 "clips_dir_rule": "clips/<name>.mp4 = second-pass pick per photo; clips/cuts/ = extra usable stretch; clips/pass1_subtle/ = the first, near-still pass",
}
json.dump(m, open(mp, "w"), indent=1, ensure_ascii=False)
print("manifest written", sum(1 for i in m["items"] if i["accepted"]), "picks,", len(extra), "extra cut")
