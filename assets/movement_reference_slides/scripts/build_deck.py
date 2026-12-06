# Builds movement_reference_slides.pptx from the files in ../images. Needs python-pptx and Pillow.
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from PIL import Image
NAVY, BLUE, RED, GREY, LIGHT, WHITE = [RGBColor.from_string(c) for c in ["0F172A", "2563EB", "DC2626", "475569", "EFF6FF", "FFFFFF"]]
import os
HERE = os.path.dirname(os.path.abspath(__file__)); IMG = os.path.join(HERE, "../images/")
P = Presentation(); P.slide_width, P.slide_height = Inches(13.333), Inches(7.5)
def text(s, x, y, w, h, t, size=20, color=NAVY, bold=False, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP):
    tb = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)); tf = tb.text_frame; tf.word_wrap = True; tf.vertical_anchor = anchor
    for i, line in enumerate(t if isinstance(t, list) else [t]):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph(); p.alignment = align; p.space_after = Pt(size * .6)
        r = p.add_run(); r.text = line; r.font.size = Pt(size); r.font.color.rgb = color; r.font.bold = bold; r.font.name = "Calibri"
    return tb
def box(s, x, y, w, h, fill=LIGHT):
    b = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h)); b.fill.solid(); b.fill.fore_color.rgb = fill; b.line.fill.background(); b.adjustments[0] = .08; b.shadow.inherit = False; return b
def pic(s, f, x, y, w=None, h=None):
    iw, ih = Image.open(f).size
    if w and h:  # fit inside
        if iw / ih > w / h: h2 = w * ih / iw; y += (h - h2) / 2; h = h2
        else: w2 = h * iw / ih; x += (w - w2) / 2; w = w2
    return s.shapes.add_picture(f, Inches(x), Inches(y), Inches(w) if w else None, Inches(h) if h else None)
def slide(kicker, title, notes="", ts=34):
    s = P.slides.add_slide(P.slide_layouts[6])
    text(s, .7, .45, 12, .4, kicker.upper(), 14, BLUE, True); text(s, .7, .8, 12, 1, title, ts, NAVY, True)
    if notes: s.notes_slide.notes_text_frame.text = notes
    return s
def bullets(s, items, x=.7, y=2.0, w=5.4, size=20):
    text(s, x, y, w, 5, items, size, GREY)
def stat(s, x, y, big, small, w=2.7, color=BLUE):
    box(s, x, y, w, 1.5); text(s, x, y + .12, w, .7, big, 32, color, True, PP_ALIGN.CENTER); text(s, x + .1, y + .85, w - .2, .6, small, 13, GREY, False, PP_ALIGN.CENTER)

# 1 title
s = P.slides.add_slide(P.slide_layouts[6]); bg = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, P.slide_width, P.slide_height); bg.fill.solid(); bg.fill.fore_color.rgb = NAVY; bg.line.fill.background()
text(s, .9, 2.2, 11.5, 1.8, "Teaching the app what good movement looks like", 50, WHITE, True)
text(s, .9, 4.3, 11.5, 1, "From everyday videos to guided tutorials and deviation detection for knee rehab at home", 24, RGBColor.from_string("93C5FD"))
text(s, .9, 6.4, 11.5, .5, "Virtual physical therapy session  |  Health Frontier Hackathon", 16, RGBColor.from_string("94A3B8"))

# 2 pipeline
s = slide("The idea", "Videos in, a movement coach out", "Overview. Stages 1 to 4 are built and in the repo (video_pipeline/). Stage 5 is analysed offline on saved clips and is the next thing to wire into the live session.")
st = [("1  Collect", "Real people doing the exercise at home, from any camera angle"), ("2  Track", "A pose model turns each frame into a 33-point skeleton"), ("3  Segment", "Head height over time cuts the video into single reps"),
      ("4  Teach", "Reps become ordered steps with a reference skeleton"), ("5  Monitor", "Correct reps define normal movement; we flag what falls outside")]
for i, (a, b) in enumerate(st):
    x = .7 + i * 2.42; box(s, x, 2.5, 2.2, 2.9, LIGHT if i < 4 else RGBColor.from_string("FEF2F2"))
    text(s, x + .15, 2.7, 1.9, .5, a, 18, BLUE if i < 4 else RED, True); text(s, x + .15, 3.4, 1.9, 2, b, 16, GREY)
text(s, .7, 5.9, 12, .8, "No motion-capture lab, no sensors, no hand labelling: a phone camera and public video are enough to start.", 20, NAVY, True)

# 3 collect
s = slide("1  Collect", "Real home videos, not studio footage", "15 sit-to-stand clips: 11 from the Stanford sit2stand study (participants filmed themselves at home, faces blurred), 4 cut from our own videos. Views: 7 angled, 5 front, 3 side, labelled by eye. Squat clips from two public exercise datasets. Seated knee extension has no public clip yet, so its tutorial skeleton is synthetic. Licences: Stanford has no explicit licence; squat source has none stated. Fine for a hackathon, to be cleared before shipping.")
bullets(s, ["We cannot control where a patient puts their phone, so we test on front, angled and side views.", "Sources: a Stanford home sit-to-stand study, our own recordings, and public squat datasets.", "A script downloads, trims and checks every clip, so the set can be rebuilt and extended."], w=5.2)
for i, f in enumerate(["clip_frames_1", "clip_frames_2", "clip_frames_3", "clip_frames_4"]): pic(s, IMG + f + ".jpg", 6.3 + (i % 2) * 3.35, 1.95 + (i // 2) * 2.5, 3.2, 2.35)
stat(s, .7, 5.5, "15", "sit-to-stand clips", 1.6); stat(s, 2.45, 5.5, "3", "camera views", 1.6); stat(s, 4.2, 5.5, "58", "reps found", 1.6)

# 4 track
s = slide("2  Track", "Every frame becomes a 3D skeleton", "MediaPipe Pose Full, run in headless Chrome over the clips, the same model that will run in the patient's browser. Picture: the averaged rep of three clips (side, front, angled), turned to a common side view. Shapes agree across views, but angles differ by person and view, which matters for slide 8.")
bullets(s, ["MediaPipe Pose runs in the browser: the video never leaves the patient's device.", "33 body points in 3D, so we can turn every clip to the same viewpoint.", "From the skeleton we read three signals: knee angle, hip angle and trunk lean."], w=4.6)
stat(s, .7, 5.5, "99-100%", "of frames with the head tracked, on every clip", 4.4)
pic(s, IMG + "skeleton_views.png", 5.6, 1.9, 7.3, 5.2)

# 5 segment
s = slide("3  Segment", "Counting reps by watching the head rise", "Rep counting uses only the vertical position of the nose landmark, smoothed. A rep is a rise from the lower part of the range to the upper part. Counts shown are from the real clips. This was more reliable than a knee-angle threshold, which disagreed on 5 of 15 clips. No independent hand count was made for every clip; curves were checked against the video.")
bullets(s, ["One signal: how high the head is in the image.", "Each peak is one stand-up. No labels, no per-exercise tuning.", "Works from the front, at an angle, from the side, and with the feet out of frame.", "Each rep is then stretched onto a common 0 to 100% timeline so reps can be compared."], w=4.6)
pic(s, IMG + "head_height_reps.png", 5.5, 1.9, 7.5, 5.2)

# 6 teach
s = slide("4  Teach", "Reps become a step-by-step tutorial", "Sit to stand: 5 reps of the cleanest clip averaged into a 70-frame skeleton timeline, steps picked on it. Mini squat: from a full-depth squat clip, cut at mini squat depth. Seated knee extension: SYNTHETIC, made by rotating the lower leg of the seated pose, because no public clip was found; thresholds untested on real movement.")
for i, (ex, lab, note) in enumerate([("sit_to_stand", "Sit to stand", "from real home video"), ("mini_squat", "Mini squat", "from a public squat clip"), ("long_arc_quad", "Seated knee extension", "synthetic for now")]):
    x = .5 + i * 4.2; box(s, x, 1.9, 4.0, 3.5, RGBColor.from_string("F8FAFC")); text(s, x + .2, 2.0, 3.6, .4, lab, 18, NAVY, True); text(s, x + .2, 2.4, 3.6, .4, note, 13, GREY)
    pic(s, IMG + f"steps_{ex}.png", x + .1, 2.8, 3.8, 2.5)
bullets(s, ["Each step = a reference pose + a plain instruction + a pass rule on knee, hip and trunk angles.", "The patient must complete the steps in order; the full skeleton timeline plays as the demo."], y=5.7, w=12, size=19)

# 7 app
s = slide("4  Teach", "Live in the session page", "Built and tested: the reference files, the step drawings, the playback, and the step-order check (unit tests + browser check). Not built yet: the live camera feeding the step check. 45 of 58 reps pass all four steps in order; the 13 misses are in three clips, mostly people who stand without leaning forward.")
pic(s, IMG + "session_page.png", 8.2, .35, 4.6, 6.8)
bullets(s, ["The patient opens their session link and sees today's exercises with the reference figures.", "\"Show me the movement\" animates the full rep.", "The step check takes knee, hip and trunk angles and only advances when the current step is matched."], w=6.3)
stat(s, .7, 5.3, "45 / 58", "recorded reps pass all four sit-to-stand steps in order", 3.0); stat(s, 3.9, 5.3, "3", "exercises with a tutorial reference", 3.0)

# 8 normal
s = slide("5  Monitor", "Correct reps define normal, the rest stands out", ts=30, notes="Left: knee angle of all 58 real reps from 15 clips, all assumed correct; band is 2 standard deviations around the mean. Right: anomaly score = average distance from the typical rep over the worst 20% of the rep, in standard deviations. Each real rep is scored against the other clips only (its own clip left out). Real reps: median 1.4, max 3.0. THE RED REP IS SIMULATED (the typical rep with the knee stopping near 145 degrees instead of 168); it scores 4.8. We have no recorded faulty reps yet, so detection rate on real faults is not measured. Only the knee angle is shown; hip and trunk work the same way. The band is wide while rising and lowering, so faults there (for example dropping into the chair) are harder to catch with one population model than faults at the end positions.")
pic(s, IMG + "anomaly.png", .4, 1.75, 9.0, 3.7)
stat(s, 9.7, 1.9, "58", "real reps define the normal range", 3.1); stat(s, 9.7, 3.6, "0", "real reps score above 3", 3.1); stat(s, 9.7, 5.3, "4.8", "score of the simulated faulty rep", 3.1, RED)
text(s, .7, 5.65, 8.6, 1.5, ["We never tell the system what a mistake looks like. It learns the range of correct movement, and scores how far each new rep falls outside it.", "A rep that stops short of standing is far outside anything in the data."], 18, GREY)

# 9 deviation
s = slide("5  Monitor", "How anomaly detection fits in a session", "This slide is the design that follows from the data, not a finished feature. The step check exists as code and is tested on saved clips; the anomaly score was computed offline on saved clips with one simulated fault. Per-person check: 28 of 30 later reps stay within 15 degrees of the person's own first two reps, median 2 to 3 degrees, which is why a personal reference can tighten the range, but it must itself pass the population check so that a patient who always does it wrong is not treated as normal.")
for i, (h, c, t) in enumerate([("1  Did you do the movement?", BLUE, ["Shared steps, in order: sit, lean, stand, sit.", "Guides the tutorial and validates each rep."]),
                               ("2  Was it normal?", RED, ["Each rep is scored against the range learned from correct reps.", "Flags not standing fully, excess lean or an uneven descent, without a rule per fault."]),
                               ("3  Is it still your best?", NAVY, ["Once a patient's reps pass 1 and 2, they tighten the range to that person.", "Catches fatigue and compensation early."])]):
    x = .7 + i * 4.05; box(s, x, 2.0, 3.85, 3.5, [LIGHT, RGBColor.from_string("FEF2F2"), RGBColor.from_string("F8FAFC")][i]); text(s, x + .25, 2.15, 3.4, .5, h, 17, c, True); text(s, x + .25, 2.9, 3.4, 2.5, t, 17, GREY)
text(s, .7, 5.8, 12, 1.2, "More videos make the normal range sharper, and every new exercise gets the same treatment: collect, track, learn normal, flag the rest.", 20, NAVY, True)

# 10 next
s = slide("Where we are", "Built today, and what comes next", "Honest status. Everything in the left column is committed on jocelyn/video-session; pipeline code is in video_pipeline/.")
box(s, .7, 1.9, 5.8, 4.9); text(s, 1.0, 2.05, 5.2, .5, "Working now", 24, BLUE, True)
text(s, 1.0, 2.75, 5.3, 4, ["Clip collection and checks (15 clips, 3 views)", "Pose tracking and rep counting from head height", "Tutorial references for 3 exercises", "Step figures and playback in the session page", "Step-order check, tested on recorded reps", "Normal range learned from 58 reps; simulated fault flagged"], 17, GREY)
box(s, 6.85, 1.9, 5.8, 4.9, RGBColor.from_string("F8FAFC")); text(s, 7.15, 2.05, 5.2, .5, "Next", 24, NAVY, True)
text(s, 7.15, 2.75, 5.3, 4, ["Live camera driving the step check", "Anomaly score running live on each rep", "Real footage for seated knee extension", "Clips of common faults to measure detection", "Voice coaching on each flag", "Trends per patient for the provider"], 17, GREY)
P.save(os.path.join(HERE, "../movement_reference_slides.pptx"))
