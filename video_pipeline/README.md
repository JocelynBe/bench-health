# Video pipeline

Offline code that turns exercise videos into the tutorial references the session page uses. It is separate from the app in `web/`: nothing here runs in the browser.

```
videos  ->  clips  ->  pose landmarks  ->  reps  ->  reference skeleton + steps  ->  web/src/lib/session/references/*.reference.json
```

| Stage | Where | Command |
| --- | --- | --- |
| Collect and normalize clips | `web/scripts/build-clips.ts`, `web/test-clips/` | `npm run build-clips`, `npm run check-clips` (in `web/`) |
| Pose landmarks per frame | `web/scripts/pose-eval/` on branch `jocelyn/pose-eval` | `npm run pose-eval -- --model mediapipe-full --save-landmarks` |
| Count and cut reps from head height | `reference/pose_reps.py`, `analysis/count.py` | `python3 analysis/count.py <landmarks dir>` |
| Tutorial reference per exercise | `reference/` | see `reference/README.md` |
| Normal movement and deviation checks | `analysis/` | below |

The clip scripts stay in `web/` because they use its npm packages and the pose evaluation branch reads `web/test-clips/`.

## Analysis scripts

All take the folder of landmark JSON files as the only argument and save a plot next to themselves.

- `count.py`: rep count per clip from the head height curve.
- `trajectory.py`: knee, hip and trunk angles of every rep on a common 0 to 100% timeline.
- `template.py`: one shared trajectory with a tolerance band from 10 train clips, checked on 5 held-out clips and leave-one-clip-out. Result: 13 of 21 held-out reps inside the band.
- `template_rel.py`: same, with angles rescaled between each person's own seated and standing values. Result: 15 of 21.
- `within.py`: a person's first two reps as their own reference, later reps checked against it. Result: 28 of 30 within 15 degrees, median deviation 2 to 3 degrees.
- `anomaly.py`: scores each rep by its distance from the range of all other clips, and plots a simulated "not standing fully" rep against it. Result: real reps score at most 3.0, the simulated rep 4.8.
- `compare.py <pose-eval out dir> <manifest.json>`: rep count, head tracking and speed per pose model.

```
pip install numpy scipy matplotlib
```
