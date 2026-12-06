"use client";

// The coach as a 3D person: the mouth follows the coach's voice, and the body can show a reference movement.
import { useEffect, useRef, useState } from "react";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { AvatarPoser } from "@/lib/session/avatar-pose";
import type { ReferenceFrame } from "@/lib/session/steps";

const ASSETS = "/avatar";

/** The stream of the coach's voice: ElevenLabs plays it through an audio element it adds to the page. */
function coachStream(): MediaStream | null {
  for (const a of document.querySelectorAll("audio")) if (a.srcObject instanceof MediaStream && a.srcObject.getAudioTracks().length) return a.srcObject;
  return null;
}

// One sound context for every avatar on the page, with the lip-sync worklet loaded once. It is never closed:
// closing it while the browser is still starting it throws, and browsers only allow a few.
let sound: { ctx: AudioContext; worklet: Promise<void> } | null = null;
function sharedSound() {
  if (!sound || sound.ctx.state === "closed") {
    const ctx = new AudioContext();
    sound = { ctx, worklet: ctx.audioWorklet.addModule(`${ASSETS}/headworklet.min.mjs`) };
  }
  return sound;
}

function chair(seatY: number, z: number) {
  const g = new Group();
  const m = new MeshStandardMaterial({ color: 0x6b5ca5, roughness: 0.8 });
  const box = (w: number, h: number, d: number, x: number, y: number, zz: number) => {
    const b = new Mesh(new BoxGeometry(w, h, d), m);
    b.position.set(x, y, zz);
    g.add(b);
  };
  box(0.46, 0.04, 0.44, 0, seatY - 0.02, z);
  box(0.46, 0.5, 0.04, 0, seatY + 0.25, z - 0.22);
  for (const x of [-0.2, 0.2]) for (const dz of [-0.19, 0.19]) box(0.04, seatY - 0.04, 0.04, x, (seatY - 0.04) / 2, z + dz);
  return g;
}

/**
 * `frame`: the reference position to show with the whole body; without it the coach stands and talks, seen from the chest up.
 * `full`: show the whole body also while standing.
 * `seat`: the frame in which the person sits, to place the chair.
 */
export function CoachAvatar({ frame, seat, full, className }: { frame?: ReferenceFrame | null; seat?: ReferenceFrame; full?: boolean; className?: string }) {
  const node = useRef<HTMLDivElement>(null);
  const shown = useRef<ReferenceFrame | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const moving = !!frame;
  useEffect(() => {
    shown.current = frame ?? null;
  }, [frame]);
  const view = useRef<(moving: boolean) => void>(() => {});
  useEffect(() => view.current(moving), [moving, state]);

  useEffect(() => {
    let gone = false;
    let cleanup = () => {};
    (async () => {
      const [{ TalkingHead }, { HeadAudio }] = await Promise.all([import("@met4citizen/talkinghead"), import("@met4citizen/headaudio/modules/headaudio.mjs")]);
      if (gone || !node.current) return;
      const { ctx, worklet } = sharedSound();
      const head = new TalkingHead(node.current, { audioCtx: ctx, ttsEndpoint: "none", lipsyncModules: [], cameraView: full || shown.current ? "full" : "upper", cameraRotateEnable: false, modelFPS: 30, lightAmbientIntensity: 2.5, avatarIdleEyeContact: 0.6, avatarSpeakingEyeContact: 0.9 });
      // Everything the avatar holds (WebGL, sound) is given back when the screen changes, also while it is still loading.
      let listen: ReturnType<typeof setInterval> | undefined = undefined;
      let source: MediaStreamAudioSourceNode | null = null;
      let audio: InstanceType<typeof HeadAudio> | null = null;
      const wake = () => void ctx.resume().catch(() => {});
      cleanup = () => {
        cleanup = () => {};
        clearInterval(listen);
        window.removeEventListener("pointerdown", wake);
        source?.disconnect();
        audio?.stop();
        audio?.disconnect();
        head.dispose();
      };
      await head.showAvatar({ url: `${ASSETS}/coach.glb`, body: "F", avatarMood: "happy", lipsyncLang: "en" });
      if (gone) return cleanup();
      const poser = new AvatarPoser(head.armature);
      let seatMesh: Group | null = null;
      if (seat) {
        const at = poser.seat(seat.points);
        poser.release();
        seatMesh = chair(at.y - 0.09, at.z - 0.05);
        seatMesh.visible = false;
        head.armature.add(seatMesh);
      }

      // Lip-sync from the sound of the coach's voice.
      let stream: MediaStream | null = null;
      try {
        await worklet;
        audio = new HeadAudio(head.audioCtx, { parameterData: { vadGateActiveDb: -40, vadGateInactiveDb: -60 } });
        await audio.loadModel(`${ASSETS}/model-en-mixed.bin`);
        audio.onvalue = (key, value) => Object.assign(head.mtAvatar[key], { newvalue: value, needsUpdate: true });
        audio.onstarted = () => {
          node.current?.setAttribute("data-speaking", "true");
          if (!shown.current) head.speakWithHands();
        };
        audio.onended = () => node.current?.removeAttribute("data-speaking");
      } catch (e) {
        console.warn("avatar lip-sync unavailable", e);
      }
      if (gone) return cleanup();
      listen = setInterval(() => {
        const s = coachStream();
        if (!audio || s === stream) return;
        source?.disconnect();
        stream = s;
        source = s ? head.audioCtx.createMediaStreamSource(s) : null;
        source?.connect(audio);
        wake();
      }, 500);
      window.addEventListener("pointerdown", wake);

      head.opt.update = (dt) => {
        audio?.update(dt);
        if (shown.current) {
          poser.aim(shown.current.points);
          poser.apply(1 - Math.exp(-dt / 140));
        }
      };
      view.current = (m) => {
        if (!m) poser.release();
        if (seatMesh) seatMesh.visible = m;
        // Seen from the front and a little to the side while moving, so the lean and the knees both show.
        head.armature.rotation.y = m ? 0.9 : 0;
        head.setView(m || full ? "full" : "upper");
      };
      setState("ready");
    })().catch((e) => {
      console.error("avatar failed to load", e);
      if (!gone) setState("failed");
    });
    return () => {
      gone = true;
      cleanup();
    };
    // The avatar is built once; `seat` and `full` do not change for a mounted exercise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === "failed") return null;
  return <div ref={node} data-testid="coach-avatar" data-state={state} className={className} />;
}
