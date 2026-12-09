import { loadHands, handsAssetUrl, type MpHands, type MpResults } from "./mediapipe";
import type { HandFrame, Landmark } from "./types";

interface HoltState {
  level: Landmark;
  trend: Landmark;
}

/**
 * MediaPipe Hands wrapper ported from the watch-tryon repo.
 * Tracks one hand, smooths the wrist/index/pinky landmarks with Holt
 * double-exponential smoothing, and reports palm vs back-of-hand
 * orientation with hysteresis so the watch doesn't flicker.
 */
export class HandTracker {
  private hands: MpHands | null = null;
  private video: HTMLVideoElement | null = null;
  private rafId: number | null = null;
  private running = false;
  private sendingHands = false;

  private onFrameCallback: ((frame: HandFrame) => void) | null = null;
  private lostTimer: ReturnType<typeof setTimeout> | null = null;
  /** Base wait with no landmarks before declaring hand lost. */
  private readonly lostDelayBase = 500;
  /** Extra grace after a stable track (face occlusion / brief foreshortening). */
  private readonly lostDelayStableExtra = 900;
  /** Last good frame held through brief MediaPipe dropouts. */
  private lastGoodFrame: HandFrame | null = null;
  /** Consecutive confident detections — drives adaptive lost-hold. */
  private stableFrames = 0;

  private readonly alpha = 0.6;
  private readonly beta = 0.3;
  private holt: Record<"wrist" | "indexBase" | "pinkyBase" | "middleBase", HoltState | null> = {
    wrist: null,
    indexBase: null,
    pinkyBase: null,
    middleBase: null,
  };

  private backOfHandFacing = true;
  private smoothedNormalZ = 0;
  private readonly flipThreshold = 0.12;
  /** Last confident palm/back facing — reused when landmarks are noisy (fist / face). */
  private lastStableBackOfHandFacing = true;

  /** When true, preview is CSS-mirrored and exported handedness is swapped. */
  private mirrorPreview = true;

  constructor(private readonly isMobile: boolean) {}

  onFrame(callback: (frame: HandFrame) => void) {
    this.onFrameCallback = callback;
  }

  /** Swap the video source without tearing down MediaPipe or the frame loop. */
  setVideo(video: HTMLVideoElement) {
    this.video = video;
  }

  /** Front/selfie cameras mirror the preview; back/environment cameras do not. */
  setMirrorPreview(mirror: boolean) {
    this.mirrorPreview = mirror;
  }

  async start(video: HTMLVideoElement) {
    this.video = video;

    if (!this.hands) {
      const Hands = await loadHands();
      this.hands = new Hands({ locateFile: handsAssetUrl });
      this.hands.setOptions({
        maxNumHands: 1,
        modelComplexity: this.isMobile ? 0 : 1,
        // Slightly lower than stock so wrist+MCP still lock when fingers are
        // curled / partially occluded — still fails on cheek-rest fists.
        minDetectionConfidence: this.isMobile ? 0.5 : 0.55,
        minTrackingConfidence: this.isMobile ? 0.5 : 0.55,
      });
      this.hands.onResults((results) => this.processResults(results));
    }

    this.running = true;
    const pump = async () => {
      if (!this.running || !this.video) return;
      if (this.video.readyState >= 2 && !this.sendingHands) {
        this.sendingHands = true;
        try {
          await this.hands!.send({ image: this.video });
        } finally {
          this.sendingHands = false;
        }
      }
      this.rafId = requestAnimationFrame(pump);
    };
    this.rafId = requestAnimationFrame(pump);
  }

  stop() {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.lostTimer) {
      clearTimeout(this.lostTimer);
      this.lostTimer = null;
    }
    this.lastGoodFrame = null;
    this.stableFrames = 0;
  }

  private resetHolt() {
    this.holt.wrist = null;
    this.holt.indexBase = null;
    this.holt.pinkyBase = null;
    this.holt.middleBase = null;
  }

  /** Longer hold after a stable track so brief face-rest / foreshortening dropouts don't blink the watch off. */
  private currentLostDelay(): number {
    const t = Math.min(1, this.stableFrames / 45);
    return Math.round(this.lostDelayBase + this.lostDelayStableExtra * t);
  }

  async destroy() {
    this.stop();
    if (this.hands) {
      try {
        await this.hands.close();
      } catch {
        // MediaPipe close can throw if the WASM module was never fully loaded.
      }
      this.hands = null;
    }
  }

  private processResults(results: MpResults) {
    if (!this.onFrameCallback) return;

    const landmarks = results.multiHandLandmarks?.[0];
    // Need wrist (0) + at least index/pinky MCP (5/17) for crease anchoring.
    // MediaPipe Hands returns 21 or nothing; length check keeps partial arrays usable.
    if (landmarks && landmarks.length >= 18 && landmarks[0] && landmarks[5] && landmarks[17]) {
      // Landmarks 0 (wrist), 5/9/17 (index/middle/pinky MCP) for crease anchoring.
      if (this.lostTimer) {
        clearTimeout(this.lostTimer);
        this.lostTimer = null;
      }

      const wrist = landmarks[0];
      const indexBase = landmarks[5];
      const middleBase = landmarks[9] ?? {
        x: (landmarks[5].x + landmarks[17].x) * 0.5,
        y: (landmarks[5].y + landmarks[17].y) * 0.5,
        z: (landmarks[5].z + landmarks[17].z) * 0.5,
      };
      const pinkyBase = landmarks[17];

      const confidence = this.computeConfidence(wrist, indexBase, middleBase, pinkyBase);
      const lowConfidence = confidence < 0.4;
      // Extremely foreshortened / collapsed MCP triangle → treat as low confidence.
      const knuckleSpan = Math.hypot(indexBase.x - pinkyBase.x, indexBase.y - pinkyBase.y);
      const handLen = Math.hypot(
        (indexBase.x + pinkyBase.x) * 0.5 - wrist.x,
        (indexBase.y + pinkyBase.y) * 0.5 - wrist.y,
      );
      const collapsed = handLen < 1e-4 || knuckleSpan / handLen < 0.15;
      const unreliable = lowConfidence || collapsed;

      const smoothedWrist = this.smoothHolt("wrist", wrist);
      const smoothedIndex = this.smoothHolt("indexBase", indexBase);
      const smoothedMiddle = this.smoothHolt("middleBase", middleBase);
      const smoothedPinky = this.smoothHolt("pinkyBase", pinkyBase);

      const fingerSpread = this.detectFingerSpread(wrist, indexBase, pinkyBase);
      const rawHandedness = (results.multiHandedness?.[0]?.label as "Left" | "Right") || "Right";
      // Orientation uses raw landmarks + raw MediaPipe label (camera-native chirality).
      // Preview is CSS-mirrored (-scale-x-100); swap only the exported label so the
      // renderer matches the hand the user sees on screen.
      // Unreliable poses (fist on face, extreme foreshortening): keep last stable facing.
      const backOfHandFacing = unreliable
        ? this.lastStableBackOfHandFacing
        : this.computeOrientation(wrist, indexBase, pinkyBase, rawHandedness);
      if (!unreliable) {
        this.lastStableBackOfHandFacing = backOfHandFacing;
        this.stableFrames = Math.min(120, this.stableFrames + 1);
      } else {
        this.stableFrames = Math.max(0, this.stableFrames - 2);
      }
      const handedness = this.mirrorPreview
        ? rawHandedness === "Left"
          ? "Right"
          : "Left"
        : rawHandedness;

      const frame: HandFrame = {
        detected: true,
        wrist: smoothedWrist,
        indexBase: smoothedIndex,
        middleBase: smoothedMiddle,
        pinkyBase: smoothedPinky,
        anchorMode: "hands",
        lowConfidence: unreliable,
        handedness,
        backOfHandFacing,
        fingerSpread,
      };
      this.lastGoodFrame = frame;
      this.onFrameCallback(frame);
    } else {
      this.stableFrames = Math.max(0, this.stableFrames - 3);
      // Brief dropout: keep emitting last pose so the watch does not blink off.
      if (this.lastGoodFrame) {
        this.onFrameCallback({
          ...this.lastGoodFrame,
          lowConfidence: true,
        });
      }
      if (!this.lostTimer) {
        const delay = this.currentLostDelay();
        this.lostTimer = setTimeout(() => {
          this.lostTimer = null;
          this.lastGoodFrame = null;
          this.stableFrames = 0;
          this.resetHolt();
          this.onFrameCallback?.({ detected: false });
        }, delay);
      }
    }
  }

  private smoothHolt(key: "wrist" | "indexBase" | "pinkyBase" | "middleBase", next: Landmark): Landmark {
    const state = this.holt[key];
    if (!state) {
      this.holt[key] = {
        level: { x: next.x, y: next.y, z: next.z },
        trend: { x: 0, y: 0, z: 0 },
      };
      return { x: next.x, y: next.y, z: next.z };
    }

    const level = {
      x: this.alpha * next.x + (1 - this.alpha) * (state.level.x + state.trend.x),
      y: this.alpha * next.y + (1 - this.alpha) * (state.level.y + state.trend.y),
      z: this.alpha * next.z + (1 - this.alpha) * (state.level.z + state.trend.z),
    };
    const trend = {
      x: this.beta * (level.x - state.level.x) + (1 - this.beta) * state.trend.x,
      y: this.beta * (level.y - state.level.y) + (1 - this.beta) * state.trend.y,
      z: this.beta * (level.z - state.level.z) + (1 - this.beta) * state.trend.z,
    };
    this.holt[key] = { level, trend };
    return { x: level.x, y: level.y, z: level.z };
  }

  private computeOrientation(
    wrist: Landmark,
    indexBase: Landmark,
    pinkyBase: Landmark,
    handedness: "Left" | "Right",
  ): boolean {
    // Two vectors in the plane of the palm; their cross product is the palm
    // normal. Winding depends on which hand it is, so flip for a left hand.
    const v1 = { x: indexBase.x - wrist.x, y: indexBase.y - wrist.y, z: indexBase.z - wrist.z };
    const v2 = { x: pinkyBase.x - wrist.x, y: pinkyBase.y - wrist.y, z: pinkyBase.z - wrist.z };

    let nz = v1.x * v2.y - v1.y * v2.x;
    const nx = v1.y * v2.z - v1.z * v2.y;
    const ny = v1.z * v2.x - v1.x * v2.z;
    const length = Math.hypot(nx, ny, nz) || 1;
    nz = (nz / length) * (handedness === "Left" ? -1 : 1);

    // MediaPipe depth: more negative z is closer to the camera.
    this.smoothedNormalZ = this.smoothedNormalZ * 0.7 + nz * 0.3;

    // Hysteresis so the watch doesn't flicker when the wrist is edge-on.
    if (this.smoothedNormalZ < -this.flipThreshold) {
      this.backOfHandFacing = true;
    } else if (this.smoothedNormalZ > this.flipThreshold) {
      this.backOfHandFacing = false;
    }
    return this.backOfHandFacing;
  }

  /** Open palm inflates index–pinky span relative to wrist–knuckle length. */
  private detectFingerSpread(wrist: Landmark, indexBase: Landmark, pinkyBase: Landmark): boolean {
    const knuckleSpan = Math.hypot(indexBase.x - pinkyBase.x, indexBase.y - pinkyBase.y);
    const knuckleMidX = (indexBase.x + pinkyBase.x) * 0.5;
    const knuckleMidY = (indexBase.y + pinkyBase.y) * 0.5;
    const handLen = Math.hypot(knuckleMidX - wrist.x, knuckleMidY - wrist.y);
    if (handLen < 1e-4) return false;
    return knuckleSpan / handLen > 1.35;
  }

  private computeConfidence(
    wrist: Landmark,
    indexBase: Landmark,
    middleBase: Landmark,
    pinkyBase: Landmark,
  ): number {
    const zs = [wrist.z, indexBase.z, middleBase.z, pinkyBase.z];
    const mean = zs.reduce((sum, z) => sum + z, 0) / zs.length;
    const variance = zs.reduce((sum, z) => sum + (z - mean) ** 2, 0) / zs.length;
    return Math.max(0, Math.min(1, 1 - variance * 20));
  }
}
