# Per model and clip: head-height rep count, head tracked %, ms per frame.
import json, sys, glob, os
import numpy as np
from scipy.signal import savgol_filter
out_dir, manifest = sys.argv[1], json.load(open(sys.argv[2]))
exp = {os.path.basename(e["file"])[:-4]: e for e in manifest}
def count(j):
    fr = j["frames"]; t = np.array([f["t_ms"] / 1000 for f in fr])
    y = np.array([1 - f["landmarks"][0]["y"] if f["landmarks"] and f["landmarks"][0] else np.nan for f in fr])
    ok = ~np.isnan(y)
    if ok.sum() < 10: return 0, ok.mean() * 100
    y = np.interp(t, t[ok], y[ok]); s = savgol_filter(y, int(j["fps"] * 0.5) | 1, 2)
    rng = s.max() - s.min(); lo, hi = s.min() + 0.35 * rng, s.min() + 0.6 * rng
    n, state = 0, "mid"
    for v in s:
        if v < lo: state = "down"
        elif v > hi and state == "down": n += 1; state = "up"
    return n, ok.mean() * 100
res = {}
for m in sorted(os.listdir(out_dir)):
    if not os.path.isdir(os.path.join(out_dir, m)): continue
    for f in sorted(glob.glob(os.path.join(out_dir, m, "*.json"))):
        j = json.load(open(f)); c = os.path.basename(f)[:-5]
        n, pct = count(j); ms = j.get("inferenceMs"); ms = float(np.median(ms)) if isinstance(ms, list) else ms
        res.setdefault(m, {})[c] = (n, pct, ms, j.get("backend"))
models = list(res); clips = sorted(exp)
print("clip".ljust(26), "exp", *[m.ljust(22) for m in models])
for c in clips:
    print(c.ljust(26), str(exp[c].get("reps")).ljust(3), *[("%d reps %3.0f%% %4.0fms" % res[m][c][:3] if c in res[m] else "-").ljust(22) for m in models])
for m in models:
    r = res[m]; agree = sum(r[c][0] == exp[c].get("reps") for c in r)
    print(m, "agree %d/%d" % (agree, len(r)), "median ms %.0f" % np.median([v[2] for v in r.values()]), "min tracked %.0f%%" % min(v[1] for v in r.values()), "backend", {v[3] for v in r.values()})
