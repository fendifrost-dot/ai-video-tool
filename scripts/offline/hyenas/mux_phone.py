# Port of originals/hyenas/grokbot_closeup_split_full_v4_2026-11-16/work/mux_and_phone.sh
# Maths unchanged. Locked numbers: method_settings/; per-shot values: --shot (see README.md).
"""Put the locked audio (copied from a master) onto a new video, check its PCM sha256, then make the phone copy."""
import hashlib
import subprocess
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings

shot, _ = settings.load("hyenas", "mux_phone")
ff = settings.ffmpeg(); m = shot.method["phone_encode"]
video, audio = str(shot.path("video")), str(shot.path("audio_from"))
master, phone = str(shot.out("master")), str(shot.out("phone"))
subprocess.run([ff, "-v", "error", "-n", "-i", video, "-i", audio, "-map", "0:v", "-map", "1:a", "-c", "copy", "-shortest", master], check=True)
pcm = subprocess.run([ff, "-v", "error", "-i", master, "-map", "0:a", "-c:a", "pcm_s24le", "-f", "s24le", "-"], stdout=subprocess.PIPE, check=True).stdout
got = hashlib.sha256(pcm).hexdigest()
if got != shot.free["audio_pcm_sha256"]:
    raise SystemExit(f"audio pcm sha256 {got} is not the expected one")
subprocess.run([ff, "-v", "error", "-n", "-i", master, "-c:v", "libx264", "-crf", str(m["crf"]), "-preset", m["preset"], "-pix_fmt", m["pix_fmt"],
                "-c:a", "aac", "-b:a", m["audio_bitrate"], "-movflags", "+faststart", phone], check=True)
print("master", master, "phone", phone)
