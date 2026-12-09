// MediaPipe Hands is shipped as a UMD script that registers `window.Hands`.
// Loading it from the CDN at runtime avoids bundler issues (the npm package
// does not play well with strict ESM bundling) and matches where the WASM /
// model assets are fetched from anyway.
const HANDS_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240";

export interface MpLandmark {
  x: number;
  y: number;
  z: number;
}

export interface MpResults {
  multiHandLandmarks?: MpLandmark[][];
  multiHandedness?: { label: string; score: number }[];
}

export interface MpHands {
  setOptions(options: {
    maxNumHands?: number;
    modelComplexity?: 0 | 1;
    minDetectionConfidence?: number;
    minTrackingConfidence?: number;
  }): void;
  onResults(callback: (results: MpResults) => void): void;
  send(input: { image: HTMLVideoElement }): Promise<void>;
  close(): Promise<void>;
}

type HandsConstructor = new (config: {
  locateFile: (file: string) => string;
}) => MpHands;

declare global {
  interface Window {
    Hands?: HandsConstructor;
  }
}

let scriptPromise: Promise<HandsConstructor> | null = null;

export function loadHands(): Promise<HandsConstructor> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("MediaPipe can only load in the browser"));
  }
  if (window.Hands) return Promise.resolve(window.Hands);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<HandsConstructor>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `${HANDS_CDN}/hands.js`;
    script.crossOrigin = "anonymous";
    script.onload = () => {
      if (window.Hands) {
        resolve(window.Hands);
      } else {
        reject(new Error("MediaPipe Hands failed to initialise"));
      }
    };
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("Could not load the hand-tracking library"));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export function handsAssetUrl(file: string): string {
  return `${HANDS_CDN}/${file}`;
}
