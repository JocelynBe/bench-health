# Within-person consistency: reference = a person's own first two reps, test = their later reps.
import sys, numpy as np, importlib.util, io, contextlib
sys.argv = ["template.py", sys.argv[1]]
spec = importlib.util.spec_from_file_location("t", __import__("os").path.join(__import__("os").path.dirname(__import__("os").path.abspath(__file__)), "template.py")); t = importlib.util.module_from_spec(spec)
with contextlib.redirect_stdout(io.StringIO()): spec.loader.exec_module(t)
for tol in (10, 15, 20):
    tot = ok = 0; devs = {k: [] for k in t.KEYS}; lines = []
    for c, R in t.clips.items():
        if len(R) < 3: continue
        good = 0
        for r in R[2:]:
            rep_ok = True
            for ch in t.CH:
                m = np.nanmean([q[ch] for q in R[:2]], 0); d = np.abs(r[ch] - m); d = d[~np.isnan(d)]
                devs[ch[1]] += list(d); rep_ok &= (d <= tol).mean() >= 0.8
            good += rep_ok
        tot += len(R) - 2; ok += good; lines.append("%s %d/%d" % (c, good, len(R) - 2))
    print("tolerance %d deg: later reps matching own first two: %d/%d |" % (tol, ok, tot), "; ".join(lines))
print("median / 95th pct deviation from own reference:", {k: (round(float(np.median(v)), 1), round(float(np.percentile(v, 95)), 1)) for k, v in devs.items()})
