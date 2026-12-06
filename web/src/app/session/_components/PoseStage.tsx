"use client";

// Full-screen mirrored camera image with the patient's tracked body drawn on it.
// Tracking runs in the browser (MediaPipe Pose Landmarker); no video leaves the device.
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import type { PoseLandmarker } from "@mediapipe/tasks-vision";
import { JOINTS, type Landmark, type PoseFrame, type Side } from "@/lib/session/angles";

export type StageStatus = "starting" | "tracking" | "lost" | "denied" | "unavailable" | "error";

const VISIBLE = 0.5;
const LOST_AFTER_MS = 1000;
const BONES: [number, number][] = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31],
  [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
];

export const isVisible = (l?: Landmark) => (l?.visibility ?? 0) >= VISIBLE;

async function createLandmarker(): Promise<PoseLandmarker> {
  const { FilesetResolver, PoseLandmarker } = await import("@mediapipe/tasks-vision");
  const fileset = await FilesetResolver.forVisionTasks("/models/wasm");
  const options = (delegate: "GPU" | "CPU") => ({
    baseOptions: { modelAssetPath: "/models/pose_landmarker_full.task", delegate },
    runningMode: "VIDEO" as const,
    numPoses: 1,
  });
  // ?delegate=cpu skips the GPU, for machines where the browser's GPU is emulated and slow.
  const cpuOnly = new URLSearchParams(window.location.search).get("delegate") === "cpu";
  try {
    if (cpuOnly) throw new Error("CPU requested");
    return await PoseLandmarker.createFromOptions(fileset, options("GPU"));
  } catch {
    return await PoseLandmarker.createFromOptions(fileset, options("CPU"));
  }
}

function draw(canvas: HTMLCanvasElement, frame: PoseFrame | null, measured: Side | null) {
  const ctx = canvas.getContext("2d")!;
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  if (!frame) return;
  const p = frame.landmarks;
  const thick = Math.max(6, h * 0.02);
  ctx.lineCap = "round";
  ctx.lineWidth = thick;
  ctx.strokeStyle = "rgba(185, 174, 243, 0.8)";
  for (const [a, b] of BONES) {
    if (!isVisible(p[a]) || !isVisible(p[b])) continue;
    ctx.beginPath();
    ctx.moveTo(p[a].x * w, p[a].y * h);
    ctx.lineTo(p[b].x * w, p[b].y * h);
    ctx.stroke();
  }
  const j = measured ? JOINTS[measured] : null;
  for (const [i, l] of p.entries()) {
    if (i < 11 || !isVisible(l)) continue;
    const on = j !== null && (i === j.hip || i === j.knee || i === j.ankle);
    ctx.fillStyle = on ? "#f6c945" : "#ffffff";
    ctx.beginPath();
    ctx.arc(l.x * w, l.y * h, thick * (on ? 0.8 : 0.45), 0, 2 * Math.PI);
    ctx.fill();
  }
}

export function PoseStage(props: {
  /** Called for every processed camera frame; `null` when no person is found. */
  onFrame: RefObject<(frame: PoseFrame | null) => void>;
  onStatus: (status: StageStatus) => void;
  /** Leg whose joints are highlighted. */
  measured: RefObject<Side | null>;
  children?: ReactNode;
}) {
  const { onFrame, onStatus, measured } = props;
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const video = videoRef.current!;
    const canvas = canvasRef.current!;
    let stopped = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    let landmarker: PoseLandmarker | null = null;
    let status: StageStatus = "starting";
    const setStatus = (s: StageStatus) => {
      if (s !== status && !stopped) onStatus((status = s));
    };

    let lastTime = -1;
    let lastSeen = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!landmarker || video.readyState < 2 || video.currentTime === lastTime) return;
      lastTime = video.currentTime;
      const now = performance.now();
      const result = landmarker.detectForVideo(video, now);
      const frame: PoseFrame | null = result.landmarks[0]
        ? { t_ms: Math.round(now), landmarks: result.landmarks[0], world: result.worldLandmarks[0] ?? [] }
        : null;
      if (frame) lastSeen = now;
      setStatus(now - lastSeen > LOST_AFTER_MS ? "lost" : "tracking");
      onFrame.current(frame);
      draw(canvas, frame, measured.current);
    };

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) return setStatus("unavailable");
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        video.srcObject = stream;
        await video.play();
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        // Size the box like object-fit: cover, so the drawing lines up with the image.
        const aspect = video.videoWidth / video.videoHeight;
        boxRef.current!.style.aspectRatio = String(aspect);
        boxRef.current!.style.width = `max(100vw, calc(100dvh * ${aspect}))`;
        landmarker = await createLandmarker();
        if (stopped) return landmarker.close();
        lastSeen = performance.now();
        raf = requestAnimationFrame(tick);
      } catch (e) {
        const name = (e as Error).name;
        setStatus(name === "NotAllowedError" ? "denied" : name === "NotFoundError" ? "unavailable" : "error");
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      landmarker?.close();
    };
  }, [onFrame, onStatus, measured]);

  return (
    <div className="fixed inset-0 overflow-hidden bg-(--p-ink) lg:right-[320px]">
      <div ref={boxRef} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -scale-x-100">
        <video ref={videoRef} playsInline muted className="absolute inset-0 h-full w-full" />
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      </div>
      {props.children}
    </div>
  );
}
