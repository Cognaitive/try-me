export interface Landmark {
  x: number;
  y: number;
  z: number;
}

export type AnchorMode = "pose" | "hands";

export interface HandFrame {
  detected: boolean;
  wrist?: Landmark;
  indexBase?: Landmark;
  pinkyBase?: Landmark;
  /** Middle finger MCP (landmark 9): wrist-crease anchor. */
  middleBase?: Landmark;
  /** Pose elbow on the tracked arm side (camera frame, not mirror-swapped). */
  poseElbow?: Landmark;
  /** Pose wrist on the tracked arm side: paired with poseElbow for forearm axis. */
  poseWrist?: Landmark;
  /** Whether forearm axis comes from Pose elbow–wrist or hands wrist–knuckleMid. */
  anchorMode?: AnchorMode;
  lowConfidence?: boolean;
  handedness?: "Left" | "Right";
  backOfHandFacing?: boolean;
  /** True when index–pinky span is inflated (open palm / spread fingers). */
  fingerSpread?: boolean;
}
