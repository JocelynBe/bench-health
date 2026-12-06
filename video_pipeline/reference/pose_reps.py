# Builds a reference skeleton timeline for one sit-to-stand rep from saved pose landmarks.
import json, sys, glob, os
import numpy as np
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from scipy.signal import savgol_filter
BONES = [(11,12),(11,23),(12,24),(23,24),(23,25),(25,27),(24,26),(26,28),(27,31),(28,32),(27,29),(28,30),(29,31),(30,32),(11,13),(13,15),(12,14),(14,16),(0,7),(0,8)]
NR, NS, NL = 30, 10, 30  # samples for rise, stand, lower
def ang(a, b, c):
    u, v = a - b, c - b
    return np.degrees(np.arccos(np.clip((u * v).sum(-1) / (np.linalg.norm(u, axis=-1) * np.linalg.norm(v, axis=-1) + 1e-9), -1, 1)))
def feats(P):  # P: (..., 33, 3) canonical: x forward, y up
    knee = (ang(P[..., 23, :], P[..., 25, :], P[..., 27, :]) + ang(P[..., 24, :], P[..., 26, :], P[..., 28, :])) / 2
    hip = (ang(P[..., 11, :], P[..., 23, :], P[..., 25, :]) + ang(P[..., 12, :], P[..., 24, :], P[..., 26, :])) / 2
    tr = (P[..., 11, :] + P[..., 12, :]) / 2 - (P[..., 23, :] + P[..., 24, :]) / 2
    trunk = np.degrees(np.arctan2(tr[..., 0], tr[..., 1]))  # forward lean, signed
    return knee, hip, trunk
def load(f, invert=False):
    j = json.load(open(f)); fps = j["fps"]
    fr = [x for x in j["frames"] if x["landmarks"] and x["world"] and len(x["world"]) == 33]
    W = np.array([[[p["x"], p["y"], p["z"]] for p in x["world"]] for x in fr])
    V = np.array([[p["visibility"] for p in x["world"]] for x in fr])
    W = savgol_filter(W, int(fps * 0.3) | 1, 2, axis=0)
    head = savgol_filter(np.array([1 - x["landmarks"][0]["y"] for x in fr]), int(fps * 0.5) | 1, 2)
    # canonical frame: y up, person faces +x, ankles at origin
    W = W * np.array([1, -1, -1])
    across = (W[:, 24] - W[:, 23] + W[:, 12] - W[:, 11])[:, [0, 2]]  # left -> right, horizontal
    top = head > head.min() + 0.8 * (head.max() - head.min())
    a = across[top].mean(0); yaw = np.arctan2(a[0], a[1])  # rotate so left->right is +z... then forward is +x
    c, s = np.cos(yaw), np.sin(yaw)
    X = c * W[..., 0] - s * W[..., 2]; Z = s * W[..., 0] + c * W[..., 2]
    P = np.stack([X, W[..., 1], Z], -1)
    # right-handed, y up: forward = up x (left->right)... check nose is in front of the shoulders, else flip
    if (P[top, 0, 0] - P[top, 11:13, 0].mean(1)).mean() < 0: P[..., 0] *= -1; P[..., 2] *= -1
    P = P - ((P[:, 27] + P[:, 28]) / 2)[:, None, :]
    if invert: head = -head  # squat: a rep is down then up
    return fps, P, V, head, np.degrees(yaw)
def reps(f, invert=False):
    fps, P, V, head, yaw = load(f, invert)
    rng = head.max() - head.min(); lo, hi = head.min() + 0.35 * rng, head.min() + 0.6 * rng
    n = len(head); ups = []; state = "mid"
    for i, v in enumerate(head):
        if v < lo: state = "down"
        elif v > hi and state == "down": ups.append(i); state = "up"
    out = []
    for u in ups:
        a = u
        while a > 0 and head[a] >= lo: a -= 1
        b = u
        while b < n - 1 and head[b] >= lo: b += 1
        if head[b] >= lo or a == 0 and head[0] >= lo: continue
        a, b = max(a - int(0.5 * fps), 0), min(b + int(0.5 * fps), n - 1)
        h = head[a:b + 1]; top = h.max(); bu, bd = h[: h.argmax() + 1].min(), h[h.argmax():].min()
        i1 = int(np.argmax(h >= bu + 0.95 * (top - bu))); i2 = int(len(h) - 1 - np.argmax(h[::-1] >= bd + 0.95 * (top - bd)))
        idx = np.concatenate([np.linspace(a, a + i1, NR), np.linspace(a + i1, a + i2, NS + 2)[1:-1], np.linspace(a + i2, b, NL)])
        k = np.arange(n)
        seq = np.stack([[np.interp(idx, k, P[:, j, d]) for d in range(3)] for j in range(33)]).transpose(2, 0, 1)
        out.append((seq, (b - a) / fps, i1 / fps, (i2 - i1) / fps, (b - a - i2) / fps))
    vis = V[:, [11, 12, 23, 24, 25, 26, 27, 28]].mean()
    return out, vis, yaw
def step_ok(s, k, h, tr):
    mt = s["match"]
    return mt.get("knee_min", 0) <= k <= mt.get("knee_max", 999) and mt.get("hip_min", 0) <= h <= mt.get("hip_max", 999) and mt.get("trunk_min", -999) <= tr <= mt.get("trunk_max", 999)
def first_missed(steps, k, h, tr):  # None when the rep reaches every step in order
    i = 0
    for s in steps:
        while i < len(k) and not step_ok(s, k[i], h[i], tr[i]): i += 1
        if i >= len(k): return s["id"]
    return None
def write_reference(out, exercise_id, src, steps, m, t, knee, hip, trunk, knee_of="both_legs_mean"):
    for s in steps:
        f = s["frame"]; s["t_ms"] = int(t[f] * 1000); s["angles"] = dict(knee=round(float(knee[f])), hip=round(float(hip[f])), trunk=round(float(trunk[f])))
        assert step_ok(s, knee[f], hip[f], trunk[f]), s
    assert first_missed(steps, knee, hip, trunk) is None
    json.dump(dict(exercise_id=exercise_id, source_clip=src, model="mediapipe-full", knee_of=knee_of,
        coords="metres, x forward, y up, z to the patient's right, origin between the ankles; MediaPipe Pose 33 landmarks",
        duration_ms=int(t[-1] * 1000), steps=steps,
        timeline=[dict(t_ms=int(t[i] * 1000), knee=round(float(knee[i]), 1), hip=round(float(hip[i]), 1), trunk=round(float(trunk[i]), 1), points=[[round(float(v), 3) for v in p] for p in m[i]]) for i in range(len(m))]), open(out, "w"))
    print(exercise_id, "source", src, "duration", round(float(t[-1]), 2), "s", [(s["id"], s["frame"], s["angles"]) for s in steps])
