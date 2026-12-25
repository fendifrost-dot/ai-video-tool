"""The shot's slice of the song and a small copy of the take frames (the face sheet's reference), $0.

usage: refs.py --shot S  (shot_dir, k0, k1, song)
"""
import _common


def song_window(k0, n, offset, fps):
    """(start seconds, length seconds) in the song for take frame k0."""
    return (k0 - offset) / fps, n / fps


def main():
    shot, _ = _common.load()
    m = shot.method
    k0, n = int(shot.free["k0"]), _common.frames(shot)
    d = shot.path("shot_dir", must_exist=False)
    start, length = song_window(k0, n, m["song_offset_frames"], m["fps"])
    ff = _common.settings.ffmpeg()
    _common.run([ff, "-n", "-v", "error", "-ss", "%.6f" % start, "-t", "%.6f" % length, "-i", shot.path("song"),
                 "-c:a", "pcm_s16le", _common.fresh(d / "song.wav")])
    _common.run([ff, "-n", "-v", "error", "-framerate", m["fps"], "-start_number", k0, "-i",
                 d / "take_raw" / "k_%04d.png", "-frames:v", n, "-c:v", "libx264", "-preset", "fast", "-crf", 14,
                 "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
                 _common.fresh(d / "take_ref.mp4")])
    print("song from %.6f s for %.6f s; take_ref %d frames" % (start, length, n))


if __name__ == "__main__":
    main()
