# Cuts each clip into reps from head height, aligns reps on 0-100%, averages joint angles.
import json, sys, glob, os
import numpy as np
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from scipy.signal import savgol_filter
d = sys.argv[1]
J = {"left": dict(sh=11, hip=23, knee=25, ank=27), "right": dict(sh=12, hip=24, knee=26, ank=28)}
def ang(a, b, c):
    u, v = a - b, c - b
    return np.degrees(np.arccos(np.clip((u * v).sum(-1) / (np.linalg.norm(u, axis=-1) * np.linalg.norm(v, axis=-1) + 1e-9), -1, 1)))
reps = []  # (clip, view, dict of 101-point curves)
for f in sorted(glob.glob(os.path.join(d, "*.json"))):
    j = json.load(open(f)); fps = j["fps"]; name = os.path.basename(f)[:-5]
    fr = [x for x in j["frames"] if x["landmarks"] and x["world"] and len(x["world"]) == 33]
    t = np.array([x["t_ms"] / 1000 for x in fr])
    W = np.array([[[p["x"], p["y"], p["z"]] for p in x["world"]] for x in fr])
    V = np.array([[p["visibility"] for p in x["landmarks"]] for x in fr])
    head = savgol_filter(np.array([1 - x["landmarks"][0]["y"] for x in fr]), int(fps * 0.5) | 1, 2)
    rng = head.max() - head.min(); lo, hi = head.min() + 0.35 * rng, head.min() + 0.6 * rng
    side = max(J, key=lambda s: V[:, [J[s]["hip"], J[s]["knee"], J[s]["ank"]]].mean())
    k = J[side]
    sm = lambda a: savgol_filter(a, int(fps * 0.3) | 1, 2)
    knee = sm(ang(W[:, k["hip"]], W[:, k["knee"]], W[:, k["ank"]]))
    hip = sm(ang(W[:, k["sh"]], W[:, k["hip"]], W[:, k["knee"]]))
    tr = (W[:, 11] + W[:, 12]) / 2 - (W[:, 23] + W[:, 24]) / 2
    trunk = sm(np.degrees(np.arccos(np.clip(-tr[:, 1] / np.linalg.norm(tr, axis=1), -1, 1))))
    # seated spans: runs below lo. A rep goes from the middle of one seated span... use last low frame before rise to first low frame after.
    low = head < lo; up = head > hi
    i = 0; n = len(head)
    while i < n:
        if not low[i]: i += 1; continue
        # end of this low run
        e = i
        while e + 1 < n and low[e + 1]: e += 1
        # find next up then next low
        u = e + 1
        while u < n and not up[u]: u += 1
        if u >= n: break
        nl = u
        while nl < n and not low[nl]: nl += 1
        if nl >= n: break
        a, b = max(e - int(0.3 * fps), i), min(nl + int(0.3 * fps), n - 1)
        x = np.linspace(a, b, 101); idx = np.arange(n)
        reps.append((name, name.split("-")[0], side, t[b] - t[a], {
            "knee": np.interp(x, idx, knee), "hip": np.interp(x, idx, hip), "trunk": np.interp(x, idx, trunk),
            "head": (np.interp(x, idx, head) - head.min()) / rng}))
        i = nl
print(len(reps), "reps", {v: sum(r[1] == v for r in reps) for v in ("angled", "front", "side")}, "median duration %.1fs" % np.median([r[3] for r in reps]))
fig, axes = plt.subplots(3, 4, figsize=(16, 9), sharex=True)
x = np.arange(101); res = {}
for r_, view in enumerate(("angled", "front", "side")):
    for c_, key in enumerate(("knee", "hip", "trunk", "head")):
        ax = axes[r_, c_]; A = np.array([r[4][key] for r in reps if r[1] == view])
        for row in A: ax.plot(x, row, color="#999", lw=0.5, alpha=0.6)
        m, s = A.mean(0), A.std(0); res[(view, key)] = (m, s)
        ax.plot(x, m, color="C0", lw=2); ax.fill_between(x, m - s, m + s, color="C0", alpha=0.2)
        ax.set_title(f"{view} view: {key} ({len(A)} reps)", fontsize=10)
        if key != "head": ax.set_ylim(0, 185)
        if r_ == 2: ax.set_xlabel("% of rep (seated to seated)")
plt.tight_layout(); plt.savefig(os.path.join(os.path.dirname(__file__), "trajectory.png"), dpi=75)
for view in ("angled", "front", "side"):
    print(view)
    for key in ("knee", "hip", "trunk"):
        m, s = res[(view, key)]
        print("  %-5s" % key, " ".join("%3.0f±%-2.0f" % (m[p], s[p]) for p in range(0, 101, 10)))
# per clip seated/standing knee
print("per clip: knee seated(0%) / standing(max) ; trunk max")
for name in sorted({r[0] for r in reps}):
    R = [r for r in reps if r[0] == name]
    print("  %-26s %s n=%d knee %3.0f / %3.0f  hip %3.0f / %3.0f  trunk max %2.0f at %2.0f%%" % (name, R[0][2][0], len(R), np.mean([r[4]["knee"][0] for r in R]), np.mean([r[4]["knee"].max() for r in R]), np.mean([r[4]["hip"][0] for r in R]), np.mean([r[4]["hip"].max() for r in R]), np.mean([r[4]["trunk"].max() for r in R]), np.mean([r[4]["trunk"][:50].argmax() for r in R])))
