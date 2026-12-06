# Builds the sit-to-stand trajectory (joint angles vs progress) from train clips and checks held-out clips against it.
import json, sys, glob, os
import numpy as np
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from scipy.signal import savgol_filter
d = sys.argv[1]
TEST = ["angled-left-04", "angled-right-05", "front-right-08", "side-right-10"]
GROUP = {"angled-right-11-feet-cut": "angled-right-09"}  # same person
KEYS = ("knee", "hip", "trunk"); NB = 10; CAL = {}; MIN_TOL = {"knee": 15, "hip": 15, "trunk": 10}
J = {"left": dict(sh=11, hip=23, knee=25, ank=27), "right": dict(sh=12, hip=24, knee=26, ank=28)}
def ang(a, b, c):
    u, v = a - b, c - b
    return np.degrees(np.arccos(np.clip((u * v).sum(-1) / (np.linalg.norm(u, axis=-1) * np.linalg.norm(v, axis=-1) + 1e-9), -1, 1)))
def clip_reps(f):
    j = json.load(open(f)); fps = j["fps"]
    fr = [x for x in j["frames"] if x["landmarks"] and x["world"] and len(x["world"]) == 33]
    W = np.array([[[p["x"], p["y"], p["z"]] for p in x["world"]] for x in fr])
    V = np.array([[p["visibility"] for p in x["landmarks"]] for x in fr])
    head = savgol_filter(np.array([1 - x["landmarks"][0]["y"] for x in fr]), int(fps * 0.5) | 1, 2)
    rng = head.max() - head.min(); lo, hi = head.min() + 0.35 * rng, head.min() + 0.6 * rng
    side = max(J, key=lambda s: V[:, [J[s]["hip"], J[s]["knee"], J[s]["ank"]]].mean()); k = J[side]
    sm = lambda a: savgol_filter(a, int(fps * 0.3) | 1, 2)
    tr = (W[:, 11] + W[:, 12]) / 2 - (W[:, 23] + W[:, 24]) / 2
    sig = {"knee": sm(ang(W[:, k["hip"]], W[:, k["knee"]], W[:, k["ank"]])), "hip": sm(ang(W[:, k["sh"]], W[:, k["hip"]], W[:, k["knee"]])),
           "trunk": sm(np.degrees(np.arccos(np.clip(-tr[:, 1] / np.linalg.norm(tr, axis=1), -1, 1))))}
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
        if head[b] >= lo: continue  # clip ends before sitting back down
        a, b = max(a - int(0.3 * fps), 0), min(b + int(0.3 * fps), n - 1)
        seg = slice(a, b + 1); h = head[seg]; top = h.max(); base_up, base_dn = h[: h.argmax() + 1].min(), h[h.argmax():].min()
        i1 = np.argmax(h >= base_up + 0.95 * (top - base_up)); i2 = len(h) - 1 - np.argmax(h[::-1] >= base_dn + 0.95 * (top - base_dn))
        rep = {}
        for phase, sl, base in (("rise", slice(0, i1 + 1), base_up), ("lower", slice(i2, len(h)), base_dn)):
            p = np.clip((h[sl] - base) / (top - base), 0, 1); b_ = np.minimum((p * NB).astype(int), NB - 1)
            for key in KEYS:
                x = sig[key][seg][sl]
                rep[(phase, key)] = np.array([x[b_ == q].mean() if (b_ == q).any() else np.nan for q in range(NB)])
        for key in KEYS: rep[("stand", key)] = np.array([sig[key][seg][i1:i2 + 1].mean()])
        rep["seat"] = {key: sig[key][seg][: int(0.3 * fps) + 1].mean() for key in KEYS}
        out.append(rep)
    # Calibrate on the first rep only: the person's own seated and standing angles.
    if not out: return out
    seat = out[0]["seat"]; stand = {key: out[0][("stand", key)][0] for key in KEYS}
    CAL[os.path.basename(f)[:-5]] = (seat, stand)
    for rep in out:
        for (ph, key) in [c for c in rep if c != "seat"]:
            if key == "trunk": rep[(ph, key)] = rep[(ph, key)] - stand[key]
            else: rep[(ph, key)] = 100 * (rep[(ph, key)] - seat[key]) / (stand[key] - seat[key])
    return out
clips = {os.path.basename(f)[:-5]: clip_reps(f) for f in sorted(glob.glob(os.path.join(d, "*.json")))}
CH = [(ph, k) for ph in ("rise", "stand", "lower") for k in KEYS]
def fit(names):
    R = [r for c in names for r in clips[c]]
    T = {}
    for ch in CH:
        A = np.array([r[ch] for r in R]); m = np.nanmean(A, 0); s = np.nanstd(A, 0)
        T[ch] = (m, np.maximum(2 * s, MIN_TOL[ch[1]]))
    return T
def score(T, names):
    res = {}
    for c in names:
        ins = {k: [] for k in KEYS}; whole = 0
        for r in clips[c]:
            ok_rep = True
            for ch in CH:
                m, tol = T[ch]; x = r[ch]; v = ~np.isnan(x); ok = np.abs(x[v] - m[v]) <= tol[v]
                ins[ch[1]] += list(ok); ok_rep &= ok.mean() >= 0.8
            whole += ok_rep
        res[c] = ({k: 100 * np.mean(v) for k, v in ins.items()}, whole, len(clips[c]))
    return res
def show(res, title):
    print(title)
    for c, (ins, whole, n) in res.items():
        print("  %-26s reps in band %d/%d   samples in band: knee %3.0f%% hip %3.0f%% trunk %3.0f%%" % (c, whole, n, ins["knee"], ins["hip"], ins["trunk"]))
    tot = sum(v[2] for v in res.values())
    print("  TOTAL reps in band %d/%d;" % (sum(v[1] for v in res.values()), tot), " ".join("%s %.0f%%" % (k, sum(v[0][k] * v[2] for v in res.values()) / tot) for k in KEYS))
train = [c for c in clips if c not in TEST]
T = fit(train)
print("train clips", len(train), "reps", sum(len(clips[c]) for c in train), "| test clips", len(TEST), "reps", sum(len(clips[c]) for c in TEST))
show(score(T, train), "TRAIN"); show(score(T, TEST), "TEST (held out)")
loco = {}
for c in clips:
    g = GROUP.get(c, c); tr = [x for x in clips if GROUP.get(x, x) != g]
    loco.update(score(fit(tr), [c]))
show(loco, "LEAVE ONE CLIP OUT")
print("CALIBRATION knee seat/stand, hip seat/stand, trunk seat/stand")
for c, (a, b) in CAL.items(): print("  %-26s" % c, " ".join("%3.0f/%3.0f" % (a[k], b[k]) for k in KEYS))
print("TEMPLATE (train), progress 5..95% in steps of 10: mean / tolerance")
for ch in CH: print("  %-5s %-5s" % ch, " ".join("%3.0f/%-2.0f" % z for z in zip(*T[ch])))
fig, axes = plt.subplots(3, 2, figsize=(11, 9), sharey="row")
x = (np.arange(NB) + 0.5) * 100 / NB
for r_, key in enumerate(KEYS):
    for c_, ph in enumerate(("rise", "lower")):
        ax = axes[r_, c_]; m, tol = T[(ph, key)]
        ax.fill_between(x, m - tol, m + tol, color="C0", alpha=0.2, label="allowed band (train)"); ax.plot(x, m, color="C0", lw=2, label="correct trajectory (train)")
        for i_, c in enumerate(TEST):
            for q, r in enumerate(clips[c]): ax.plot(x, r[(ph, key)], color=f"C{i_+1}", lw=0.8, label=c if q == 0 else None)
        ax.set_title(f"{key} angle, {'standing up' if ph == 'rise' else 'sitting down'}"); ax.set_xlabel("progress: head height, % from seated to standing"); ax.set_ylabel("degrees above own standing lean" if key == "trunk" else "% of own seated-to-standing range")
        if ph == "lower": ax.invert_xaxis()
axes[0, 0].legend(fontsize=7)
plt.tight_layout(); plt.savefig(os.path.join(os.path.dirname(__file__), "template_rel.png"), dpi=80)
json.dump({"progress_pct": list(x), "channels": {f"{ph}.{k}": {"mean": [round(float(v), 1) for v in T[(ph, k)][0]], "tolerance": [round(float(v), 1) for v in T[(ph, k)][1]]} for ph, k in CH}}, open(os.path.join(os.path.dirname(__file__), "template_rel.json"), "w"), indent=1)
