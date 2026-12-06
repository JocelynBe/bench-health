# Movement reference slides

Deck on how exercise videos become tutorials and a "normal movement" range for anomaly detection.

- `movement_reference_slides.pptx`, `movement_reference_slides.pdf`: the deck. Caveats and exact numbers are in the speaker notes.
- `images/`: every picture used in the deck, one file each.
- `scripts/`: rebuild the figures and the deck.

| Image | Slide | Made by |
| --- | --- | --- |
| `clip_frames_1..4.jpg` | 3 | frames cut from the sit-to-stand clips |
| `skeleton_views.png` | 4 | local plot of the averaged rep of three clips |
| `head_height_reps.png` | 5 | `scripts/build_figures.py` |
| `steps_*.png` | 6 | `scripts/build_figures.py` |
| `session_page.png` | 7 | screenshot of the session page |
| `anomaly.png` | 8 | `video_pipeline/analysis/anomaly.py` |

The red rep in `anomaly.png` is simulated.

```
pip install python-pptx pillow numpy scipy matplotlib
python3 scripts/build_figures.py <landmarks dir>
python3 scripts/build_deck.py
```
