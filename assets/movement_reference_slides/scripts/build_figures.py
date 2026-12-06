# Draws head_height_reps.png and steps_*.png into ../images. Argument: folder of sit-to-stand landmark JSON files.
import sys, os, glob, json, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, "../../.."); IMG = os.path.join(HERE, "../images/")
sys.path.insert(0, os.path.join(ROOT, "video_pipeline/reference"))
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from pose_reps import *
plt.rcParams.update({"font.size": 13, "axes.spines.top": False, "axes.spines.right": False, "font.family": "DejaVu Sans"})
D = sys.argv[1]; BLUE = "#2563eb"; RED = "#dc2626"; GREY = "#94a3b8"
# A: head height + counted reps
fig, axs = plt.subplots(3, 1, figsize=(9, 5.2), sharex=False)
for ax, (c, lab) in zip(axs, [("front-right-03", "Front view"), ("angled-left-02", "Angled view"), ("side-right-10", "Side view")]):
    fps, P, V, head, yaw = load(f"{D}/{c}.json"); t = np.arange(len(head)) / fps
    h = (head - head.min()) / (head.max() - head.min()); ax.plot(t, h, color=BLUE, lw=2.5)
    st = "d" if h[0] < .35 else "m"; n = 0
    for i, v in enumerate(h):
        if v < .35: st = "d"
        elif v > .6 and st == "d":
            st = "u"; j = i
            while j < len(h) - 1 and h[j + 1] >= h[j]: j += 1
            ax.plot(t[j], h[j], "o", color=RED, ms=9); n += 1
    ax.set_ylabel(lab, rotation=0, ha="right", va="center"); ax.set_yticks([]); ax.text(1.0, .5, f"{n} reps", transform=ax.transAxes, color=RED, fontweight="bold", va="center")
axs[-1].set_xlabel("seconds"); fig.suptitle("Head height over time: each peak is one rep", fontweight="bold")
plt.tight_layout(); plt.savefig(IMG + "head_height_reps.png", dpi=150); plt.close()
# C: clean step figures for the 3 exercises
E = os.path.join(ROOT, "web/src/lib/session/references/")
for ex in ["sit_to_stand", "mini_squat", "long_arc_quad"]:
    j = json.load(open(E + ex + ".reference.json")); S = j["steps"]
    fig, axs = plt.subplots(1, len(S), figsize=(2.6 * len(S), 4))
    for ax, s in zip(axs, S):
        p = np.array(j["timeline"][s["frame"]]["points"])
        for a_, b_ in BONES: ax.plot(p[[a_, b_], 0], p[[a_, b_], 1], color=BLUE if a_ % 2 else RED, lw=5, solid_capstyle="round")
        ax.scatter(*p[0, :2], s=700, color="#334155"); ax.set_aspect("equal"); ax.set_xlim(-.6, .75); ax.set_ylim(-.1, 1.6); ax.axis("off"); ax.plot([-.6, .75], [-.03, -.03], color="#cbd5e1")
        ax.set_title(f"{S.index(s) + 1}. {s['name']}", fontweight="bold", fontsize=13)
    plt.tight_layout(); plt.savefig(IMG + f"steps_{ex}.png", dpi=150); plt.close()
