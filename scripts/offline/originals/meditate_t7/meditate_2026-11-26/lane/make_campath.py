"""A camera path for hall/meditate_hall_build_v4.py --pass depth and lane/reproject_room.py, $0.
usage: make_campath.py <keys.json> <frames> <out.json>
keys.json: {"keys": [{"t": 0..1, "dx","dy","dz","pitch_deg","yaw_deg","lens"}, ...]} in the level camera's own axes
(dx right, dy up, dz forward, metres; pitch up, yaw left). Between keys: a monotone cubic (no overshoot, eased at
every key that is a turning point, smooth through the others)."""
import json, sys, math
import numpy as np
K = json.load(open(sys.argv[1]))["keys"]; N = int(sys.argv[2]); t = np.array([k["t"] for k in K], float)
def pchip(x, y, xs):
    h = np.diff(x); d = np.diff(y) / h; m = np.zeros_like(y)
    for i in range(1, len(y) - 1):
        m[i] = 0.0 if d[i - 1] * d[i] <= 0 else (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])      # harmonic mean: monotone
    out = np.empty_like(xs)
    for j, v in enumerate(xs):
        i = min(max(np.searchsorted(x, v) - 1, 0), len(x) - 2); s = (v - x[i]) / h[i]
        out[j] = (2 * s**3 - 3 * s**2 + 1) * y[i] + (s**3 - 2 * s**2 + s) * h[i] * m[i] + (-2 * s**3 + 3 * s**2) * y[i + 1] + (s**3 - s**2) * h[i] * m[i + 1]
    return out
ts = np.linspace(0, 1, N); F = []
col = {k: pchip(t, np.array([q.get(k, 1.0 if k == "lens" else 0.0) for q in K], float), ts) for k in ("dx", "dy", "dz", "pitch_deg", "yaw_deg", "lens")}
for i in range(N):
    F.append({"dx": float(col["dx"][i]), "dy": float(col["dy"][i]), "dz": float(col["dz"][i]), "pitch": math.radians(col["pitch_deg"][i]), "yaw": math.radians(col["yaw_deg"][i]), "lens": float(col["lens"][i])})
json.dump({"frames": F, "keys": K}, open(sys.argv[3], "w")); print("frames", N, "last", F[-1])
