import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { HandFrame, Landmark } from "./types";
import { landmarkToScene } from "./videoMapping";

// The apple_watch_ultra_2.glb band is a closed loop whose axis runs along
// model +X, with the dial facing outward ~0.57 rad off +Z in the YZ plane
// (measured from the mesh bounding boxes). MODEL_LOOP_AXIS / MODEL_DIAL_DIR
// describe that native orientation so we can re-base the model to a canonical
// frame: band axis = +Y, dial = +Z.
// The photo-built watch draws that same loop in the YZ plane: the wrist passes
// through along +X and the dial already faces +Z, so it gets the same rebase.
const MODEL_LOOP_AXIS = new THREE.Vector3(1, 0, 0);
const MODEL_DIAL_DIR = new THREE.Vector3(0, Math.sin(0.57), Math.cos(0.57));
const BUILT_LOOP_AXIS = new THREE.Vector3(1, 0, 0);
const BUILT_DIAL_DIR = new THREE.Vector3(0, 0, 1);

// Band inner diameter in normalized model units (largest dimension = 1).
const BAND_INNER_DIAMETER = 0.93;

// Defaults: overridable at runtime via setScaleFactor / setLateralFactor / setElbowOffset.
// lateralFactor is a fine-tune nudge as a fraction of wrist width (-0.8…+0.5).
const DEFAULT_SCALE_FACTOR = 1.0;
const DEFAULT_LATERAL_FACTOR = 0;
/** Small slide toward elbow from LM0 (fraction of 2D wrist→crease length). */
const DEFAULT_ELBOW_OFFSET_RATIO = 0.08;
/** Max auto-nudge magnitude as a fraction of measured wrist width. */
const AUTO_NUDGE_MAX_FRAC = 0.35;
/** Fallback ulnar bias when auto-center is off (fraction of wrist width). */
const AUTO_LATERAL_ULNAR_FRAC = 0.22;
/** Wrist width ≈ this fraction of wrist-to-crease length when knuckle span is unreliable. */
const WRIST_WIDTH_FROM_HAND_LEN = 0.72;
/** Knuckle span / hand-length above this → open palm (cap scale inflation). */
const FINGER_SPREAD_RATIO_MAX = 1.35;
/** EMA blend for stable wrist width when palm is open / spread. */
const STABLE_WIDTH_LERP = 0.1;
/** Temporary: pin watch to screen center to verify GLB renders (set true to debug). */
const AR_DEBUG_FIXED_WATCH = false;
/** Temporary: log when orientation fallbacks activate (set true to debug). */
const AR_DEBUG_EARLY_RETURN = false;
/** Minimum renderer dimension so landmark → world mapping never collapses. */
const MIN_RENDER_DIM = 1;
/** Absolute floor scale in scene pixels (degenerate width fallback). */
const MIN_WATCH_SCALE = 40;
/** Relative floor: watch at least this fraction of the shorter viewport side. */
const MIN_WATCH_SCALE_VIEW_FRAC = 0.06;
/** Drop auto-center if the nudge would travel farther than this × wrist width from LM0. */
const AUTO_NUDGE_FAIL_SOFT_FRAC = 0.45;
/**
 * Hard cap on final placement distance from LM0 (screen plane).
 * Keeps the watch near the crease even if tune sliders / auto-center mis-fire.
 */
const MAX_PLACE_FROM_WRIST_WIDTH_FRAC = 0.85;
const MAX_PLACE_FROM_HAND_LEN_FRAC = 0.35;
/** Enter foreshortening rebase when screen-plane band length falls below this. */
const FORESHORTEN_ENTER = 0.28;
/** Exit foreshortening rebase when screen-plane band length rises above this. */
const FORESHORTEN_EXIT = 0.45;
/** Hold last good transform this long after tracking drops before hiding (base). */
const LOST_HOLD_MS = 400;
/** Extra hold after a stable track (face occlusion / brief dropout). */
const LOST_HOLD_STABLE_EXTRA_MS = 800;
/** Frames of confident placement before treating track as stable. */
const STABLE_TRACK_FRAMES = 30;

/**
 * Three.js watch-on-wrist renderer: full 3D quaternion wrap.
 *
 * Pose is automatic: a 3D orientation basis is built each frame from
 * wrist / index-MCP / pinky-MCP landmarks so the band wraps the wrist and
 * rolls continuously with the arm through 360°.
 *
 * Wrist placement uses optional edge-balanced centering (off by default): index/pinky
 * MCP projections onto the lateral axis define wrist width and an auto-nudge from LM0.
 * Auto-center fails soft (clamped / dropped) so a bad edge estimate cannot hide the watch.
 *
 * Node hierarchy:
 *   watchAnchor -> wrist position, full 3D orientation, scale
 *     watchModel -> centered + normalized GLB (band-axis Y / dial Z)
 *     occluder   -> depth-only wrist cylinder along the band axis
 */
export class WatchRenderer {
  private scene = new THREE.Scene();
  private camera: THREE.OrthographicCamera;
  private renderer: THREE.WebGLRenderer;

  private watchAnchor = new THREE.Group();
  private watchModel: THREE.Object3D | null = null;
  private occluder: THREE.Mesh;

  private width: number;
  private height: number;
  private readonly renderScale: number;

  private readonly lerpFactor = 0.35;
  private currentPosition = new THREE.Vector3();
  private currentQuaternion = new THREE.Quaternion();
  private targetQuaternion = new THREE.Quaternion();
  private currentScale = 0;
  private initialized = false;
  /** performance.now() of last valid placement; used for lost-hold grace. */
  private lastGoodAt = 0;
  /** Consecutive confident placements — lengthens lost-hold grace. */
  private stableTrackFrames = 0;
  /** live | holding | hidden — for Debug panel. */
  private trackState: "live" | "holding" | "hidden" = "hidden";
  /** Hysteresis: true while forearm is treated as foreshortened (camera-facing). */
  private foreshortened = false;
  private scaleFactor = DEFAULT_SCALE_FACTOR;
  private lateralFactor = DEFAULT_LATERAL_FACTOR;
  private elbowOffsetRatio = DEFAULT_ELBOW_OFFSET_RATIO;
  private autoEdgeNudgeEnabled = false;
  private stableWristWidth = 0;
  private videoWidth = 0;
  private videoHeight = 0;
  private mirrorX = true;
  private showDebugLandmarks = false;
  private debugLandmarks: THREE.Group;

  private debugBandAxis = new THREE.Vector3();
  private debugDial = new THREE.Vector3();
  private debugWristCenter = new THREE.Vector3();
  private debugPosition = { x: 0, y: 0 };
  private debugVisible = false;
  private debugBackOfHand = true;
  private debugHandedness: string | null = null;
  private debugLateralLen = 0;
  private debugAutoNudge = 0;
  private debugWristWidth = 0;
  private arEnvMap: THREE.Texture | null = null;

  constructor(canvas: HTMLCanvasElement, width: number, height: number, isMobile: boolean) {
    this.width = width;
    this.height = height;
    this.renderScale = isMobile ? 0.75 : 1;

    this.camera = new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, -2000, 2000);
    this.camera.position.z = 100;

    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.applyRendererSize();

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(1, 2, 5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xffffff, 0.5);
    rim.position.set(-3, -1, -2);
    this.scene.add(rim);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 0.6));

    this.watchAnchor.visible = false;
    this.scene.add(this.watchAnchor);

    // Depth-only wrist occluder along local Y (band/forearm axis).
    this.occluder = new THREE.Mesh(
      new THREE.CylinderGeometry(BAND_INNER_DIAMETER / 2 - 0.03, BAND_INNER_DIAMETER / 2 - 0.03, 5, 32),
      new THREE.MeshBasicMaterial({ colorWrite: false }),
    );
    this.occluder.scale.z = 0.85;
    this.occluder.renderOrder = -1;
    this.watchAnchor.add(this.occluder);

    this.debugLandmarks = new THREE.Group();
    this.debugLandmarks.visible = false;
    this.scene.add(this.debugLandmarks);
  }

  /** Built watches are cloned out of another WebGL context; give them a fresh env map here. */
  private refreshBuiltMaterials(model: THREE.Object3D) {
    if (!this.arEnvMap) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.arEnvMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }
    model.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (!m || !("isMeshStandardMaterial" in m) || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
        const std = m as THREE.MeshStandardMaterial;
        std.envMap = this.arEnvMap;
        if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
        std.needsUpdate = true;
      });
    });
  }

  async loadModel(url: string): Promise<void> {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    const model = gltf.scene;

    model.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (!m) return;
        m.side = THREE.DoubleSide;
        if ("map" in m && m.map) (m.map as THREE.Texture).colorSpace = THREE.SRGBColorSpace;
        m.needsUpdate = true;
      });
    });

    this.placeModel(model, "sample");
  }

  /** The watch built from the uploaded photos, fitted so the strap wraps the wrist. */
  placeBuiltWatch(model: THREE.Object3D): void {
    this.refreshBuiltMaterials(model);
    this.placeModel(model, "built");
  }

  private placeModel(model: THREE.Object3D, kind: "sample" | "built"): void {
    const sample = kind === "sample";
    model.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (!m) return;
        // The sample mesh needs both sides. The built watch keeps its own sides
        // so the caseback does not show through the dial.
        if (sample) m.side = THREE.DoubleSide;
        if ("map" in m && m.map) (m.map as THREE.Texture).colorSpace = THREE.SRGBColorSpace;
        m.needsUpdate = true;
      });
    });

    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    if (sample) {
      model.position.sub(center);
      model.scale.setScalar(1 / maxDim);
    } else {
      // The bracelet loop is smaller than the sample's. Fit its open center to
      // the same wrist hole, with the dial in front and the strap behind.
      const innerHole = Math.max(size.z, size.y * 0.5) * 0.72 || 1;
      const fit = BAND_INNER_DIAMETER / innerHole;
      model.scale.setScalar(fit);
      model.position.copy(center).multiplyScalar(-fit);
    }

    const loopAxis = sample ? MODEL_LOOP_AXIS : BUILT_LOOP_AXIS;
    const dialDir = sample ? MODEL_DIAL_DIR : BUILT_DIAL_DIR;
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3().crossVectors(loopAxis, dialDir),
      loopAxis,
      dialDir,
    );
    const holder = new THREE.Group();
    holder.quaternion.setFromRotationMatrix(basis.transpose());
    holder.add(model);

    if (this.watchModel) {
      this.watchAnchor.remove(this.watchModel);
    }
    this.watchModel = holder;
    this.watchAnchor.add(holder);
    this.initialized = false;
    this.stableWristWidth = 0;
    this.lastGoodAt = 0;
    this.stableTrackFrames = 0;
    this.trackState = "hidden";
    this.foreshortened = false;
  }

  /**
   * Keep last good pose during brief tracking gaps; only hide after adaptive hold.
   * Never blink off on a single bad frame. Debug landmarks stay visible while holding.
   */
  private holdOrHide(): void {
    const holdMs =
      LOST_HOLD_MS +
      LOST_HOLD_STABLE_EXTRA_MS * Math.min(1, this.stableTrackFrames / STABLE_TRACK_FRAMES);
    if (this.initialized && performance.now() - this.lastGoodAt < holdMs) {
      this.watchAnchor.visible = true;
      this.watchAnchor.position.copy(this.currentPosition);
      this.watchAnchor.quaternion.copy(this.currentQuaternion);
      this.watchAnchor.scale.setScalar(this.currentScale);
      this.debugVisible = true;
      this.trackState = "holding";
      // Keep last landmark dots so Debug can distinguish "holding" vs "no landmarks".
      if (this.showDebugLandmarks && this.debugLandmarks.children.length > 0) {
        this.debugLandmarks.visible = true;
      }
      return;
    }
    this.watchAnchor.visible = false;
    this.debugVisible = false;
    this.debugLandmarks.visible = false;
    this.stableWristWidth = 0;
    this.stableTrackFrames = 0;
    this.trackState = "hidden";
  }

  update(frame: HandFrame) {
    if (AR_DEBUG_FIXED_WATCH && this.watchModel) {
      this.watchAnchor.visible = true;
      this.watchAnchor.position.set(0, 0, 0);
      this.watchAnchor.quaternion.identity();
      this.watchAnchor.scale.setScalar(0.35);
      this.debugVisible = true;
      this.trackState = "live";
      this.debugPosition = { x: 0, y: 0 };
      if (this.showDebugLandmarks && frame.detected && frame.wrist) {
        this.updateDebugLandmarks(frame, new THREE.Vector3(0, 0, 0));
      } else {
        this.debugLandmarks.visible = false;
      }
      return;
    }

    if (!frame.detected || !frame.wrist || !frame.indexBase || !frame.pinkyBase) {
      this.holdOrHide();
      return;
    }
    if (!this.watchModel) {
      if (AR_DEBUG_EARLY_RETURN) console.warn("[WatchRenderer] skip: model not loaded");
      this.trackState = "hidden";
      return;
    }

    // Low-confidence / face-occlusion: keep last good transform (orientation + place).
    // Still show debug landmarks so Debug can tell "lm low-conf" vs "lm missing".
    if (frame.lowConfidence && this.initialized) {
      this.watchAnchor.visible = true;
      this.watchAnchor.position.copy(this.currentPosition);
      this.watchAnchor.quaternion.copy(this.currentQuaternion);
      this.watchAnchor.scale.setScalar(this.currentScale);
      this.lastGoodAt = performance.now();
      this.debugVisible = true;
      this.trackState = "holding";
      this.debugPosition = { x: this.currentPosition.x, y: this.currentPosition.y };
      if (this.showDebugLandmarks) {
        this.updateDebugLandmarks(frame, this.currentPosition);
      } else {
        this.debugLandmarks.visible = false;
      }
      return;
    }

    const wrist = this.toWorld(frame.wrist);
    const index = this.toWorld(frame.indexBase);
    const pinky = this.toWorld(frame.pinkyBase);
    const knuckleMid = index.clone().add(pinky).multiplyScalar(0.5);
    const creaseAnchor = frame.middleBase ? this.toWorld(frame.middleBase) : knuckleMid;

    const dorsal = frame.backOfHandFacing !== false;
    const handednessRight = frame.handedness === "Right";

    /** Hand-plane normal projected ⊥ bandAxis; null when palm/back faces camera (axis ∥ normal). */
    const dialFromHandPlane = (axis: THREE.Vector3) => {
      const d = new THREE.Vector3()
        .subVectors(index, wrist)
        .cross(new THREE.Vector3().subVectors(pinky, wrist));
      if (handednessRight) d.negate();
      d.addScaledVector(axis, -d.dot(axis));
      return d.lengthSq() >= 1e-8 ? d.normalize() : null;
    };

    const pickDial = (bandAxis: THREE.Vector3): THREE.Vector3 => {
      const fromPlane = dialFromHandPlane(bandAxis);
      if (fromPlane) return fromPlane;

      const acrossCandidates = [
        new THREE.Vector3().subVectors(index, pinky),
        new THREE.Vector3(index.x - pinky.x, index.y - pinky.y, 0),
        new THREE.Vector3().crossVectors(bandAxis, new THREE.Vector3(0, 0, 1)),
        new THREE.Vector3(1, 0, 0),
      ];
      for (const raw of acrossCandidates) {
        const across = raw.clone();
        across.addScaledVector(bandAxis, -across.dot(bandAxis));
        if (across.lengthSq() < 1e-8) continue;
        across.normalize();
        const d = new THREE.Vector3().crossVectors(bandAxis, across);
        if (handednessRight) d.negate();
        if (d.lengthSq() >= 1e-8) return d.normalize();
      }

      const d = new THREE.Vector3().crossVectors(bandAxis, new THREE.Vector3(0, 0, 1));
      if (d.lengthSq() >= 1e-8) return d.normalize();
      if (AR_DEBUG_EARLY_RETURN) console.warn("[WatchRenderer] dial: using +Z fallback");
      return new THREE.Vector3(0, 0, 1);
    };

    // Never return early: try band-axis candidates until hand-plane dial resolves, else guaranteed dial.
    const bandAxisCandidates = [
      () => wrist.clone().sub(creaseAnchor),
      () => wrist.clone().sub(knuckleMid),
      () => new THREE.Vector3(wrist.x - knuckleMid.x, wrist.y - knuckleMid.y, 0),
      () => new THREE.Vector3(0, -1, 0),
    ];

    let bandAxis = new THREE.Vector3(0, -1, 0);
    let dial = new THREE.Vector3(0, 0, 1);
    for (const makeAxis of bandAxisCandidates) {
      const candidate = makeAxis();
      if (candidate.lengthSq() < 1e-8) continue;
      candidate.normalize();
      bandAxis = candidate;
      const planeDial = dialFromHandPlane(candidate);
      if (planeDial) {
        dial = planeDial;
        break;
      }
      dial = pickDial(candidate);
    }

    // +Z is toward camera in our scene. Dorsal → dial toward camera; palm → into arm.
    const dialTowardCamera = dial.z > 0;
    if (dorsal !== dialTowardCamera) dial.negate();

    // Foreshortened forearm (arm at camera): 3D band axis is mostly depth → edge-on strip.
    // Hysteresis so we do not flip 2D rebase every frame near the threshold.
    const bandXy = Math.hypot(bandAxis.x, bandAxis.y);
    if (this.foreshortened) {
      if (bandXy > FORESHORTEN_EXIT) this.foreshortened = false;
    } else if (bandXy < FORESHORTEN_ENTER) {
      this.foreshortened = true;
    }
    if (this.foreshortened) {
      const flat = new THREE.Vector3(wrist.x - knuckleMid.x, wrist.y - knuckleMid.y, 0);
      if (flat.lengthSq() >= 1e-8) {
        bandAxis = flat.normalize();
        dial = pickDial(bandAxis);
        if (dorsal !== dial.z > 0) dial.negate();
      }
    }

    const xAxis = new THREE.Vector3().crossVectors(bandAxis, dial);
    if (xAxis.lengthSq() < 1e-8 || !Number.isFinite(xAxis.x + xAxis.y + xAxis.z)) {
      // Bad orientation math this frame — keep last good transform, stay visible.
      if (this.initialized) {
        this.watchAnchor.visible = true;
        this.lastGoodAt = performance.now();
      }
      return;
    }
    xAxis.normalize();
    this.targetQuaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, bandAxis, dial));
    if (
      !Number.isFinite(this.targetQuaternion.x) ||
      !Number.isFinite(this.targetQuaternion.y) ||
      !Number.isFinite(this.targetQuaternion.z) ||
      !Number.isFinite(this.targetQuaternion.w)
    ) {
      if (this.initialized) {
        this.watchAnchor.visible = true;
        this.lastGoodAt = performance.now();
      }
      return;
    }

    // Hand-plane normal (5-0)×(17-0) with handedness correction: stable on palm poses.
    const palmNormal = new THREE.Vector3()
      .subVectors(index, wrist)
      .cross(new THREE.Vector3().subVectors(pinky, wrist));
    if (handednessRight) palmNormal.negate();

    // Lateral axis = bandAxis × palmNormal (ulnar → radial), NOT cross(bandAxis, dial).
    const lateral = new THREE.Vector3().crossVectors(bandAxis, palmNormal);
    lateral.addScaledVector(bandAxis, -lateral.dot(bandAxis));
    if (lateral.lengthSq() < 1e-6) {
      lateral.subVectors(index, pinky);
      lateral.addScaledVector(bandAxis, -lateral.dot(bandAxis));
    }
    if (lateral.lengthSq() < 1e-6) {
      lateral.crossVectors(bandAxis, new THREE.Vector3(0, 0, 1));
      lateral.z = 0;
    }
    const radial = new THREE.Vector3().subVectors(index, pinky);
    radial.addScaledVector(bandAxis, -radial.dot(bandAxis));
    if (lateral.lengthSq() >= 1e-8 && radial.lengthSq() >= 1e-8 && lateral.dot(radial) < 0) {
      lateral.negate();
    }
    const lateralLen = Math.sqrt(lateral.lengthSq());
    this.debugLateralLen = lateralLen;
    if (lateralLen > 1e-8) lateral.multiplyScalar(1 / lateralLen);
    else lateral.set(0, 0, 0);

    // Wrist width = |indexProj − pinkyProj| on lateral (2D for scale stability).
    const lateral2DLen = Math.hypot(lateral.x, lateral.y) || 1;
    const indexProj2D =
      ((index.x - wrist.x) * lateral.x + (index.y - wrist.y) * lateral.y) / lateral2DLen;
    const pinkyProj2D =
      ((pinky.x - wrist.x) * lateral.x + (pinky.y - wrist.y) * lateral.y) / lateral2DLen;
    const indexProj = lateralLen > 1e-8 ? lateral.dot(new THREE.Vector3().subVectors(index, wrist)) : indexProj2D;
    const pinkyProj = lateralLen > 1e-8 ? lateral.dot(new THREE.Vector3().subVectors(pinky, wrist)) : pinkyProj2D;

    // Hand-length / span heuristics MUST use scene (pixel) space — same units as
    // indexProj2D / pinkyProj2D. Using MediaPipe 0–1 landmarks here previously
    // crushed wristWidth to ~0.2 and made the watch invisible (~0.2px scale).
    const knuckleSpan2D = Math.hypot(index.x - pinky.x, index.y - pinky.y);
    const handLen2D = Math.hypot(knuckleMid.x - wrist.x, knuckleMid.y - wrist.y);
    const creaseLen2D = Math.hypot(creaseAnchor.x - wrist.x, creaseAnchor.y - wrist.y);
    const spanRatio = handLen2D > 1e-4 ? knuckleSpan2D / handLen2D : 0;
    const fingersSpread = frame.fingerSpread === true || spanRatio > FINGER_SPREAD_RATIO_MAX;

    let rawWristWidth = Math.abs(indexProj2D - pinkyProj2D);
    if (rawWristWidth < 1e-4) rawWristWidth = Math.abs(indexProj - pinkyProj);
    const handLenForWidth = Math.max(creaseLen2D, handLen2D);
    const widthFromHandLen = handLenForWidth * WRIST_WIDTH_FROM_HAND_LEN;
    if (fingersSpread || frame.lowConfidence) {
      rawWristWidth = Math.max(rawWristWidth, widthFromHandLen);
    } else {
      rawWristWidth = Math.min(rawWristWidth, handLenForWidth * 0.95);
      rawWristWidth = Math.max(rawWristWidth, widthFromHandLen * 0.85);
    }

    if (!fingersSpread && rawWristWidth > 0) {
      this.stableWristWidth =
        this.stableWristWidth <= 0
          ? rawWristWidth
          : this.stableWristWidth + (rawWristWidth - this.stableWristWidth) * STABLE_WIDTH_LERP;
    }
    const wristWidth =
      fingersSpread && this.stableWristWidth > 0 ? this.stableWristWidth : rawWristWidth;
    this.debugWristWidth = wristWidth;

    const viewMin = Math.min(this.width, this.height);
    const minScale = Math.max(MIN_WATCH_SCALE, viewMin * MIN_WATCH_SCALE_VIEW_FRAC);
    let targetScale = (wristWidth * this.scaleFactor) / BAND_INNER_DIAMETER;
    if (!Number.isFinite(targetScale) || targetScale < minScale) {
      targetScale = minScale;
    }

    // Screen-plane lengths only — MediaPipe z → scene z (* width) inflates 3D distance
    // and previously shoved the watch far off the crease (forehead / off-frame).
    const placeLen2D = Math.max(creaseLen2D, handLen2D, wristWidth * 0.5);
    const bandAxis2D = new THREE.Vector3(bandAxis.x, bandAxis.y, 0);
    if (bandAxis2D.lengthSq() > 1e-8) bandAxis2D.normalize();
    else bandAxis2D.set(0, -1, 0);

    // Auto-nudge: shift LM0 to edge-balanced wrist center along lateral (2D).
    // Fail-soft: clamp; drop bad/non-finite results so auto-center cannot hide the watch.
    const autoNudge = new THREE.Vector3();
    if (lateralLen > 1e-8 && wristWidth > 1e-4) {
      if (this.autoEdgeNudgeEnabled) {
        let centerProj = (indexProj2D + pinkyProj2D) * 0.5;
        if (!Number.isFinite(centerProj)) {
          centerProj = (indexProj + pinkyProj) * 0.5;
        }
        const maxNudge = wristWidth * AUTO_NUDGE_MAX_FRAC;
        const absurd =
          !Number.isFinite(centerProj) || Math.abs(centerProj) > wristWidth * AUTO_NUDGE_FAIL_SOFT_FRAC;
        if (absurd) {
          autoNudge.set(0, 0, 0);
        } else {
          centerProj = Math.max(-maxNudge, Math.min(maxNudge, centerProj));
          autoNudge.set(lateral.x * centerProj, lateral.y * centerProj, 0);
          if (!Number.isFinite(autoNudge.x) || !Number.isFinite(autoNudge.y)) {
            autoNudge.set(0, 0, 0);
          }
        }
      } else {
        const ulnar = wristWidth * AUTO_LATERAL_ULNAR_FRAC;
        autoNudge.set(lateral.x * ulnar, lateral.y * ulnar, 0);
        if (!Number.isFinite(autoNudge.x) || !Number.isFinite(autoNudge.y)) {
          autoNudge.set(0, 0, 0);
        }
      }
    }
    this.debugAutoNudge = Math.hypot(autoNudge.x, autoNudge.y);

    const wristCenter = wrist.clone().add(autoNudge);
    this.debugWristCenter.copy(wristCenter);

    // Tune slider = fine signed nudge as a fraction of wrist WIDTH (not hand length).
    const fineNudge =
      lateralLen > 1e-8
        ? new THREE.Vector3(lateral.x, lateral.y, 0).multiplyScalar(wristWidth * this.lateralFactor)
        : new THREE.Vector3();
    if (!Number.isFinite(fineNudge.x) || !Number.isFinite(fineNudge.y)) {
      fineNudge.set(0, 0, 0);
    }

    const targetPosition = wristCenter
      .clone()
      .add(fineNudge)
      .addScaledVector(bandAxis2D, placeLen2D * this.elbowOffsetRatio)
      .setZ(0);

    // Fail-soft: keep placement near LM0 / crease — never allow forehead-scale drift.
    const distFromWrist = Math.hypot(targetPosition.x - wrist.x, targetPosition.y - wrist.y);
    const maxPlaceDist = Math.max(
      wristWidth * MAX_PLACE_FROM_WRIST_WIDTH_FRAC,
      placeLen2D * MAX_PLACE_FROM_HAND_LEN_FRAC,
      minScale * 0.5,
    );
    if (
      !Number.isFinite(targetPosition.x) ||
      !Number.isFinite(targetPosition.y) ||
      distFromWrist > maxPlaceDist
    ) {
      // Soft clamp toward wrist rather than hard pin — preserves small ulnar/elbow bias.
      if (distFromWrist > 1e-6 && Number.isFinite(distFromWrist)) {
        const t = maxPlaceDist / distFromWrist;
        targetPosition.set(
          wrist.x + (targetPosition.x - wrist.x) * t,
          wrist.y + (targetPosition.y - wrist.y) * t,
          0,
        );
      } else {
        targetPosition.set(wrist.x, wrist.y, 0);
      }
      if (AR_DEBUG_EARLY_RETURN) {
        console.warn("[WatchRenderer] placement fail-soft: clamped near wrist landmark");
      }
    }

    if (
      !Number.isFinite(targetPosition.x) ||
      !Number.isFinite(targetPosition.y) ||
      !Number.isFinite(targetScale) ||
      !Number.isFinite(this.targetQuaternion.x) ||
      !Number.isFinite(this.targetQuaternion.y) ||
      !Number.isFinite(this.targetQuaternion.z) ||
      !Number.isFinite(this.targetQuaternion.w)
    ) {
      if (this.initialized) {
        this.watchAnchor.visible = true;
        this.watchAnchor.position.copy(this.currentPosition);
        this.watchAnchor.quaternion.copy(this.currentQuaternion);
        this.watchAnchor.scale.setScalar(this.currentScale);
        this.lastGoodAt = performance.now();
        this.debugVisible = true;
      }
      return;
    }

    if (!this.initialized) {
      this.currentPosition.copy(targetPosition);
      this.currentQuaternion.copy(this.targetQuaternion);
      this.currentScale = targetScale;
      this.initialized = true;
    } else {
      this.currentPosition.lerp(targetPosition, this.lerpFactor);
      this.currentQuaternion.slerp(this.targetQuaternion, this.lerpFactor);
      this.currentScale += (targetScale - this.currentScale) * this.lerpFactor;
    }

    this.watchAnchor.visible = true;
    this.watchAnchor.position.copy(this.currentPosition);
    this.watchAnchor.quaternion.copy(this.currentQuaternion);
    this.watchAnchor.scale.setScalar(this.currentScale);
    this.lastGoodAt = performance.now();
    this.stableTrackFrames = Math.min(120, this.stableTrackFrames + 1);
    this.trackState = "live";

    this.debugBandAxis.copy(bandAxis);
    this.debugDial.copy(dial);
    this.debugPosition = { x: this.currentPosition.x, y: this.currentPosition.y };
    this.debugVisible = true;
    this.debugBackOfHand = dorsal;
    this.debugHandedness = frame.handedness ?? null;

    if (this.showDebugLandmarks) {
      this.updateDebugLandmarks(frame, wristCenter);
    } else {
      this.debugLandmarks.visible = false;
    }
  }

  private updateDebugLandmarks(frame: HandFrame, wristCenter: THREE.Vector3) {
    const wrist = this.toWorld(frame.wrist!);
    const points: { pos: THREE.Vector3; color: number }[] = [
      { pos: wrist, color: 0x00ffff },
      { pos: wristCenter, color: 0xff00ff },
      { pos: this.toWorld(frame.indexBase!), color: 0x00ff88 },
      { pos: this.toWorld(frame.pinkyBase!), color: 0xff8800 },
    ];
    if (frame.middleBase) {
      points.push({ pos: this.toWorld(frame.middleBase), color: 0xffff00 });
    }

    while (this.debugLandmarks.children.length < points.length) {
      const dotRadius = Math.max(5, Math.min(this.width, this.height) * 0.015);
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(dotRadius, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }),
      );
      dot.renderOrder = 999;
      this.debugLandmarks.add(dot);
    }
    while (this.debugLandmarks.children.length > points.length) {
      const child = this.debugLandmarks.children[this.debugLandmarks.children.length - 1];
      this.debugLandmarks.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }

    points.forEach(({ pos, color }, i) => {
      const dot = this.debugLandmarks.children[i] as THREE.Mesh;
      dot.position.copy(pos);
      (dot.material as THREE.MeshBasicMaterial).color.setHex(color);
    });
    this.debugLandmarks.visible = true;
  }

  getDebugInfo() {
    return {
      visible: this.debugVisible,
      trackState: this.trackState,
      position: this.debugVisible ? { ...this.debugPosition } : null,
      wristCenter: this.debugVisible
        ? { x: this.debugWristCenter.x, y: this.debugWristCenter.y, z: this.debugWristCenter.z }
        : null,
      scale: this.currentScale,
      bandAxis: this.debugVisible
        ? { x: this.debugBandAxis.x, y: this.debugBandAxis.y, z: this.debugBandAxis.z }
        : null,
      dialNormal: this.debugVisible ? { x: this.debugDial.x, y: this.debugDial.y, z: this.debugDial.z } : null,
      backOfHandFacing: this.debugBackOfHand,
      handedness: this.debugHandedness,
      lateralLen: this.debugVisible ? this.debugLateralLen : 0,
      autoNudge: this.debugVisible ? this.debugAutoNudge : 0,
      wristWidth: this.debugVisible ? this.debugWristWidth : 0,
    };
  }

  setScaleFactor(value: number) {
    this.scaleFactor = value;
  }

  setLateralFactor(value: number) {
    this.lateralFactor = value;
  }

  setElbowOffset(value: number) {
    this.elbowOffsetRatio = value;
  }

  setAutoEdgeNudge(enabled: boolean) {
    this.autoEdgeNudgeEnabled = enabled;
  }

  setVideoMetrics(videoWidth: number, videoHeight: number) {
    this.videoWidth = videoWidth;
    this.videoHeight = videoHeight;
  }

  setMirrorX(mirror: boolean) {
    this.mirrorX = mirror;
  }

  setDebugLandmarks(enabled: boolean) {
    this.showDebugLandmarks = enabled;
    if (!enabled) this.debugLandmarks.visible = false;
  }

  setVisible(visible: boolean) {
    this.watchAnchor.visible = visible;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.camera.left = -width / 2;
    this.camera.right = width / 2;
    this.camera.top = height / 2;
    this.camera.bottom = -height / 2;
    this.camera.updateProjectionMatrix();
    this.applyRendererSize();
  }

  dispose() {
    this.arEnvMap?.dispose();
    this.arEnvMap = null;
    this.renderer.dispose();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const mats = Array.isArray(object.material) ? object.material : [object.material];
        mats.forEach((m) => m?.dispose());
      }
    });
  }

  /**
   * Landmark -> scene space using object-cover video layout and optional mirror.
   */
  private toWorld(landmark: Landmark) {
    const w = Math.max(this.width, MIN_RENDER_DIM);
    const h = Math.max(this.height, MIN_RENDER_DIM);
    const vw = this.videoWidth > 0 ? this.videoWidth : w;
    const vh = this.videoHeight > 0 ? this.videoHeight : h;
    const mapped = landmarkToScene(landmark, w, h, vw, vh, this.mirrorX);
    return new THREE.Vector3(mapped.x, mapped.y, mapped.z);
  }

  private applyRendererSize() {
    const w = Math.max(this.width, MIN_RENDER_DIM);
    const h = Math.max(this.height, MIN_RENDER_DIM);
    this.renderer.setSize(w * this.renderScale, h * this.renderScale, false);
    const canvas = this.renderer.domElement;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
  }
}
