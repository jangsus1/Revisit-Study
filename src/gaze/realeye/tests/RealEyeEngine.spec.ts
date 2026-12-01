import {
  afterEach, beforeEach, describe, expect, test, vi,
} from 'vitest';
import { RealEyeEngine, fitWeights } from '../RealEyeEngine';
import type { RealEyeModules } from '../loadRealEye';
import type { GazeEstimate } from '../../types';

const m = vi.hoisted(() => ({ onFrame: null as null | (() => void) }));

vi.mock('../../VideoFrameSource', () => ({
  VideoFrameSource: vi.fn(class MockVideoFrameSource {
    start = (fn: () => void) => { m.onFrame = fn; };

    stop = vi.fn();

    capture = () => ({ width: 640, height: 480 });
  }),
}));

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296 - 0.5;
  };
}
const r = random(11);
const map = Array.from({ length: 24 }, () => [r(), r(), r()]);
const features = (x: number, y: number) => map.map(([a, b, c]) => a * x + b * y + c + 0.002 * r());

/** A fake participant: where they look, whether a face and open eyes are visible. */
const participant = { gaze: [0.5, 0.5], face: true, blink: 0 };

function fakeModules(): RealEyeModules & { created: { config: object }[]; disposed: number } {
  const state = { created: [] as { config: object }[], disposed: 0 };
  class WebcamETLight {
    constructor(readonly config: object) { state.created.push(this); }

    initialize = vi.fn(async () => undefined);

    detectFace = () => (participant.face ? {
      boundingBox: {},
      keypoints: {},
      allLandmarks: [],
      blendshapes: { eyeBlinkLeft: participant.blink, eyeBlinkRight: participant.blink },
      transformationMatrix: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [2, -3, -55, 1]],
    } : null);

    getConfig = () => ({ eyeWidth: 40, eyeHeight: 20 });

    dispose = () => { state.disposed += 1; };
  }
  return Object.assign(state, {
    WebcamETLight,
    features: {
      setAugmentationOffsets: vi.fn(),
      extractCombinedFeatures: () => features(participant.gaze[0], participant.gaze[1]),
      extractAugmentedFeatures: () => [features(participant.gaze[0], participant.gaze[1]), features(participant.gaze[0], participant.gaze[1])],
    },
  }) as never;
}

let now = 0;

async function startedEngine() {
  const modules = fakeModules();
  const engine = new RealEyeEngine(async () => modules);
  const estimates: GazeEstimate[] = [];
  engine.onEstimate = (e) => estimates.push(e);
  await engine.start({} as HTMLVideoElement);
  return { engine, estimates, modules };
}

function frames(n: number) {
  for (let i = 0; i < n; i += 1) {
    now += 33;
    m.onFrame?.();
  }
}

async function calibrate(engine: RealEyeEngine, points: number[][]) {
  await points.reduce((prev, [x, y]) => prev.then(async () => {
    participant.gaze = [x, y];
    await engine.startCalibrationPoint(x, y);
    frames(12);
    await engine.endCalibrationPoint();
  }), Promise.resolve());
  await engine.fit();
}

const grid = [0.1, 0.5, 0.9].flatMap((y) => [0.1, 0.5, 0.9].map((x) => [x, y]));

beforeEach(() => {
  now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  Object.assign(participant, { gaze: [0.5, 0.5], face: true, blink: 0 });
});

afterEach(() => { vi.restoreAllMocks(); });

describe('RealEyeEngine', () => {
  test('creates the tracker with the matching MediaPipe wasm and eye-crop shifts', async () => {
    const { modules } = await startedEngine();
    expect(modules.created[0].config).toMatchObject({ delegate: 'GPU', runningMode: 'VIDEO', wasmPath: expect.stringContaining('tasks-vision@0.10.35') });
    expect(modules.features.setAugmentationOffsets).toHaveBeenCalledWith([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]);
  });

  test('reports face and position but no gaze before calibration', async () => {
    const { engine, estimates } = await startedEngine();
    frames(1);
    expect(estimates[0]).toEqual({
      t: 33, x: null, y: null, rawX: null, rawY: null, face: true, eyesOpen: true, faceOrigin: [2, -3, 55],
    });
    expect(engine.isCalibrated()).toBe(false);
  });

  test('estimates gaze after calibration', async () => {
    const { engine, estimates } = await startedEngine();
    await calibrate(engine, grid);
    expect(engine.isCalibrated()).toBe(true);

    participant.gaze = [0.3, 0.7];
    estimates.length = 0;
    frames(20);
    const last = estimates.at(-1)!;
    expect(last.rawX).toBeCloseTo(0.3, 1);
    expect(last.rawY).toBeCloseTo(0.7, 1);
    expect(last.x).toBeCloseTo(0.3, 1);
    expect(last.y).toBeCloseTo(0.7, 1);
  });

  test('keeps the settled frames of each point', async () => {
    const { engine } = await startedEngine();
    await engine.startCalibrationPoint(0.5, 0.5);
    frames(3);
    expect(await engine.endCalibrationPoint()).toBe(3);
    await engine.startCalibrationPoint(0.5, 0.5);
    frames(30);
    expect(await engine.endCalibrationPoint()).toBe(10);
    expect(await engine.endCalibrationPoint()).toBe(0);
  });

  test('needs three distinct targets and forgets everything on reset', async () => {
    const { engine } = await startedEngine();
    await calibrate(engine, [[0.1, 0.1], [0.9, 0.9]]);
    expect(engine.isCalibrated()).toBe(false);
    await calibrate(engine, [[0.5, 0.5]]);
    expect(engine.isCalibrated()).toBe(true);
    await engine.resetCalibration();
    expect(engine.isCalibrated()).toBe(false);
  });

  test('reports blinks and missing faces without gaze', async () => {
    const { engine, estimates } = await startedEngine();
    await calibrate(engine, grid);
    participant.blink = 0.9;
    frames(1);
    expect(estimates.at(-1)).toMatchObject({ face: true, eyesOpen: false, x: null });
    participant.face = false;
    frames(1);
    expect(estimates.at(-1)).toMatchObject({
      face: false, eyesOpen: false, x: null, faceOrigin: null,
    });
  });

  test('dispose stops frames and closes the tracker', async () => {
    const { engine, modules } = await startedEngine();
    engine.dispose();
    expect(modules.disposed).toBe(1);
  });
});

describe('fitWeights', () => {
  test('returns null with fewer than three distinct targets', () => {
    const entry = (x: number) => ({ target: [x, x] as [number, number], frames: [[Float32Array.from(features(x, x))]] });
    expect(fitWeights([entry(0.1), entry(0.1), entry(0.9)])).toBeNull();
  });
});
