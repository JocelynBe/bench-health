# Writes the sit-to-stand tutorial reference (steps + skeleton timeline) and checks every clip passes the steps in order.
import sys, os, json, glob, numpy as np
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from pose_reps import *
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "../../web/src/lib/session/references/sit_to_stand.reference.json")
d = sys.argv[1]; SRC = "front-right-03"
R, vis, yaw = reps(os.path.join(d, SRC + ".json")); m = np.array([x[0] for x in R]).mean(0)
dur = np.array([x[2:] for x in R]).mean(0)  # rise, stand, lower seconds
m[..., 2] -= m[..., 2].mean()  # centre sideways
knee, hip, trunk = feats(m)
lean_f = int(np.argmax((trunk[:NR] >= trunk[:NR].max() - 6) & (knee[:NR] <= knee[0] + 8))) if ((trunk[:NR] >= trunk[:NR].max() - 6) & (knee[:NR] <= knee[0] + 8)).any() else int(np.argmax(trunk[:NR] - 0.5 * (knee[:NR] - knee[0])))
stand_f = NR + NS // 2; end_f = NR + NS + NL - 1
t = np.concatenate([np.linspace(0, dur[0], NR), dur[0] + np.linspace(0, dur[1], NS + 2)[1:-1], dur[0] + dur[1] + np.linspace(0, dur[2], NL)])
STEPS = [
 dict(id="sit", name="Sit tall", cue="Sit at the front of the chair with your back straight.", role="start", frame=0, match=dict(knee_max=130, hip_max=130, trunk_max=15)),
 dict(id="lean_forward", name="Lean forward", cue="Bring your nose over your toes.", role="rep", frame=lean_f, match=dict(knee_max=150, trunk_min=15)),
 dict(id="stand_up", name="Stand up", cue="Push through your feet and stand all the way up.", role="rep", frame=stand_f, match=dict(knee_min=162, hip_min=155, trunk_max=20)),
 dict(id="sit_down", name="Sit down slowly", cue="Lower yourself slowly back onto the chair.", role="rep", frame=end_f, match=dict(knee_max=130, hip_max=130)),
]
def ok(s, k, h, tr):
    mt = s["match"]
    return k <= mt.get("knee_max", 999) and k >= mt.get("knee_min", 0) and h <= mt.get("hip_max", 999) and h >= mt.get("hip_min", 0) and tr >= mt.get("trunk_min", -999) and tr <= mt.get("trunk_max", 999)
for s in STEPS:
    f = s["frame"]; s["t_ms"] = int(t[f] * 1000); s["angles"] = dict(knee=round(float(knee[f])), hip=round(float(hip[f])), trunk=round(float(trunk[f])))
    assert ok(s, knee[f], hip[f], trunk[f]), s
out = dict(exercise_id="sit_to_stand", source_clip=SRC, model="mediapipe-full", coords="metres, x forward, y up, z to the patient's right, origin between the ankles; MediaPipe Pose 33 landmarks",
           duration_ms=int(t[-1] * 1000), steps=STEPS,
           timeline=[dict(t_ms=int(t[i] * 1000), knee=round(float(knee[i]), 1), hip=round(float(hip[i]), 1), trunk=round(float(trunk[i]), 1), points=[[round(float(v), 3) for v in p] for p in m[i]]) for i in range(len(m))])
json.dump(out, open(OUT, "w"))
print("source", SRC, "reps", len(R), "durations rise/stand/lower", dur.round(2), "frames", [s["frame"] for s in STEPS], [s["angles"] for s in STEPS], os.path.getsize(OUT) // 1024, "KB")
# picture
fig = plt.figure(figsize=(12, 7.5)); gs = fig.add_gridspec(2, 4, height_ratios=[3, 1.3])
for c, s in enumerate(STEPS):
    ax = fig.add_subplot(gs[0, c]); p = m[s["frame"]]
    for a_, b_ in BONES: ax.plot(p[[a_, b_], 0], p[[a_, b_], 1], color="#1f77b4" if a_ % 2 else "#d62728", lw=5, solid_capstyle="round")
    ax.scatter(*p[0, :2], s=900, color="#444"); ax.set_aspect("equal"); ax.set_xlim(-0.6, 0.6); ax.set_ylim(-0.1, 1.55); ax.axis("off"); ax.plot([-0.6, 0.6], [-0.03, -0.03], color="#bbb")
    a = s["angles"]; ax.set_title(f"{c + 1}. {s['name']}\n\"{s['cue']}\"\nknee {a['knee']}°, hip {a['hip']}°, trunk lean {a['trunk']}°", fontsize=9)
ax = fig.add_subplot(gs[1, :]); ts = t
ax.plot(ts, knee, label="knee"); ax.plot(ts, hip, label="hip"); ax.plot(ts, trunk, label="trunk lean")
for c, s in enumerate(STEPS): ax.axvline(ts[s["frame"]], color="k", ls=":"); ax.text(ts[s["frame"]], 185, str(c + 1), ha="center")
ax.set_xlabel("seconds"); ax.set_ylabel("degrees"); ax.legend(ncol=3, fontsize=8, loc="center"); ax.set_ylim(-10, 200)
plt.tight_layout(); plt.savefig(os.path.join(HERE, "steps.png"), dpi=85)
# check: does every rep of every clip pass the steps in order?
tot = good = 0
for f in sorted(glob.glob(os.path.join(d, "*.json"))):
    Rc, _, _ = reps(f); res = []
    for seq, *_ in Rc:
        k, h, tr = feats(seq); i = 0; missed = None
        for s in STEPS:
            while i < len(k) and not ok(s, k[i], h[i], tr[i]): i += 1
            if i >= len(k): missed = s["id"]; break
        res.append(missed)
    tot += len(res); good += sum(r is None for r in res)
    print("  %-26s %d/%d reps pass all steps %s" % (os.path.basename(f)[:-5], sum(r is None for r in res), len(res), "" if all(r is None for r in res) else "missed: " + ",".join(sorted({r for r in res if r}))))
print("TOTAL", good, "/", tot)
