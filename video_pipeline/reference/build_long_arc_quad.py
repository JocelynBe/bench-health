# Writes the seated knee extension tutorial reference. No source clip exists yet: the seated skeleton comes from the
# sit-to-stand reference and the right lower leg is rotated about the knee. Replace with a real clip when one is recorded.
import os, json, numpy as np
from pose_reps import *
HERE = os.path.dirname(os.path.abspath(__file__)); EX = os.path.join(HERE, "../../web/src/lib/session/references")
OUT = os.path.join(EX, "long_arc_quad.reference.json")
seat = np.array(json.load(open(os.path.join(EX, "sit_to_stand.reference.json")))["timeline"][0]["points"])
HIP, KNEE, LEG = 24, 26, [28, 30, 32]; TOP = 170
# sit back: thighs level on the seat, upper body moved with the hips
old = seat[[23, 24]].copy()
for h, k in ((23, 25), (24, 26)):
    v = seat[h] - seat[k]; seat[h] = seat[k] + [-np.hypot(v[0], v[1]), 0, v[2]]
upper = [i for i in range(33) if i < 23]; seat[upper] += (seat[[23, 24]] - old).mean(0)
def kang(p): return float(ang(p[HIP], p[KNEE], p[28]))
def pose(theta):  # rotate the lower leg about the knee, in the forward/up plane
    p = seat.copy(); c, s = np.cos(theta), np.sin(theta)
    for i in LEG:
        v = p[i] - p[KNEE]; p[i] = p[KNEE] + [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]]
    return p
full = max((np.radians(sg * (TOP - kang(seat))) for sg in (1, -1)), key=lambda th: pose(th)[28][0])
ease = lambda n: (1 - np.cos(np.linspace(0, np.pi, n))) / 2
prog = np.concatenate([ease(25), np.ones(10), 1 - ease(35)]); t = np.concatenate([np.linspace(0, 1.5, 25), 1.5 + np.linspace(0, 2, 12)[1:-1], 3.5 + np.linspace(0, 2.5, 35)])
m = np.array([pose(full * x) for x in prog])
knee = np.array([kang(p) for p in m]); _, hip, trunk = feats(m)
STEPS = [
 dict(id="sit", name="Sit back", cue="Sit back in the chair with both feet on the floor. Hold the sides of the seat.", role="start", frame=0, match=dict(knee_max=120, hip_max=130)),
 dict(id="straighten", name="Straighten your knee", cue="Lift your foot until your leg is straight out in front. Keep your thigh on the chair.", role="rep", frame=29, match=dict(knee_min=155, hip_max=130)),
 dict(id="lower", name="Lower slowly", cue="Bring your foot back to the floor slowly.", role="rep", frame=len(m) - 1, match=dict(knee_max=120, hip_max=130)),
]
write_reference(OUT, "long_arc_quad", "synthetic: seated frame of the sit-to-stand reference, right lower leg rotated about the knee", STEPS, m, t, knee, hip, trunk, knee_of="exercising_leg")
