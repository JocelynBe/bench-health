# Counts reps as peaks of head height over time, from saved pose landmarks.
import json, sys, glob, os
import numpy as np
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from scipy.signal import find_peaks, savgol_filter
d = sys.argv[1]
files = sorted(glob.glob(os.path.join(d, "*.json")))
fig, axes = plt.subplots(len(files), 1, figsize=(10, 2.2 * len(files)))
out = {}
for ax, f in zip(np.atleast_1d(axes), files):
    j = json.load(open(f)); fps = j["fps"]
    t = np.array([fr["t_ms"] / 1000 for fr in j["frames"]])
    y = np.array([1 - fr["landmarks"][0]["y"] if fr["landmarks"] and fr["landmarks"][0] else np.nan for fr in j["frames"]])
    ok = ~np.isnan(y); y = np.interp(t, t[ok], y[ok])
    s = savgol_filter(y, int(fps * 0.5) | 1, 2)
    rng = s.max() - s.min()
    # A rep: head rises above the midline by a clear margin, at least 1 s apart.
    # A rep: head rises from the lower part to the upper part of its range.
    lo, hi = s.min() + 0.35 * rng, s.min() + 0.6 * rng
    peaks, state = [], "up" if s[0] > hi else "down" if s[0] < lo else "mid"
    for i, v in enumerate(s):
        if v < lo: state = "down"
        elif v > hi and state == "down": peaks.append(i); state = "up"
    peaks = np.array(peaks, dtype=int)
    name = os.path.basename(f)[:-5]; out[name] = len(peaks)
    ax.plot(t, y, color="#bbb"); ax.plot(t, s); ax.plot(t[peaks], s[peaks], "rv")
    ax.set_title(f"{name}: {len(peaks)} stand-ups, tracked {ok.mean()*100:.0f}% of frames", fontsize=9, loc="left")
    ax.set_ylabel("head height")
plt.tight_layout(); plt.savefig(os.path.join(os.path.dirname(__file__), "head-height.png"), dpi=70)
print(json.dumps(out, indent=1))
