// Downloads the source videos listed in test-clips/sources.json, trims and re-encodes them
// (720p H.264, no audio) into test-clips/, and writes test-clips/manifest.json.
//   npm run build-clips
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

interface Source {
  file: string;
  /** Google Drive file id in the Stanford sit2stand video folder. */
  drive_id?: string;
  /** Path of a video on origin/main. */
  main_path?: string;
  start?: number;
  duration?: number;
  /** Fraction of the height to cut off the bottom, to put the feet out of view. */
  crop_bottom?: number;
  /** Stand-ups counted from the head height curve of the pose output. */
  reps?: number;
  view: string;
  facing: string;
  whole_body_visible?: boolean;
}

const CLIPS = path.resolve("test-clips");
const STANFORD = {
  source: "Stanford sit2stand study videos, https://github.com/stanfordnmbl/sit2stand-analysis",
  license: "No explicit license. Published as public study data (Boswell et al., npj Digital Medicine 2023).",
};

async function fetchSource(s: Source, dir: string): Promise<string> {
  const out = path.join(dir, path.basename(s.file) + ".src");
  if (s.drive_id) {
    const res = await fetch(`https://drive.usercontent.google.com/download?id=${s.drive_id}&export=download&confirm=t`);
    if (!res.ok) throw new Error(`${s.drive_id}: ${res.status}`);
    fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  } else if (s.main_path) {
    fs.writeFileSync(out, execFileSync("git", ["show", `origin/main:${s.main_path}`], { maxBuffer: 1 << 28 }));
  } else {
    throw new Error(`${s.file}: needs drive_id or main_path`);
  }
  return out;
}

async function main() {
  const sources: Source[] = JSON.parse(fs.readFileSync(path.join(CLIPS, "sources.json"), "utf8"));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "clips-"));
  const manifest = [];
  for (const s of sources) {
    const src = await fetchSource(s, tmp);
    const dest = path.join(CLIPS, s.file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const crop = s.crop_bottom ? `crop=iw:ih*${1 - s.crop_bottom}:0:0,` : "";
    execFileSync("ffmpeg", [
      "-v", "error", "-y",
      ...(s.start ? ["-ss", String(s.start)] : []),
      "-i", src,
      ...(s.duration ? ["-t", String(s.duration)] : []),
      "-an", "-vf", `${crop}scale=-2:720`, "-r", "30",
      "-c:v", "libx264", "-crf", "26", "-pix_fmt", "yuv420p", "-movflags", "+faststart", dest,
    ]);
    manifest.push({
      file: s.file,
      exercise_id: "sit_to_stand",
      view: s.view,
      facing: s.facing,
      ...(s.reps === undefined ? {} : { reps: s.reps }),
      faults: [],
      whole_body_visible: s.whole_body_visible ?? true,
      ...(s.drive_id
        ? { source: `${STANFORD.source} (Drive file ${s.drive_id})`, license: STANFORD.license }
        : { source: `${s.main_path} on main`, license: "Unknown. Added to the repository by Jocelyn." }),
    });
    console.log(`built ${s.file}`);
  }
  fs.writeFileSync(path.join(CLIPS, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  fs.rmSync(tmp, { recursive: true });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
