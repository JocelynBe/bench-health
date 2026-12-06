// Checks test-clips/manifest.json against the clip files.
//   npm run check-clips
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

const CLIPS = path.resolve("test-clips");
const MAX_SECONDS = 15;
const MAX_BYTES = 3 * 1024 * 1024;

const Entry = z.object({
  file: z.string(),
  exercise_id: z.enum(["sit_to_stand", "mini_squat", "long_arc_quad"]),
  view: z.enum(["angled_45", "side", "front"]),
  facing: z.enum(["left", "right"]),
  /** Left out until it has been counted from the pose output. */
  reps: z.number().int().nonnegative().optional(),
  faults: z.array(z.enum(["not_fully_upright", "pushes_with_hands", "no_forward_lean", "bent_at_top", "drops_into_chair", "feet_too_far_forward"])),
  whole_body_visible: z.boolean(),
  source: z.string().min(1),
  license: z.string().min(1),
});

function probe(file: string, entries: string, stream?: string): string {
  return execFileSync("ffprobe", ["-v", "error", ...(stream ? ["-select_streams", stream] : []), "-show_entries", entries, "-of", "csv=p=0", file]).toString().trim();
}

function mp4s(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? mp4s(path.join(dir, d.name)) : d.name.endsWith(".mp4") ? [path.join(dir, d.name)] : [],
  );
}

const errors: string[] = [];
const manifestPath = path.join(CLIPS, "manifest.json");
const parsed = z.array(Entry).safeParse(fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : []);
const entries = parsed.success ? parsed.data : [];
if (!parsed.success) for (const i of parsed.error.issues) errors.push(`manifest ${i.path.join(".")}: ${i.message}`);

const lines: string[] = [];
for (const e of entries) {
  const file = path.join(CLIPS, e.file);
  if (!fs.existsSync(file)) {
    errors.push(`${e.file}: file is missing`);
    continue;
  }
  const seconds = Number(probe(file, "format=duration"));
  const bytes = fs.statSync(file).size;
  if (seconds > MAX_SECONDS) errors.push(`${e.file}: ${seconds.toFixed(1)} s, longer than ${MAX_SECONDS} s`);
  if (bytes > MAX_BYTES) errors.push(`${e.file}: ${(bytes / 1e6).toFixed(1)} MB, larger than 3 MB`);
  if (probe(file, "stream=index", "a")) errors.push(`${e.file}: has an audio stream`);
  lines.push(`${e.file}  ${e.view} facing ${e.facing}  ${seconds.toFixed(1)} s  ${(bytes / 1e6).toFixed(2)} MB  reps ${e.reps ?? "not counted"}${e.whole_body_visible ? "" : "  feet out of view"}`);
}

const listed = new Set(entries.map((e) => path.join(CLIPS, e.file)));
for (const f of mp4s(CLIPS)) if (!listed.has(f)) errors.push(`${path.relative(CLIPS, f)}: not in the manifest`);

const correctAngled = (facing: string) => entries.some((e) => e.view === "angled_45" && e.facing === facing && !e.faults.length && e.whole_body_visible);
if (!correctAngled("left")) errors.push("coverage: no correct angled clip facing left");
if (!correctAngled("right")) errors.push("coverage: no correct angled clip facing right");
if (!entries.some((e) => !e.whole_body_visible)) errors.push("coverage: no clip with the feet out of view");

for (const l of lines) console.log(l);
if (errors.length) {
  for (const e of errors) console.error(`FAIL ${e}`);
  process.exit(1);
}
console.log(`check-clips: ${entries.length} clips ok`);
