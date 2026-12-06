// The two avatar libraries ship no types; only what the app uses is declared.
declare module "@met4citizen/talkinghead" {
  import type { Object3D, PerspectiveCamera, Scene } from "three";
  export class TalkingHead {
    constructor(node: HTMLElement, opt?: Record<string, unknown>);
    opt: Record<string, unknown> & { update: ((dtMs: number) => void) | null };
    audioCtx: AudioContext;
    armature: Object3D;
    scene: Scene;
    camera: PerspectiveCamera;
    mtAvatar: Record<string, { newvalue: number; needsUpdate: boolean }>;
    showAvatar(avatar: Record<string, unknown>, onprogress?: (e: ProgressEvent) => void): Promise<void>;
    setView(view: "full" | "mid" | "upper" | "head", opt?: Record<string, unknown>): void;
    playPose(name: string, onprogress?: null, dur?: number): Promise<void>;
    stopPose(): void;
    lookAtCamera(ms: number): void;
    speakWithHands(): void;
    start(): void;
    stop(): void;
    dispose(): void;
  }
}
declare module "@met4citizen/headaudio/modules/headaudio.mjs" {
  export class HeadAudio extends AudioWorkletNode {
    constructor(ctx: AudioContext, opt?: Record<string, unknown>);
    loadModel(url: string): Promise<void>;
    update(dtMs: number): void;
    stop(): void;
    onvalue: ((key: string, value: number) => void) | null;
    onstarted: (() => void) | null;
    onended: (() => void) | null;
  }
}
