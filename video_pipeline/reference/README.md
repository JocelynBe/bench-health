# Tutorial reference skeletons

Each script writes `web/src/lib/session/references/<exercise>.reference.json`: the tutorial steps and the skeleton timeline of one rep.

```
pip install numpy scipy matplotlib
python3 reference/build_sit_to_stand.py ../web/test-clips/landmarks
python3 reference/build_mini_squat.py ../web/test-clips/landmarks front-01
python3 reference/build_long_arc_quad.py
```

The first two read pose landmarks saved by `npm run pose-eval -- --model mediapipe-full --save-landmarks` (branch `jocelyn/pose-eval`), which writes one JSON file per clip to `../web/test-clips/landmarks/`.

- Reps are cut from the head height curve.
- The skeleton is the average of the reps of one clip, turned to a common frame: x forward, y up, origin between the ankles.
- **Sit to stand** uses `sit_to_stand/front-right-03`. The script also prints how many reps of every clip pass the steps in order, and saves `steps.png`.
- **Mini squat** uses `mini_squat/front-01`, which shows full squats. The rep is cut where the knee reaches 125 degrees and joined to the matching part of the way up. The person holds a weight in front of the chest, so the arms are not the tutorial arm position.
- **Seated knee extension** has no source clip. The script takes the seated frame of the sit-to-stand reference, levels the thighs, and rotates the right lower leg about the knee. Replace it when a real clip exists. Its `knee` value is the exercising leg, not the mean of both (`knee_of` in the file).
