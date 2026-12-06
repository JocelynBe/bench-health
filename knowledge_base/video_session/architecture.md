# Video session (component C): decisions and reasons

Background from the Dec 4 planning session. Nothing here is built or tested yet.

## Decisions

| Decision | Reason |
|---|---|
| No generated video of the patient as an avatar | Generation takes tens of seconds to minutes and can warp limbs, which is a bad demonstration. Accurate tracking and clear corrections matter more. |
| Exercises are ordered steps, each with a target position | The patient learns one position at a time, and the page can wait until each is matched. |
| Two modes, tutorial and reps, over the same steps | Teaching needs to wait for the patient; doing sets must not. |
| Target drawn as a filled shape sized to the patient and seen from their angle | It reads as a person and works for any body size and camera position. |
| Compare joint angles, matched by point in the movement, not by time | Angles do not depend on body size or distance, and a slow patient is not wrong. |
| Faults are named rules that must persist before being reported | The patient hears what to change and why, and tracking jitter does not trigger feedback. |
| Tracking runs in the browser | Sending video to a server adds delay and complexity. |
| Objects such as the chair are outlined once at setup, on a Modal GPU | Pose tracking does not see objects, the chair does not move, and delay does not matter at setup. |
| About 45 degrees to the camera for `sit_to_stand` and `long_arc_quad`, facing it for `mini_squat` | The patient must see the screen while the camera sees the knee angle. Knee alignment in the squat is visible only from the front. |
| First exercises: `sit_to_stand`, `long_arc_quad`, `mini_squat` | Clear start and end positions and visible movement. `straight_leg_raise` and `quad_set` are done lying down or barely move. |
| Screen controls for the agent are ElevenLabs client tools, not MCP | The screen is in the patient's browser. The ElevenLabs docs say MCP is not available for HIPAA use. |
| Every rep goes to the agent as background context; it gets a turn only at notable moments and may stay silent | Otherwise it would talk over every rep. Based on the ElevenLabs docs (contextual update, user message, skip turn), not tested. |
| Track 10 progress dimensions as the north star | These are what a PT follows, and the provider needs them for the surgery decision. |

## Open

- Pose and object models are not chosen or tested.
- Target angles, ranges and fault lists are drafts and need review by a physical therapist.
- The self-reported function questionnaire is not chosen.
- The agent's screen controls are not prioritized.
- `SPEC.md` does not yet provide what the session needs beyond today's plan and results.
