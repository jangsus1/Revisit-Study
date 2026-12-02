import { act, renderHook } from '@testing-library/react';
import {
  afterEach, beforeEach, describe, expect, test, vi,
} from 'vitest';
import { toGazeRow, useGazeRecording } from '../useGazeRecording';
import type { GazeSample } from '../../../gaze/GazeTracker';

const m = vi.hoisted(() => ({
  trackers: [] as unknown[],
  recordingConfig: { studyHasGazeRecording: true, currentComponentHasGazeRecording: true },
  modes: { dataCollectionEnabled: true },
  completed: false,
  isAnalysis: false,
  startupBlocked: false,
  component: 'trial',
  assetIdentifier: 'trial_1',
  storedAnswer: null as { endTime: number } | null,
  storageEngine: { saveGazeRecording: vi.fn(async () => undefined) } as { saveGazeRecording: ReturnType<typeof vi.fn> } | null,
  uiConfig: {} as { gazeEngine?: string },
}));

vi.mock('../../../gaze/createGazeEngine', () => ({ createGazeEngine: vi.fn() }));

vi.mock('../../../gaze/GazeTracker', () => ({
  GazeTracker: vi.fn(class FakeGazeTracker {
    state = 'idle';

    error = null;

    calibrated = true;

    listeners = new Set<(s: unknown) => void>();

    stateListeners = new Set<() => void>();

    constructor() { m.trackers.push(this); }

    start = vi.fn(async () => { this.setState('ready'); });

    stop = vi.fn(() => { if (this.state !== 'idle') this.setState('idle'); });

    isCalibrated = () => this.calibrated;

    subscribe = (fn: (s: unknown) => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };

    onStateChange = (fn: () => void) => { this.stateListeners.add(fn); return () => { this.stateListeners.delete(fn); }; };

    emit(estimate: unknown) { this.listeners.forEach((fn) => fn(estimate)); }

    setState(state: string) { this.state = state; this.stateListeners.forEach((fn) => fn()); }
  }),
}));

vi.mock('../useStudyConfig', () => ({ useStudyConfig: () => ({ uiConfig: m.uiConfig }) }));
vi.mock('../useRecordingConfig', () => ({ useRecordingConfig: () => m.recordingConfig }));
vi.mock('../useIsAnalysis', () => ({ useIsAnalysis: () => m.isAnalysis }));
vi.mock('../useStoredAnswer', () => ({ useStoredAnswer: () => m.storedAnswer }));
vi.mock('../useTrialAssetIdentifier', () => ({ useTrialAssetIdentifier: () => m.assetIdentifier }));
vi.mock('../../../routes/utils', () => ({ useCurrentComponent: () => m.component }));
vi.mock('../../../components/StartupContext', () => ({ useStartupInteractionBlocked: () => m.startupBlocked }));
vi.mock('../../../storage/storageEngineHooks', () => ({ useStorageEngine: () => ({ storageEngine: m.storageEngine }) }));
vi.mock('../../store', () => ({
  useStoreSelector: (selector: (s: unknown) => unknown) => selector({ modes: m.modes, completed: m.completed }),
}));

type FakeTracker = {
  state: string;
  calibrated: boolean;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  emit: (s: GazeSample) => void;
  setState: (s: string) => void;
};

const stream = {} as MediaStream;
const tracker = () => m.trackers[0] as FakeTracker;

function sample(t: number, x: number | null = 100.4): GazeSample {
  return {
    t, x, y: 50.6, rawX: x, rawY: 51, face: x !== null, eyesOpen: x !== null, faceOrigin: x === null ? null : [1.04, -2.06, 60.55],
  };
}

async function renderTracking(initial: MediaStream | null = stream) {
  const view = renderHook(({ s }) => useGazeRecording(s), { initialProps: { s: initial } });
  await act(async () => {});
  return view;
}

beforeEach(() => {
  m.trackers.length = 0;
  m.recordingConfig = { studyHasGazeRecording: true, currentComponentHasGazeRecording: true };
  m.modes = { dataCollectionEnabled: true };
  m.completed = false;
  m.isAnalysis = false;
  m.startupBlocked = false;
  m.component = 'trial';
  m.assetIdentifier = 'trial_1';
  m.storedAnswer = null;
  m.storageEngine = { saveGazeRecording: vi.fn(async () => undefined) };
  m.uiConfig = {};
  vi.spyOn(performance, 'now').mockReturnValue(1000);
  vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('innerHeight', 720);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('toGazeRow', () => {
  test('stores time since the task start, rounded pixels, flags and the face position', () => {
    expect(toGazeRow(sample(1033.4), 1000)).toEqual([33, 100, 51, 100, 51, 1, 1, 1, -2.1, 60.5]);
  });

  test('keeps missing gaze and face position as null', () => {
    expect(toGazeRow(sample(1000, null), 1000)).toEqual([0, null, 51, null, 51, 0, 0, null, null, null]);
  });
});

describe('useGazeRecording', () => {
  test('starts tracking on the webcam stream and stops when the stream ends', async () => {
    const { result, rerender } = await renderTracking();
    expect(tracker().start).toHaveBeenCalledWith(stream);
    expect(result.current.gazeTrackerState).toBe('ready');

    rerender({ s: null });
    await act(async () => {});
    expect(tracker().stop).toHaveBeenCalled();
    expect(result.current.gazeTrackerState).toBe('idle');
  });

  test('does not track without gaze recording, data collection, or outside a live session', async () => {
    m.modes = { dataCollectionEnabled: false };
    await renderTracking();
    expect(tracker().start).not.toHaveBeenCalled();

    m.trackers.length = 0;
    m.modes = { dataCollectionEnabled: true };
    m.isAnalysis = true;
    await renderTracking();
    expect(tracker().start).not.toHaveBeenCalled();

    m.trackers.length = 0;
    m.isAnalysis = false;
    m.recordingConfig = { studyHasGazeRecording: false, currentComponentHasGazeRecording: false };
    await renderTracking();
    expect(tracker().start).not.toHaveBeenCalled();
  });

  test('saves the samples of a task when the next task starts', async () => {
    const { result, rerender } = await renderTracking();
    expect(result.current.isGazeRecording).toBe(true);

    act(() => {
      tracker().emit(sample(990));
      tracker().emit(sample(1010));
      tracker().emit(sample(1020, null));
    });
    m.assetIdentifier = 'trial_2';
    rerender({ s: stream });

    expect(m.storageEngine?.saveGazeRecording).toHaveBeenCalledTimes(1);
    expect(m.storageEngine?.saveGazeRecording).toHaveBeenCalledWith({
      engine: 'webeyetrack',
      calibrated: true,
      viewport: [1280, 720],
      resizes: [],
      startedAt: 1_700_000_000_000,
      columns: ['t', 'x', 'y', 'rawX', 'rawY', 'face', 'eyesOpen', 'faceX', 'faceY', 'faceZ'],
      samples: [
        [10, 100, 51, 100, 51, 1, 1, 1, -2.1, 60.5],
        [20, null, 51, null, 51, 0, 0, null, null, null],
      ],
    }, 'trial_1');
    expect(result.current.isGazeRecording).toBe(true);
  });

  test('records the configured engine and the calibration state', async () => {
    m.uiConfig = { gazeEngine: 'realeye' };
    const { rerender } = await renderTracking();
    tracker().calibrated = false;
    m.assetIdentifier = 'trial_2';
    rerender({ s: stream });
    m.assetIdentifier = 'trial_3';
    rerender({ s: stream });
    const calls = m.storageEngine!.saveGazeRecording.mock.calls as [{ engine: string; calibrated: boolean }, string][];
    expect(calls.map(([r, task]) => [r.engine, r.calibrated, task])).toEqual([['realeye', true, 'trial_1'], ['realeye', false, 'trial_2']]);
  });

  test('saves what was recorded when tracking stops during a task', async () => {
    const { result } = await renderTracking();
    act(() => { tracker().emit(sample(1010)); });
    act(() => { tracker().setState('error'); });
    expect(m.storageEngine?.saveGazeRecording).toHaveBeenCalledTimes(1);
    expect(result.current.isGazeRecording).toBe(false);
  });

  test.each([
    ['the component does not record gaze', () => { m.recordingConfig.currentComponentHasGazeRecording = false; }],
    ['on the end component', () => { m.component = 'end'; }],
    ['for a task that was already answered', () => { m.storedAnswer = { endTime: 5 }; }],
    ['while startup is still blocked', () => { m.startupBlocked = true; }],
  ])('does not record %s', async (_label, setup) => {
    setup();
    const { result } = await renderTracking();
    expect(result.current.isGazeRecording).toBe(false);
  });

  test('stops tracking on unmount', async () => {
    const { unmount } = await renderTracking();
    unmount();
    expect(tracker().stop).toHaveBeenCalled();
    expect(m.storageEngine?.saveGazeRecording).toHaveBeenCalledTimes(1);
  });
});

describe('useGazeRecording resizes and full screen', () => {
  const root = document.documentElement;
  const api = root as unknown as { requestFullscreen?: () => Promise<void> };
  const setFullscreen = (on: boolean) => {
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: on ? root : null });
    document.dispatchEvent(new Event('fullscreenchange'));
  };

  afterEach(() => {
    delete api.requestFullscreen;
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
  });

  test('records viewport changes during a task', async () => {
    const { rerender } = await renderTracking();
    vi.mocked(performance.now).mockReturnValue(1250);
    vi.stubGlobal('innerWidth', 800);
    act(() => { window.dispatchEvent(new Event('resize')); });
    act(() => { window.dispatchEvent(new Event('resize')); });
    m.assetIdentifier = 'trial_2';
    rerender({ s: stream });
    expect(m.storageEngine?.saveGazeRecording).toHaveBeenCalledWith(expect.objectContaining({
      viewport: [1280, 720], resizes: [[250, 800, 720]],
    }), 'trial_1');
  });

  test('blocks when the participant leaves the requested full screen', async () => {
    api.requestFullscreen = vi.fn(async () => { setFullscreen(true); });
    const { result } = await renderTracking();
    expect(result.current.gazeFullscreenBlocked).toBe(false);

    await act(async () => { await result.current.requestGazeFullscreen(); });
    expect(result.current.isFullscreen).toBe(true);
    expect(result.current.gazeFullscreenBlocked).toBe(false);

    act(() => { setFullscreen(false); });
    expect(result.current.gazeFullscreenBlocked).toBe(true);
  });

  test('never blocks after the browser refused full screen', async () => {
    api.requestFullscreen = vi.fn(async () => { throw new Error('denied'); });
    const { result } = await renderTracking();
    await act(async () => { await result.current.requestGazeFullscreen(); });
    expect(result.current.gazeFullscreenRefused).toBe(true);
    expect(result.current.gazeFullscreenBlocked).toBe(false);
  });

  test('does not block on the end component', async () => {
    api.requestFullscreen = vi.fn(async () => { setFullscreen(true); });
    m.component = 'end';
    const { result } = await renderTracking();
    await act(async () => { await result.current.requestGazeFullscreen(); });
    act(() => { setFullscreen(false); });
    expect(result.current.gazeFullscreenBlocked).toBe(false);
  });
});
