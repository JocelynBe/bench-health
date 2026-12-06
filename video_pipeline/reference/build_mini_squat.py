# Writes the mini squat tutorial reference. The source clips are full squats, so the rep is cut at mini squat depth.
import sys, os, json, glob, numpy as np
from pose_reps import *
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "../../web/src/lib/session/references/mini_squat.reference.json")
d = sys.argv[1]; SRC = sys.argv[2]; DEPTH = 125; N = 30  # knee angle at the bottom, samples per half
R, vis, yaw = reps(os.path.join(d, SRC + ".json"), invert=True)
m = np.array([x[0] for x in R]).mean(0); m[..., 2] -= m[..., 2].mean()
knee = feats(m)[0]; down, up = m[:NR], m[NR + NS:]
kd, ku = knee[:NR], knee[NR + NS:]
i = int(np.argmax(kd <= DEPTH)); j = len(ku) - 1 - int(np.argmax(ku[::-1] <= DEPTH))
def resample(seq, n): return np.stack([[np.interp(np.linspace(0, len(seq) - 1, n), np.arange(len(seq)), seq[:, p, c]) for c in range(3)] for p in range(33)]).transpose(2, 0, 1)
dur = np.array([x[2:] for x in R]).mean(0)
td, tu = max(dur[0] * i / NR, 1.0), max(dur[2] * (len(ku) - j) / NL, 1.0); hold = 0.4
m = np.concatenate([resample(down[: i + 1], N), resample(up[j:], N)])
t = np.concatenate([np.linspace(0, td, N), td + hold + np.linspace(0, tu, N)])
knee, hip, trunk = feats(m)
STEPS = [
 dict(id="stand", name="Stand tall", cue="Stand with your feet shoulder width apart, one hand on a support.", role="start", frame=0, match=dict(knee_min=155, hip_min=150)),
 dict(id="bend_knees", name="Bend your knees", cue="Push your hips back and bend your knees a little. Keep it shallow.", role="rep", frame=N - 1, match=dict(knee_min=100, knee_max=140)),
 dict(id="stand_up", name="Stand back up", cue="Push through your feet and straighten your hips and knees.", role="rep", frame=2 * N - 1, match=dict(knee_min=155, hip_min=150)),
]
write_reference(OUT, "mini_squat", SRC + " (full squat, cut at mini squat depth)", STEPS, m, t, knee, hip, trunk)
# check: every rep of every squat clip reaches each step in order (deep squats pass through the mini squat range)
for f in sorted(glob.glob(os.path.join(d, "qevd*.json")) + glob.glob(os.path.join(d, "physio*.json"))):
    Rc, _, _ = reps(f, invert=True); res = [first_missed(STEPS, *feats(seq)) for seq, *_ in Rc]
    print("  %-22s %d/%d reps pass" % (os.path.basename(f)[:-5], sum(r is None for r in res), len(res)), sorted({r for r in res if r}))
