# Anomaly score per rep: distance of the knee angle curve from the range of all other clips, with a simulated "not standing fully" rep for comparison.
import sys, os, glob, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../reference"))
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from pose_reps import *
plt.rcParams.update({"font.size": 13, "axes.spines.top": False, "axes.spines.right": False})
D = sys.argv[1]; BLUE = "#2563eb"; RED = "#dc2626"; GREY = "#94a3b8"
allr = {os.path.basename(f)[:-5]: [feats(x[0])[0] for x in reps(f)[0]] for f in sorted(glob.glob(f"{D}/*.json"))}
A = np.array([r for v in allr.values() for r in v]); mu, sd = A.mean(0), A.std(0); x = np.linspace(0, 100, A.shape[1])
score = lambda r, m, s: float(np.sort(np.abs(r - m) / s)[-len(r) // 5:].mean())  # mean of the worst 20% of the rep, in standard deviations
real = []
for c, rs in allr.items():  # each clip scored against the other clips
    O = np.array([r for k, v in allr.items() if k != c for r in v]); real += [score(r, O.mean(0), O.std(0)) for r in rs]
bad = np.minimum(mu, 140 + (mu - 140) * .15); sb = score(bad, mu, sd)
real = np.array(real); print("real scores pct 50/90/max", np.percentile(real, [50, 90, 100]).round(2), "simulated", round(sb, 2), "real above 3:", (real > 3).sum(), "above sim:", (real > sb).sum())
fig, axs = plt.subplots(1, 2, figsize=(12, 4.8), gridspec_kw=dict(width_ratios=[1.5, 1]))
ax = axs[0]; ax.fill_between(x, mu - 2 * sd, mu + 2 * sd, color=BLUE, alpha=.13, label="normal range")
for r in A: ax.plot(x, r, color=GREY, lw=.7)
ax.plot(x, mu, color="#1e3a8a", lw=3, label="typical rep"); ax.plot(x, bad, color=RED, lw=3.5, ls="--", label="not standing fully (simulated)")
ax.set_title(f"Normal movement, learned from {len(A)} real reps", fontweight="bold"); ax.set_xlabel("% of rep"); ax.set_ylabel("knee angle (degrees)"); ax.legend(frameon=False, fontsize=11, loc="lower center")
ax = axs[1]; ax.hist(real, bins=np.arange(0, max(real.max(), sb) + .5, .25), color=GREY); ax.axvline(sb, color=RED, lw=3.5, ls="--")
ax.text(sb - .1, ax.get_ylim()[1] * .9, "not standing\nfully (simulated)", color=RED, ha="right", va="top", fontweight="bold", fontsize=11)
ax.set_title("Anomaly score per rep", fontweight="bold"); ax.set_xlabel("distance from normal (standard deviations)"); ax.set_ylabel("real reps")
plt.tight_layout(); plt.savefig(os.path.join(os.path.dirname(os.path.abspath(__file__)), "anomaly.png"), dpi=150)
