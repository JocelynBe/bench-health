// Puts the pose model files in public/models/ and the coach avatar in public/avatar/ so the browser loads them from this app, not a CDN.
// Runs before `npm run dev` and `npm run build`; does nothing when the files are already there.
import fs from "node:fs";
import path from "node:path";

const WEB = path.resolve(import.meta.dirname, "..");
const DEST = path.join(WEB, "public/models");
const WASM = path.join(WEB, "node_modules/@mediapipe/tasks-vision/wasm");
const VARIANTS = ["full"];

// The coach avatar: a Ready Player Me example from the TalkingHead project, free for non-commercial use (CC BY-NC 4.0).
const AVATAR = "https://raw.githubusercontent.com/met4citizen/TalkingHead/main/avatars/brunette.glb";
const HEADAUDIO = path.join(WEB, "node_modules/@met4citizen/headaudio/dist");

async function avatar() {
  const dest = path.join(WEB, "public/avatar");
  fs.mkdirSync(dest, { recursive: true });
  for (const f of ["headworklet.min.mjs", "model-en-mixed.bin"]) fs.copyFileSync(path.join(HEADAUDIO, f), path.join(dest, f));
  const file = path.join(dest, "coach.glb");
  if (fs.existsSync(file)) return;
  console.log(`downloading ${AVATAR}`);
  const res = await fetch(AVATAR);
  if (!res.ok) throw new Error(`${AVATAR}: ${res.status}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

async function main() {
  await avatar();
  fs.mkdirSync(path.join(DEST, "wasm"), { recursive: true });
  for (const f of fs.readdirSync(WASM)) fs.copyFileSync(path.join(WASM, f), path.join(DEST, "wasm", f));
  for (const v of VARIANTS) {
    const file = path.join(DEST, `pose_landmarker_${v}.task`);
    if (fs.existsSync(file)) continue;
    const url = `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${v}/float16/latest/pose_landmarker_${v}.task`;
    console.log(`downloading ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
