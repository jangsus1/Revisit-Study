import { vi } from 'vitest';
import type { GazeSample } from '../../../../../gaze/GazeTracker';

/** A stand-in for the recording context's gaze tracker and capture state. */
export function fakeRecording() {
  const listeners = new Set<(s: GazeSample) => void>();
  const tracker = {
    stream: null as MediaStream | null,
    resetCalibration: vi.fn(async () => undefined),
    startCalibrationPoint: vi.fn(async () => undefined),
    endCalibrationPoint: vi.fn(async () => 10),
    fit: vi.fn(async () => undefined),
    subscribe: vi.fn((fn: (s: GazeSample) => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; }),
    emit: (s: GazeSample) => listeners.forEach((fn) => fn(s)),
    listenerCount: () => listeners.size,
  };
  return {
    gazeTracker: tracker,
    gazeTrackerState: 'ready' as 'idle' | 'starting' | 'ready' | 'error',
    gazeTrackerError: null as string | null,
    studyHasGazeRecording: true,
    isWebcamCapturing: true,
    startWebcamCapture: vi.fn(),
    screenRecordingError: null as string | null,
    isFullscreen: false,
    gazeFullscreenRefused: false,
    requestGazeFullscreen: vi.fn(async () => true),
  };
}

export function gazeSample(t: number, x: number | null, y: number | null, extra: Partial<GazeSample> = {}): GazeSample {
  return {
    t, x, y, rawX: x, rawY: y, face: true, eyesOpen: true, faceOrigin: [0, 0, 60], ...extra,
  };
}

/** Mantine reads `matchMedia`, which jsdom does not provide. */
export function stubMatchMedia() {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}
