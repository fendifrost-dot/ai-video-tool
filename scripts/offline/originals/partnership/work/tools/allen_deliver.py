#!/usr/bin/env python3
"""Cut the accepted stretches of the Allen Grok Imagine clips, file them in the job package and fill its manifest.
Full-length picks are stream copies of the download with the generated sound removed; trimmed picks are re-encoded
(x264 crf 12) from frame 0 so the cut lands on the exact frame."""
import hashlib, json, os, subprocess, sys

W = "/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/work/allen_imagine"
PKG = os.path.expanduser("~/Desktop/Grok Ops/AVT/video-directives/partnership/allen_imagine")
POST = "https://grok.com/imagine/post/"

# name: (try, end seconds or None for the whole clip, post id, note)
MAIN = {
 "01_812CE019": (2, None, "6c7707f1-c29c-4b24-b897-e13359b74724", "retry; all four hold their pose, lettering unchanged; faces are small (about 40 px), checked by eye only"),
 "02_D593AEDD": (3, 4.0, "e83a706a-4035-463e-9066-2577c2ee0041", "third try; first 4.0 s kept, cut before the left man turns to the camera (his front face is invented after that); right man lifts his chin"),
 "03_IMG_1757": (1, None, "d08acc21-ef91-426f-b7b0-830484922cc7", "face holds; lips purse briefly around 3.6 s; slow push-in"),
 "04_IMG_1758": (1, None, "257dea4d-f8ee-4f65-a9c2-81c2435072d4", "both faces hold; fountain runs"),
 "06_IMG_1763": (1, None, "01cdb1b9-2096-424d-82f4-73846ff40094", "three detected faces hold; the centre man's eyes open from the photo's squint"),
 "07_IMG_3056": (1, None, "e84f4e20-fc04-4140-bead-5a9e162d9cb3", "small faces, checked by eye only; a palm frond not in the photo enters the top edge from about 1 s"),
 "08_IMG_3070": (1, None, "acdcc845-9311-4791-a15b-a43083729b91", "both faces hold, very little movement"),
 "09_IMG_3071": (1, None, "86e3f0e8-5f47-47f7-876d-cfd0556ab076", "both faces hold; one blink; very little movement"),
 "10_IMG_3072": (1, None, "c707f52c-39ec-43a7-8d00-cc29a6dc5f00", "both faces hold; the left man lifts and lowers his cup"),
 "11_IMG_3073": (2, None, "b7bb2ca1-f5ca-40d5-86a1-d7fe8d70e53b", "second of two versions Grok made; both faces hold; left man's hand lowers near the end; woman at the right edge leaves the frame"),
 "12_IMG_3074": (1, None, "c98bb5e6-01e3-446c-8142-a4376a378b50", "small faces, checked by eye only; shirt lettering holds; very little movement"),
 "13_IMG_3075": (2, None, "a17ac9de-fa89-49a5-ac09-ffd27c28df37", "retry; centre man holds; the left man's smile widens and the man at the right edge comes further into frame (part of his face is drawn)"),
 "14_IMG_3076": (2, None, "f44ebf45-27c7-42c2-ab1c-3cb99a9d0912", "retry; hand stays up over his mouth, both hold"),
 "15_IMG_3337": (2, 2.0, "1c59c9c8-464a-4405-b60f-df68e8f762a8", "retry; first 2.0 s kept, cut before his eyes close for two seconds and his mouth opens"),
 "16_IMG_3339": (2, None, "11de19c5-c960-4250-b1d3-8f24378aa3c4", "retry; framing and face hold; one blink"),
 "17_IMG_3341": (2, None, "972508cc-9885-4ee8-acd4-d56841e85455", "retry; he stays turned down, laughing; head dips further"),
 "18_IMG_3342": (1, None, "3fc493c8-d306-4a3e-a976-99101a809c34", "face holds; lips part slightly around 3.6 s"),
 "19_IMG_3343": (1, None, "080f4d45-b078-4839-91c3-7480f08ac773", "small face, checked by eye only; head stays bowed; lips part slightly mid-clip"),
 "20_IMG_3344": (1, None, "7bfc2be5-2d24-4475-8f53-2a7251a1dc3d", "both faces hold, very little movement"),
}
REJECT = {
 "05_IMG_1760": "both tries rejected: the camera tilts up and draws the top of his head that the photo crops off, and his grin changes (try 1 closes it, try 2 becomes a different broad smile). Posts db2ccb3f-49f0-4d66-ba50-02afc8303bd6 and 1eb3fa07-8e3c-4e13-9548-a3776714553a. A 2.6 s stretch of try 1 is in cuts/ for Fendi's eye; otherwise use the still.",
}
# extra usable stretches from tries that failed as whole clips: (name, try, end, post id, note)
CUTS = [
 ("02_D593AEDD", 2, 2.0, "880fad96-0970-4d9b-8df4-5fa14eb59c8e", "first 2.0 s, both in profile as in the photo; after that both turn to the camera with invented faces"),
 ("05_IMG_1760", 1, 2.6, "db2ccb3f-49f0-4d66-ba50-02afc8303bd6", "NOT cleared: the top of his head above the photo's crop is drawn by the model; grin still open; Fendi to judge"),
 ("11_IMG_3073", 1, 2.0, "b7abc3ee-0e1b-4cb7-8978-be22faf2ada7", "first 2.0 s of the other version, before the left man tips his head back"),
 ("14_IMG_3076", 1, 2.3, "e0ac086c-7227-4a7d-9f17-db8898a428bb", "first 2.3 s, before he drops his hand (his lower face is invented after that)"),
 ("17_IMG_3341", 1, 1.8, "882fcce7-5a98-4e05-8fe0-1d461ebe8ce9", "first 1.8 s, before he turns to face the camera"),
]

def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()

def probe(p):
    o = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries",
                        "stream=nb_read_frames,width,height,r_frame_rate", "-of", "csv=p=0", p],
                       capture_output=True, text=True, check=True).stdout.strip()
    w, h, r, n = o.split(",")[:4]
    return int(w), int(h), r, int(n)

def make(raw, out, end):
    if end is None:
        cmd = ["ffmpeg", "-y", "-v", "error", "-i", raw, "-map", "0:v:0", "-an", "-c:v", "copy", "-movflags", "+faststart", out]
    else:
        n = int(round(end * 24))
        cmd = ["ffmpeg", "-y", "-v", "error", "-i", raw, "-map", "0:v:0", "-an", "-frames:v", str(n), "-c:v", "libx264",
               "-preset", "slow", "-crf", "12", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]
    subprocess.run(cmd, check=True)

os.makedirs(os.path.join(PKG, "clips", "cuts"), exist_ok=True)
m = json.load(open(os.path.join(PKG, "manifest.json")))
items = {it["name"]: it for it in m["items"]}
assert set(items) == set(MAIN) | set(REJECT), sorted(set(items) ^ (set(MAIN) | set(REJECT)))

for name, (t, end, post, note) in sorted(MAIN.items()):
    raw = f"{W}/raw/{name}_t{t}.mp4"
    out = os.path.join(PKG, "clips", name + ".mp4")
    make(raw, out, end)
    w, h, r, n = probe(out)
    it = items[name]
    it.update(imagine_job=POST + post, output="clips/" + name + ".mp4", output_sha256=sha(out), accepted=True,
              notes=note, tries=t, kept_seconds=round(n / 24, 2), frames=n, size=f"{w}x{h}", fps=r,
              trimmed=end is not None, audio="removed (Grok adds generated sound)")
    print(f"{name}  try {t}  {n} frames {n/24:.2f}s {w}x{h}  {'trimmed' if end else 'whole'}")
for name, note in REJECT.items():
    items[name].update(imagine_job="", output="", output_sha256="", accepted=False, notes=note, tries=2)
    print(f"{name}  REJECTED")
extra = []
for name, t, end, post, note in CUTS:
    raw = f"{W}/raw/{name}_t{t}.mp4"
    rel = f"clips/cuts/{name}_try{t}_0-{end:.1f}s.mp4"
    out = os.path.join(PKG, rel)
    make(raw, out, end)
    w, h, r, n = probe(out)
    extra.append(dict(name=name, source_try=t, imagine_job=POST + post, output=rel, output_sha256=sha(out),
                      kept_seconds=round(n / 24, 2), frames=n, notes=note))
    print(f"cut {rel}  {n} frames")
m["extra_cuts"] = extra
m["run"] = {
 "date": "2026-11-21", "route": "Grok Imagine in Chrome, image-to-video, 1:1, 6 s, 720p (960x960 out), on the existing subscription, no credits bought",
 "weekly_limit": "79% used before the job, 80% after 30 generations; resets Sun 22 Nov 2:12 PM",
 "prompts": "The package prompts made faces turn and redraw on the first photo (two tries). From then on a short high-speed-camera prompt was used; see PROMPTS_USED.md",
 "qa": "per clip: face-check sheet (photo face beside the clip's face at 6 times) + landmark shape drift every 0.125 s; sheets in qa/",
 "clips_dir_rule": "clips/<name>.mp4 = the cleared pick per photo; clips/cuts/ = extra usable stretches from failed tries (not picked up automatically)",
}
json.dump(m, open(os.path.join(PKG, "manifest.json"), "w"), indent=1, ensure_ascii=False)
print("manifest written:", sum(1 for i in m["items"] if i["accepted"]), "accepted,", sum(1 for i in m["items"] if i["accepted"] is False), "rejected,", len(extra), "extra cuts")
