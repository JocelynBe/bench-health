# Video session: public exercise video sources

Sources found on Dec 4 for testing pose tracking. Only the first one is in use. Check the license before committing clips from any of the others.

| Exercise | Source | Contents | License and status |
|---|---|---|---|
| `sit_to_stand` | [Stanford sit2stand study](https://github.com/stanfordnmbl/sit2stand-analysis) | 50 home phone videos of the five-times sit-to-stand test, faces blurred. No other exercise. | No explicit license. 11 clips are in `web/test-clips/`. |
| `sit_to_stand` | CDC "30-Second Chair Stand Test" on Wikimedia Commons | One front and one angled segment. A clinician stands next to the patient. | Public domain. Not used. |
| `mini_squat` | [REHAB26-ViewAngles](https://zenodo.org/records/23018128) | Squats by 5 people, 3 phones at 0, 45 and 90 degrees, person rotated in 10 degree steps. Each rep labelled correct or with an error (too shallow, knees inward, knees past toes, heels lifted, torso tilted). MediaPipe Pose Full joints included. | Non-commercial research only. `videos.zip` is 8.4 GB. Not downloaded. |
| `mini_squat` | [REHAB24-6](https://zenodo.org/records/13305826) | Squats from 2 cameras, correct and incorrect reps labelled, motion capture joints. | Non-commercial research only. Not downloaded. |
| `mini_squat`, `sit_to_stand` | [OpenCap lab validation](https://simtk.org/projects/opencap) | 10 people, 5 cameras, squats and sit-to-stand, with motion capture. | License not read. `LabValidation_withVideos.zip` is 19 GB. Not downloaded. |
| `long_arc_quad` | [UCOPhyRehab](https://github.com/AVAuco/ucophyrehab) | "Seated, raise the leg as high as possible", 27 people, left and right. Closest match found, not confirmed to be a long arc quad. | Video access and license not checked. |
| `long_arc_quad` | [KneE-PAD](https://zenodo.org/records/12112951) | Knee patients doing squats and leg extension, 289 MB archive. | Mainly wearable sensor data. Video content and license not checked. |

The other two exercises are built in E-006, so nothing was downloaded for them.

## Checked on Dec 5 for mini squat and seated knee extension

| Source | What it has | Status |
| --- | --- | --- |
| EdgeVLM-Labs/physio-exercise-videos (Hugging Face) | 13 exercises, 6 to 16 phone clips each, one tar of 2.3 GB. E11 is front-view full squats, E5 a standing exercise, the rest are floor exercises. No seated knee extension | In use: one E11 clip is the mini squat source. No license stated |
| Voxel51/qualcomm-exercise-video-dataset-benchmark (Hugging Face, QEVD-FIT-COACH) | 74 workout videos of about 2.5 minutes, front view, some rotated 90 degrees. Squat segments are marked by "Moving on to squats!" in `samples.json` | Used locally to check the mini squat steps, not committed. Qualcomm research license |
| REHAB26-ViewAngles, REHAB24-6 (Zenodo) | See above | Zenodo answered 403 "unusual traffic from your network" from our build machine, so nothing was downloaded |
| UCOPhyRehab | Exercises 01 and 05 are a seated leg raise, 5 cameras | Download only by email request to inforeha@uco.es |

No public clip of a seated knee extension was found. Its tutorial skeleton is synthetic (see `video_pipeline/reference/README.md`).
