import type { GazeEngine, GazeEstimate } from '../types';
import { VideoFrameSource } from '../VideoFrameSource';
import { KalmanFilter2D } from '../webeyetrack/KalmanFilter2D';
import {
  REALEYE_WASM, loadRealEye, type RealEyeDetection, type RealEyeFeatures, type RealEyeModules, type RealEyeTracker,
} from './loadRealEye';
import { dot, ridge, ridgeCV } from './ridge';

/** Eye-crop shifts for calibration frames (RealEye uses nine; five keep a fit near one second). */
const AUGMENT: [number, number][] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
const LAMBDA = 1e-5;
/** Candidate lambdas relative to the mean squared feature-row norm, chosen per fit by cross-validation. */
const LAMBDA_REL = [1e-5, 1e-4, 1e-3, 1e-2, 1e-1, 1, 10];
/** Frames from the start of a dot, while the eyes may still be moving to it, are not used. */
const SETTLE_MS = 150;
const FRAMES_PER_POINT = 10;
const MAX_BUFFERED_FRAMES = 40;
/** A fit uses at most this many frames; larger calibrations are thinned evenly within every point. */
const FRAME_BUDGET = 140;
const BLINK = 0.5;

type Point = [number, number];
type Frame = { rows: Float32Array[]; t: number };
type Entry = { target: Point; frames: Float32Array[][] };

const key = ([x, y]: Point) => `${x.toFixed(3)},${y.toFixed(3)}`;

/** Fits gaze weights to calibration points, or returns null with fewer than three distinct targets. */
export function fitWeights(entries: Entry[]): Float64Array[] | null {
  if (new Set(entries.map((e) => key(e.target))).size < 3) return null;
  const total = entries.reduce((sum, e) => sum + e.frames.length, 0);
  const perEntry = total > FRAME_BUDGET ? Math.max(1, Math.floor(FRAME_BUDGET / entries.length)) : Infinity;
  const x: Float32Array[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  const groups: number[] = [];
  entries.forEach(({ target, frames }, group) => {
    const n = frames.length;
    const kept = n <= perEntry ? frames : Array.from({ length: perEntry }, (_, i) => frames[Math.floor(((i + 0.5) * n) / perEntry)]);
    kept.forEach((rows) => rows.forEach((row) => {
      x.push(row);
      xs.push(target[0]);
      ys.push(target[1]);
      groups.push(group);
    }));
  });
  if (x.length < 5) return null;
  if (entries.length < 4) return ridge(x, [xs, ys], LAMBDA);
  const scale = x.reduce((sum, row) => sum + dot(Float64Array.from(row), row), 0) / x.length;
  return ridgeCV(x, [xs, ys], groups, LAMBDA_REL.map((c) => c * scale)).weights;
}

/**
 * RealEye Webcam EyeTracker Light Open: RealEye's face detection and feature extraction, and a ridge regression
 * from features to gaze fitted on the calibration points. Runs on the main thread.
 */
export class RealEyeEngine implements GazeEngine {
  onEstimate: (estimate: GazeEstimate) => void = () => {};

  private tracker: RealEyeTracker | null = null;

  private features: RealEyeFeatures | null = null;

  private eye: Point = [40, 20];

  private source: VideoFrameSource | null = null;

  private collecting: { target: Point; t0: number; frames: Frame[] } | null = null;

  private pending: Entry[] = [];

  private entries: Entry[] = [];

  private weights: Float64Array[] | null = null;

  private kalman = new KalmanFilter2D(1, 2e-3, 1e-2);

  private disposed = false;

  constructor(private readonly load: () => Promise<RealEyeModules> = loadRealEye) {}

  async start(video: HTMLVideoElement): Promise<void> {
    const { WebcamETLight, features } = await this.load();
    features.setAugmentationOffsets(AUGMENT);
    const create = async (delegate: 'GPU' | 'CPU') => {
      const tracker = new WebcamETLight({
        delegate, runningMode: 'VIDEO', wasmPath: REALEYE_WASM, faceDetectorMode: 'landmarker', useLandmarks: true,
      });
      await tracker.initialize();
      return tracker;
    };
    const tracker = await create('GPU').catch(() => create('CPU'));
    if (this.disposed) {
      tracker.dispose();
      return;
    }
    this.tracker = tracker;
    this.features = features;
    const config = tracker.getConfig();
    this.eye = [config.eyeWidth ?? 40, config.eyeHeight ?? 20];
    const source = new VideoFrameSource(video);
    this.source = source;
    source.start(() => this.step(source.capture()));
  }

  async startCalibrationPoint(x: number, y: number): Promise<void> {
    this.collecting = { target: [x, y], t0: performance.now(), frames: [] };
  }

  async endCalibrationPoint(): Promise<number> {
    const c = this.collecting;
    this.collecting = null;
    if (!c) return 0;
    const settled = c.frames.filter((f) => f.t >= c.t0 + SETTLE_MS);
    const frames = (settled.length >= 3 ? settled : c.frames).slice(-FRAMES_PER_POINT);
    if (frames.length) this.pending.push({ target: c.target, frames: frames.map((f) => f.rows) });
    return frames.length;
  }

  async fit(): Promise<void> {
    this.entries = [...this.entries, ...this.pending].slice(-FRAME_BUDGET);
    this.pending = [];
    const weights = fitWeights(this.entries);
    if (weights) {
      this.weights = weights;
      this.kalman = new KalmanFilter2D(1, 2e-3, 1e-2);
    }
  }

  async resetCalibration(): Promise<void> {
    this.collecting = null;
    this.pending = [];
    this.entries = [];
    this.weights = null;
    this.kalman = new KalmanFilter2D(1, 2e-3, 1e-2);
  }

  isCalibrated(): boolean {
    return this.weights !== null;
  }

  dispose(): void {
    this.disposed = true;
    this.source?.stop();
    this.source = null;
    try {
      this.tracker?.dispose();
    } catch {
      // Already closed.
    }
    this.tracker = null;
  }

  private step(image: ImageData): void {
    const t = performance.now();
    let detection: RealEyeDetection | null = null;
    try {
      detection = this.tracker?.detectFace(image) ?? null;
    } catch {
      detection = null;
    }
    const base = {
      t, x: null, y: null, rawX: null, rawY: null, faceOrigin: null,
    };
    if (!detection?.allLandmarks) {
      this.onEstimate({ ...base, face: false, eyesOpen: false });
      return;
    }
    const blendshapes = detection.blendshapes ?? {};
    const eyesOpen = ((blendshapes.eyeBlinkLeft ?? 0) + (blendshapes.eyeBlinkRight ?? 0)) / 2 < BLINK;
    const m = detection.transformationMatrix;
    const faceOrigin: [number, number, number] | null = m?.length === 4 ? [m[3][0], m[3][1], Math.abs(m[3][2])] : null;
    try {
      this.estimate(image, detection, eyesOpen, t, faceOrigin);
    } catch {
      // RealEye throws when an eye leaves the camera image.
      this.onEstimate({
        ...base, face: true, eyesOpen: false, faceOrigin,
      });
    }
  }

  private estimate(image: ImageData, d: RealEyeDetection, eyesOpen: boolean, t: number, faceOrigin: [number, number, number] | null) {
    const features = this.features!;
    const [eyeWidth, eyeHeight] = this.eye;
    const { width, height } = image;
    if (this.collecting && eyesOpen) {
      const rows = features.extractAugmentedFeatures(image, d.boundingBox, d.keypoints, d.allLandmarks, width, height, eyeWidth, eyeHeight, d.blendshapes, d.headPose)
        .map((row) => Float32Array.from(row));
      this.collecting.frames.push({ rows, t });
      if (this.collecting.frames.length > MAX_BUFFERED_FRAMES) this.collecting.frames.shift();
    }
    if (!this.weights || !eyesOpen) {
      this.onEstimate({
        t, x: null, y: null, rawX: null, rawY: null, face: true, eyesOpen, faceOrigin,
      });
      return;
    }
    const f = features.extractCombinedFeatures(image, d.boundingBox, d.keypoints, true, d.allLandmarks, width, height, eyeWidth, eyeHeight, d.blendshapes, d.headPose);
    const raw: Point = [dot(this.weights[0], f), dot(this.weights[1], f)];
    const [x, y] = this.kalman.step(raw);
    this.onEstimate({
      t, x, y, rawX: raw[0], rawY: raw[1], face: true, eyesOpen, faceOrigin,
    });
  }
}
