# Test clips

Short videos of people doing sit to stand, used to test pose tracking and rep counting. `manifest.json` describes each clip.

## What is here

- Clips 01 to 11 come from the Stanford sit2stand study: participants filmed themselves at home doing five sit to stands, faces blurred. Clip 11 is clip 09 with the bottom cut off so the feet are out of view.
- `view` and `facing` were labelled by eye and are approximate. `facing` is the side of the image the person's front points to.
- `reps` is the number of times the person stands up in the clip. It was counted from the pose output (MediaPipe Pose full): the height of the head over time, counting each rise from the lower part of its range to the upper part. It is kept in `sources.json` and copied to the manifest.

## Commands

- `npm run build-clips` downloads the sources in `sources.json`, trims and re-encodes them, and rewrites `manifest.json`. Needs `ffmpeg` and `git fetch origin main`.
- `npm run check-clips` checks the manifest against the files: every clip listed, at most 15 s, at most 3 MB, no audio, and coverage (a correct angled clip facing each way, one clip with the feet out of view).

## Adding a clip

1. Record on a phone at about hip height, about 2.5 m away, whole body in frame from head to feet, person turned about 45 degrees to the camera. Four or five reps, under 15 seconds.
2. Add an entry to `sources.json` (a `drive_id`, or a `main_path` for a video committed to the repository), with `view`, `facing`, and `start` and `duration` if it needs trimming.
3. Run `npm run build-clips`, then `npm run check-clips`.
