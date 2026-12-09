"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bug,
  Camera,
  ChevronDown,
  ChevronUp,
  Loader2,
  Maximize2,
  Minimize2,
  SwitchCamera,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { mountBuiltWatch } from "./ar/builtWatch";
import { HandTracker } from "./ar/HandTracker";
import { WatchRenderer } from "./ar/WatchRenderer";
import type { WatchParts } from "@/components/tryme/assembledWatch";

const MODEL_URL = "/models/apple_watch_ultra_2.glb";

/** Temporary live-tuning panel for AR placement: set false to hide. */
const AR_DEBUG_TUNING = true;

/** Fine lateral nudge as a fraction of wrist width; 0 = anatomic only. */
const DEFAULT_LATERAL = 0;
/** Auto-center off by default — edge math can shove the watch off-screen; opt-in via Tune. */
const DEFAULT_AUTO_EDGE = false;
/** Small slide toward elbow from LM0 (2D wrist→crease). Prefer crease over large elbow. */
const DEFAULT_ELBOW = 0.08;
const DEFAULT_SCALE = 1.0;

/**
 * Pose-specific refinements only (see WatchRenderer).
 * Keep nudges small — they are fractions of wrist WIDTH; large values previously
 * used with hand-length scaling shoved the watch to the forehead.
 */
const POSE_TUNING = {
  Left: { back: { nudge: -0.08, scale: 1.0 }, palm: { nudge: -0.12, scale: 0.95 } },
  Right: { back: { nudge: 0.0, scale: 0.98 }, palm: { nudge: -0.15, scale: 0.95 } },
} as const;

/** Nudge slider range (fraction of wrist width). */
const NUDGE_MIN = -0.5;
const NUDGE_MAX = 0.5;

type Phase = "idle" | "starting" | "running" | "error";

type FacingMode = "user" | "environment";

type DebugTelemetry = {
  track: string;
  landmarks: string;
  position: string;
  wristCenter: string;
  scale: string;
  handedness: string;
  backOfHand: string;
  lateralLen: string;
  autoNudge: string;
  wristWidth: string;
  viewport: string;
};

const EMPTY_DEBUG: DebugTelemetry = {
  track: "hidden",
  landmarks: "no",
  position: "-",
  wristCenter: "-",
  scale: "-",
  handedness: "-",
  backOfHand: "-",
  lateralLen: "-",
  autoNudge: "-",
  wristWidth: "-",
  viewport: "-",
};

function isMobileDevice() {
  return (
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
    window.innerWidth < 768
  );
}

function defaultFacingMode(): FacingMode {
  // Front/selfie camera is the default everywhere: especially on mobile wrist try-on.
  return "user";
}

function shouldMirrorPreview(facingMode: FacingMode): boolean {
  return facingMode === "user";
}

function syncPreviewMode(
  facingMode: FacingMode,
  tracker: HandTracker | null,
  renderer: WatchRenderer | null,
) {
  const mirror = shouldMirrorPreview(facingMode);
  tracker?.setMirrorPreview(mirror);
  renderer?.setMirrorX(mirror);
}

async function acquireCameraStream(facingMode: FacingMode): Promise<MediaStream> {
  const constraints: MediaStreamConstraints = {
    video: { width: 1280, height: 720, facingMode: { ideal: facingMode } },
    audio: false,
  };
  try {
    return await navigator.mediaDevices.getUserMedia(constraints);
  } catch (err) {
    if (
      err instanceof DOMException &&
      (err.name === "OverconstrainedError" || err.name === "ConstraintNotSatisfiedError")
    ) {
      return navigator.mediaDevices.getUserMedia({
        video: { width: 1280, height: 720, facingMode },
        audio: false,
      });
    }
    throw err;
  }
}

function getFullscreenElement(): Element | null {
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
  };
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function requestContainerFullscreen(el: HTMLElement): Promise<void> | undefined {
  const target = el as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  if (target.requestFullscreen) return target.requestFullscreen();
  if (target.webkitRequestFullscreen) return Promise.resolve(target.webkitRequestFullscreen());
  return undefined;
}

function exitContainerFullscreen(): Promise<void> | undefined {
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void> | void;
  };
  if (doc.fullscreenElement && doc.exitFullscreen) return doc.exitFullscreen();
  if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
    return Promise.resolve(doc.webkitExitFullscreen());
  }
  return undefined;
}

/** Icon control inside the unified AR toolbar. */
const TOOLBAR_BTN =
  "inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-full text-white/85 transition hover:bg-white/10 disabled:opacity-60 sm:min-h-9 sm:min-w-9";

/**
 * Live AR try-on: tracks the user's hand through the webcam (MediaPipe Hands)
 * and renders the watch GLB on the wrist (Three.js). Ported from the
 * standalone watch-tryon app and adapted to a self-contained React component.
 */
function hasUploadedWatch(parts: WatchParts | null | undefined) {
  return Boolean(parts && (parts.front || parts.back || parts.side || parts.strip));
}

export default function WatchTryOn({
  className,
  onClose,
  modeToggle,
  parts = null,
}: {
  className?: string;
  /** Leave live try-on (stop camera + return to 3D view). */
  onClose?: () => void;
  /** Mode toggle rendered inside the AR toolbar so it survives fullscreen. */
  modeToggle?: ReactNode;
  /** Photos already used to build the 3D watch. Live try-on wears that watch. */
  parts?: WatchParts | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const trackerRef = useRef<HandTracker | null>(null);
  const rendererRef = useRef<WatchRenderer | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const facingModeRef = useRef<FacingMode>(defaultFacingMode());
  const rafRef = useRef<number | null>(null);
  /** Last applied pose key (`Left:back` / `Right:palm`): reset Tune when it changes. */
  const lastPoseKeyRef = useRef<string | null>(null);

  const [phase, setPhase] = useState<Phase>("idle");
  const [status, setStatus] = useState(
    hasUploadedWatch(parts)
      ? "Turn on the camera to try your watch on your wrist"
      : "Turn on the camera to try the watch on your wrist",
  );
  const [showDebug, setShowDebug] = useState(false);
  const [debug, setDebug] = useState<DebugTelemetry>(EMPTY_DEBUG);
  const [elbowOffset, setElbowOffset] = useState(DEFAULT_ELBOW);
  const [lateralFactor, setLateralFactor] = useState(DEFAULT_LATERAL);
  const [scaleFactor, setScaleFactor] = useState(DEFAULT_SCALE);
  const [autoEdgeNudge, setAutoEdgeNudge] = useState(DEFAULT_AUTO_EDGE);
  const [tuneCollapsed, setTuneCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    if (isMobileDevice()) return true;
    return sessionStorage.getItem("ar-tune-collapsed") === "1";
  });
  const [switchingCamera, setSwitchingCamera] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const [facingMode, setFacingMode] = useState<FacingMode>(() => defaultFacingMode());

  const toggleTuneCollapsed = useCallback(() => {
    setTuneCollapsed((prev) => {
      const next = !prev;
      sessionStorage.setItem("ar-tune-collapsed", next ? "1" : "0");
      return next;
    });
  }, []);

  const stop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    trackerRef.current?.destroy();
    trackerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    rendererRef.current?.dispose();
    rendererRef.current = null;
    setPhase("idle");
    setStatus("Turn on the camera to try the watch on your wrist");
    setShowDebug(false);
    setDebug(EMPTY_DEBUG);
    lastPoseKeyRef.current = null;
    setElbowOffset(DEFAULT_ELBOW);
    setLateralFactor(DEFAULT_LATERAL);
    setScaleFactor(DEFAULT_SCALE);
    setAutoEdgeNudge(DEFAULT_AUTO_EDGE);
    setSwitchingCamera(false);
    if (pseudoFullscreen) {
      setPseudoFullscreen(false);
      document.body.style.overflow = "";
    }
    void exitContainerFullscreen()?.catch(() => {});
    setIsFullscreen(false);
    document.documentElement.classList.remove("ar-fullscreen-active");
  }, [pseudoFullscreen]);

  const closeTryOn = useCallback(() => {
    stop();
    onClose?.();
  }, [onClose, stop]);

  const switchCamera = useCallback(async () => {
    if (phase !== "running" || switchingCamera) return;
    const video = videoRef.current;
    const tracker = trackerRef.current;
    if (!video || !tracker) return;

    const previousFacing = facingModeRef.current;
    const nextFacing: FacingMode = previousFacing === "user" ? "environment" : "user";

    setSwitchingCamera(true);
    setStatus("Switching camera...");

    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      const stream = await acquireCameraStream(nextFacing);
      streamRef.current = stream;
      video.srcObject = stream;
      await video.play();
      tracker.setVideo(video);
      facingModeRef.current = nextFacing;
      setFacingMode(nextFacing);
      syncPreviewMode(nextFacing, tracker, rendererRef.current);
      setStatus("Show your wrist to the camera");
    } catch (err) {
      try {
        const stream = await acquireCameraStream(previousFacing);
        streamRef.current = stream;
        video.srcObject = stream;
        await video.play();
        tracker.setVideo(video);
        facingModeRef.current = previousFacing;
      } catch {
        stop();
        setPhase("error");
      }
      const denied =
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
      setStatus(
        denied
          ? "Camera access denied. Allow camera permissions and try again"
          : "Could not switch camera. Using previous camera",
      );
    } finally {
      setSwitchingCamera(false);
    }
  }, [phase, switchingCamera, stop]);

  const syncContainerSize = useCallback((container: HTMLElement) => {
    const rect = container.getBoundingClientRect();
    const w = Math.max(rect.width, 1);
    const h = Math.max(rect.height, 1);
    rendererRef.current?.resize(w, h);
    const video = videoRef.current;
    if (video && video.videoWidth > 0 && video.videoHeight > 0) {
      rendererRef.current?.setVideoMetrics(video.videoWidth, video.videoHeight);
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;

    const active = isFullscreen || pseudoFullscreen;
    if (active) {
      if (pseudoFullscreen) {
        setPseudoFullscreen(false);
        document.body.style.overflow = "";
        setIsFullscreen(false);
        document.documentElement.classList.remove("ar-fullscreen-active");
        requestAnimationFrame(() => syncContainerSize(container));
        return;
      }
      try {
        await exitContainerFullscreen();
      } catch {
        // Native exit can fail if the browser already left fullscreen.
      }
      return;
    }

    const nativeRequest = requestContainerFullscreen(container);
    if (nativeRequest) {
      try {
        await nativeRequest;
        document.documentElement.classList.add("ar-fullscreen-active");
        requestAnimationFrame(() => syncContainerSize(container));
        return;
      } catch {
        // Fall through to pseudo-fullscreen (common on iOS Safari).
      }
    }

    setPseudoFullscreen(true);
    document.body.style.overflow = "hidden";
    setIsFullscreen(true);
    document.documentElement.classList.add("ar-fullscreen-active");
    requestAnimationFrame(() => syncContainerSize(container));
  }, [isFullscreen, pseudoFullscreen, syncContainerSize]);

  const start = useCallback(async () => {
    const container = containerRef.current;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!container || !video || !canvas) return;

    setPhase("starting");
    setStatus("Starting camera...");

    try {
      facingModeRef.current = defaultFacingMode();
      setFacingMode(facingModeRef.current);
      const stream = await acquireCameraStream(facingModeRef.current);
      streamRef.current = stream;
      video.srcObject = stream;
      await video.play();

      setStatus("Loading hand-tracking model...");
      const mobile = isMobileDevice();
      const rect = container.getBoundingClientRect();
      const viewW = Math.max(rect.width, 1);
      const viewH = Math.max(rect.height, 1);

      const renderer = new WatchRenderer(canvas, viewW, viewH, mobile);
      rendererRef.current = renderer;
      if (hasUploadedWatch(parts)) {
        setStatus("Preparing your watch...");
        const built = await mountBuiltWatch(parts as WatchParts);
        renderer.placeBuiltWatch(built);
      } else {
        await renderer.loadModel(MODEL_URL);
      }

      const tracker = new HandTracker(mobile);
      trackerRef.current = tracker;
      // Force stable crease-first defaults each session (ignore leftover Tune / HMR state).
      lastPoseKeyRef.current = null;
      setElbowOffset(DEFAULT_ELBOW);
      setLateralFactor(DEFAULT_LATERAL);
      setScaleFactor(DEFAULT_SCALE);
      setAutoEdgeNudge(DEFAULT_AUTO_EDGE);
      renderer.setElbowOffset(DEFAULT_ELBOW);
      renderer.setLateralFactor(DEFAULT_LATERAL);
      renderer.setScaleFactor(DEFAULT_SCALE);
      renderer.setAutoEdgeNudge(DEFAULT_AUTO_EDGE);
      syncPreviewMode(facingModeRef.current, tracker, renderer);
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        renderer.setVideoMetrics(video.videoWidth, video.videoHeight);
      }
      video.addEventListener("loadedmetadata", () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          rendererRef.current?.setVideoMetrics(video.videoWidth, video.videoHeight);
        }
      });

      tracker.onFrame((frame) => {
        // Apply pose-specific calibrated nudge/scale when handedness or palm/back changes.
        // Tune panel then overrides live until the next pose switch.
        if (frame.detected && frame.handedness) {
          const face = frame.backOfHandFacing ? "back" : "palm";
          const poseKey = `${frame.handedness}:${face}`;
          if (poseKey !== lastPoseKeyRef.current) {
            lastPoseKeyRef.current = poseKey;
            const tuning = POSE_TUNING[frame.handedness][face];
            setLateralFactor(tuning.nudge);
            setScaleFactor(tuning.scale);
            renderer.setLateralFactor(tuning.nudge);
            renderer.setScaleFactor(tuning.scale);
          }
        }

        renderer.update(frame);
        const videoEl = videoRef.current;
        if (videoEl && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
          renderer.setVideoMetrics(videoEl.videoWidth, videoEl.videoHeight);
        }
        const pose = renderer.getDebugInfo();
        const rect = containerRef.current?.getBoundingClientRect();
        const hasLandmarks = Boolean(frame.detected && frame.wrist && frame.indexBase && frame.pinkyBase);
        setDebug({
          track: pose.trackState,
          landmarks: !frame.detected
            ? "missing"
            : frame.lowConfidence
              ? "low-conf"
              : hasLandmarks
                ? "ok"
                : "partial",
          position: pose.position
            ? `${pose.position.x.toFixed(0)}, ${pose.position.y.toFixed(0)}`
            : "-",
          wristCenter: pose.wristCenter
            ? `${pose.wristCenter.x.toFixed(0)}, ${pose.wristCenter.y.toFixed(0)}`
            : "-",
          scale: pose.visible ? pose.scale.toFixed(3) : "-",
          handedness: frame.handedness ?? "-",
          backOfHand: frame.detected ? (frame.backOfHandFacing ? "yes" : "no") : "-",
          lateralLen: pose.visible ? pose.lateralLen.toFixed(1) : "-",
          autoNudge: pose.visible ? pose.autoNudge.toFixed(1) : "-",
          wristWidth: pose.visible ? pose.wristWidth.toFixed(1) : "-",
          viewport: rect
            ? `${Math.round(rect.width)}×${Math.round(rect.height)}`
            : "-",
        });
        if (frame.detected) {
          const side = frame.backOfHandFacing ? "back of hand" : "palm";
          setStatus(frame.lowConfidence ? `Tracking ${side} (low confidence)` : `Tracking ${side}`);
        } else if (pose.trackState === "holding") {
          setStatus("Holding last pose…");
        } else {
          setStatus("Show your wrist to the camera");
        }
      });
      await tracker.start(video);

      const fpsInterval = mobile ? 1000 / 24 : 0;
      let last = 0;
      const animate = (t: number) => {
        if (!fpsInterval || t - last >= fpsInterval) {
          last = t;
          renderer.render();
        }
        rafRef.current = requestAnimationFrame(animate);
      };
      rafRef.current = requestAnimationFrame(animate);

      setPhase("running");
      setStatus("Show your wrist to the camera");
      requestAnimationFrame(() => {
        requestAnimationFrame(() => syncContainerSize(container));
      });
    } catch (err) {
      stop();
      setPhase("error");
      const denied =
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
      setStatus(
        denied
          ? "Camera access denied. Allow camera permissions and try again"
          : `Could not start the try-on: ${err instanceof Error ? err.message : "unknown error"}`,
      );
    }
  }, [parts, stop, syncContainerSize]);

  useEffect(() => stop, [stop]);

  // Re-sync renderer when layout settles (mobile orientation, URL bar, mode switch).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const sync = () => {
      requestAnimationFrame(() => syncContainerSize(container));
    };

    window.addEventListener("orientationchange", sync);
    window.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("orientationchange", sync);
      window.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("resize", sync);
    };
  }, [syncContainerSize]);

  useEffect(() => {
    if (phase !== "running") return;
    const container = containerRef.current;
    if (!container) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => syncContainerSize(container));
    });
  }, [phase, syncContainerSize]);

  useEffect(() => {
    const syncFullscreen = () => {
      const el = containerRef.current;
      const nativeActive = !!el && getFullscreenElement() === el;
      const active = nativeActive || pseudoFullscreen;
      setIsFullscreen(active);
      if (active) {
        document.documentElement.classList.add("ar-fullscreen-active");
        if (el) requestAnimationFrame(() => syncContainerSize(el));
      } else {
        document.documentElement.classList.remove("ar-fullscreen-active");
        document.body.style.overflow = "";
        if (el) requestAnimationFrame(() => syncContainerSize(el));
      }
    };

    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
      document.documentElement.classList.remove("ar-fullscreen-active");
    };
  }, [pseudoFullscreen, syncContainerSize]);

  // Keep the renderer sized to the container.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(rect.width, 1);
      const h = Math.max(rect.height, 1);
      rendererRef.current?.resize(w, h);
      const video = videoRef.current;
      if (video && video.videoWidth > 0 && video.videoHeight > 0) {
        rendererRef.current?.setVideoMetrics(video.videoWidth, video.videoHeight);
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Push live tuning values into the renderer whenever they change.
  useEffect(() => {
    const r = rendererRef.current;
    if (!r) return;
    r.setElbowOffset(elbowOffset);
    r.setLateralFactor(lateralFactor);
    r.setScaleFactor(scaleFactor);
    r.setAutoEdgeNudge(autoEdgeNudge);
  }, [elbowOffset, lateralFactor, scaleFactor, autoEdgeNudge]);

  useEffect(() => {
    rendererRef.current?.setDebugLandmarks(showDebug);
  }, [showDebug]);

  const running = phase === "running";
  const fullscreenActive = isFullscreen || pseudoFullscreen;
  const mirrorPreview = shouldMirrorPreview(facingMode);

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative h-full min-h-[min(55vh,480px)] w-full touch-none select-none overflow-hidden bg-black sm:min-h-0",
        // Stay under the site header (z-50 → boosted while AR fullscreen) so hamburger stays usable.
        pseudoFullscreen &&
          "fixed inset-x-0 bottom-0 z-[9999] h-auto min-h-0 top-[var(--ar-nav-clearance,4.75rem)]",
        className,
      )}
    >
      {/* Camera feed with the AR canvas on top: selfie preview is mirrored only. */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={cn(
          "absolute inset-0 h-full w-full object-cover",
          mirrorPreview && "-scale-x-100",
        )}
      />
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 z-[1] block h-full w-full"
      />

      {/* Idle / starting: mode toggle stays reachable above the CTA. */}
      {!running && modeToggle && (
        <div
          className={cn(
            "absolute left-1/2 z-30 -translate-x-1/2",
            "top-[max(0.75rem,env(safe-area-inset-top))]",
          )}
        >
          {modeToggle}
        </div>
      )}

      {!running && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/60 p-6 text-center">
          {phase === "starting" ? (
            <Loader2 size={28} className="animate-spin text-cyan" />
          ) : (
            <button
              type="button"
              onClick={start}
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-5 py-2.5 text-sm font-medium text-white backdrop-blur transition hover:bg-white/20"
            >
              <Camera size={16} className="text-cyan" />
              {phase === "error" ? "Try again" : "Start camera try-on"}
            </button>
          )}
          <p className="max-w-xs text-xs text-white/60">{status}</p>
        </div>
      )}

      {running && (
        <>
          {/*
            One coherent top toolbar (close · flip · mode · expand · debug@md+).
            Status sits under the bar — not over the face.
          */}
          <div
            className={cn(
              "absolute left-3 right-3 z-20 flex flex-col items-stretch gap-2",
              "top-[max(0.75rem,env(safe-area-inset-top))]",
            )}
          >
            <div className="flex items-center gap-1 rounded-full border border-white/12 bg-black/55 p-1 shadow-[0_8px_28px_rgba(0,0,0,0.35)] backdrop-blur-md">
              <button
                type="button"
                onClick={closeTryOn}
                title="Close try-on"
                aria-label="Close try-on"
                className={TOOLBAR_BTN}
              >
                <X size={18} className="text-white/90" />
              </button>
              <button
                type="button"
                onClick={() => void switchCamera()}
                disabled={switchingCamera}
                title="Flip camera"
                aria-label="Flip camera"
                className={TOOLBAR_BTN}
              >
                {switchingCamera ? (
                  <Loader2 size={16} className="animate-spin text-cyan" />
                ) : (
                  <SwitchCamera size={16} className="text-cyan" />
                )}
              </button>

              <div className="mx-auto flex min-w-0 justify-center px-0.5">{modeToggle}</div>

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                title={fullscreenActive ? "Exit full screen" : "Enter full screen"}
                aria-label={fullscreenActive ? "Exit full screen" : "Enter full screen"}
                className={TOOLBAR_BTN}
              >
                {fullscreenActive ? (
                  <Minimize2 size={16} className="text-white/90" />
                ) : (
                  <Maximize2 size={16} className="text-white/90" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowDebug((v) => !v)}
                title="Debug"
                aria-label="Toggle debug"
                aria-pressed={showDebug}
                className={cn(
                  TOOLBAR_BTN,
                  "hidden md:inline-flex",
                  showDebug && "bg-cyan/20 text-cyan",
                )}
              >
                <Bug size={16} aria-hidden />
              </button>
            </div>

            <div className="pointer-events-none mx-auto max-w-[min(92%,18rem)] truncate rounded-full border border-white/10 bg-black/45 px-3 py-1 text-center text-[11px] text-white/75 backdrop-blur">
              {status}
            </div>
          </div>

          {showDebug && (
            <div className="absolute right-3 bottom-3 z-20 max-w-[220px] rounded-lg border border-white/10 bg-black/70 p-2 font-mono text-[10px] leading-relaxed text-white/80 backdrop-blur">
              <div>
                <span className="text-cyan">track</span> {debug.track}
              </div>
              <div>
                <span className="text-cyan">lm</span> {debug.landmarks}
              </div>
              <div>
                <span className="text-cyan">pos</span> {debug.position}
              </div>
              <div>
                <span className="text-magenta">center</span> {debug.wristCenter}
              </div>
              <div>
                <span className="text-white/50">scale</span> {debug.scale}
              </div>
              <div>
                <span className="text-white/50">autoN</span> {debug.autoNudge}
              </div>
              <div>
                <span className="text-white/50">width</span> {debug.wristWidth}
              </div>
              <div>
                <span className="text-white/50">hand</span> {debug.handedness}
              </div>
              <div>
                <span className="text-white/50">back</span> {debug.backOfHand}
              </div>
              <div>
                <span className="text-white/50">latLen</span> {debug.lateralLen}
              </div>
              <div>
                <span className="text-white/50">view</span> {debug.viewport}
              </div>
            </div>
          )}

          {AR_DEBUG_TUNING && (
            <div
              className={cn(
                "absolute z-20 max-w-[calc(100%-1.5rem)] font-mono text-[10px] text-white/80 backdrop-blur",
                tuneCollapsed
                  ? "bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 rounded-md border border-cyan/30 bg-black/70 px-2.5 py-1.5"
                  : "bottom-14 left-3 w-[min(220px,calc(100%-1.5rem))] rounded-lg border border-white/10 bg-black/70 p-2.5 sm:bottom-[max(0.75rem,env(safe-area-inset-bottom))]",
              )}
            >
              <button
                type="button"
                onClick={toggleTuneCollapsed}
                className={cn(
                  "flex w-full items-center justify-between gap-2 tracking-wide text-cyan/80 uppercase",
                  !tuneCollapsed && "mb-2",
                )}
                aria-expanded={!tuneCollapsed}
                aria-label={tuneCollapsed ? "Expand tune panel" : "Collapse tune panel"}
              >
                <span>Tune</span>
                {tuneCollapsed ? (
                  <ChevronUp className="size-3 text-cyan/60" aria-hidden />
                ) : (
                  <ChevronDown className="size-3 text-cyan/60" aria-hidden />
                )}
              </button>
              {!tuneCollapsed && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowDebug((v) => !v)}
                    aria-pressed={showDebug}
                    className={cn(
                      "mb-2 flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left transition md:hidden",
                      showDebug
                        ? "border-cyan/40 bg-cyan/15 text-cyan"
                        : "border-white/10 bg-white/5 text-white/70",
                    )}
                  >
                    <Bug size={12} aria-hidden />
                    <span>{showDebug ? "Debug on" : "Debug off"}</span>
                  </button>
                  <label className="mb-2 flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={autoEdgeNudge}
                      onChange={(e) => setAutoEdgeNudge(e.target.checked)}
                      className="accent-cyan"
                    />
                    <span className="text-white/70">wrist-edge auto-center</span>
                  </label>
                  <label className="mb-2 block">
                    <div className="mb-0.5 flex justify-between gap-2">
                      <span className="text-white/50">elbow</span>
                      <span className="text-cyan">{elbowOffset.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.6}
                      step={0.01}
                      value={elbowOffset}
                      onChange={(e) => setElbowOffset(Number(e.target.value))}
                      className="w-full accent-cyan"
                    />
                  </label>
                  <label className="mb-2 block">
                    <div className="mb-0.5 flex justify-between gap-2">
                      <span className="text-white/50">nudge</span>
                      <span className="text-magenta">{lateralFactor.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={NUDGE_MIN}
                      max={NUDGE_MAX}
                      step={0.01}
                      value={lateralFactor}
                      onChange={(e) => setLateralFactor(Number(e.target.value))}
                      className="w-full accent-magenta"
                    />
                    <div className="mt-0.5 text-[9px] text-white/35">
                      fine override × wrist width ({NUDGE_MIN}…{NUDGE_MAX})
                    </div>
                  </label>
                  <label className="block">
                    <div className="mb-0.5 flex justify-between gap-2">
                      <span className="text-white/50">scale</span>
                      <span className="text-white">{scaleFactor.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.5}
                      step={0.01}
                      value={scaleFactor}
                      onChange={(e) => setScaleFactor(Number(e.target.value))}
                      className="w-full accent-white"
                    />
                  </label>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
