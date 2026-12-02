import { MantineProvider } from '@mantine/core';
import {
  act, cleanup, fireEvent, render, screen,
} from '@testing-library/react';
import {
  afterEach, beforeEach, describe, expect, test, vi,
} from 'vitest';
import PositionCheck, { positionStatus } from '../PositionCheck';
import type { PositionCheckParams } from '../PositionCheck';
import { fakeRecording, gazeSample, stubMatchMedia } from './fakeRecording';

const m = vi.hoisted(() => ({ recording: null as unknown, dataCollectionEnabled: true }));

vi.mock('../../../../../store/hooks/useRecording', () => ({ useRecordingContext: () => m.recording }));
vi.mock('../../../../../store/hooks/useIsAnalysis', () => ({ useIsAnalysis: () => false }));
vi.mock('../../../../../store/store', () => ({
  useStoreSelector: (selector: (s: unknown) => unknown) => selector({ modes: { dataCollectionEnabled: m.dataCollectionEnabled } }),
}));

let recording: ReturnType<typeof fakeRecording>;
const setAnswer = vi.fn();
const lastAnswer = () => setAnswer.mock.calls.at(-1)?.[0] as { status: boolean; answers: Record<string, unknown> };

function renderCheck(parameters: PositionCheckParams = {}) {
  return render(
    <MantineProvider>
      <PositionCheck
        parameters={{ holdMs: 1000, overrideAfterMs: 5000, ...parameters }}
        setAnswer={setAnswer}
        answers={{}}
        globalVariables={{}}
        registerGlobalStoreUpdater={vi.fn() as never}
        useTrrack={vi.fn() as never}
      />
    </MantineProvider>,
  );
}

const at = (t: number, distance = 60, extra = {}) => gazeSample(t, 1, 1, { faceOrigin: [0, 0, distance], ...extra });

beforeEach(() => {
  stubMatchMedia();
  vi.useFakeTimers();
  recording = fakeRecording();
  m.recording = recording;
  m.dataCollectionEnabled = true;
  setAnswer.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('positionStatus', () => {
  test.each([
    [{ face: false, eyesOpen: false, faceOrigin: null }, 'noFace'],
    [{ face: true, eyesOpen: false, faceOrigin: [0, 0, 60] }, 'eyesClosed'],
    [{ face: true, eyesOpen: true, faceOrigin: [0, 0, 20] }, 'tooClose'],
    [{ face: true, eyesOpen: true, faceOrigin: [0, 0, 120] }, 'tooFar'],
    [{ face: true, eyesOpen: true, faceOrigin: [0, 0, 60] }, 'good'],
    [{ face: true, eyesOpen: true, faceOrigin: null }, 'good'],
  ] as const)('classifies %o as %s', (sample, expected) => {
    expect(positionStatus(sample as never, 35, 90)).toBe(expected);
  });
});

describe('PositionCheck', () => {
  test('asks to turn on the camera', () => {
    recording.isWebcamCapturing = false;
    recording.gazeTrackerState = 'idle';
    renderCheck();
    fireEvent.click(screen.getByRole('button', { name: 'Turn on camera' }));
    expect(recording.startWebcamCapture).toHaveBeenCalled();
    expect(lastAnswer().status).toBe(false);
  });

  test('completes once the position has stayed good long enough', () => {
    renderCheck();
    act(() => {
      recording.gazeTracker.emit(at(0));
      recording.gazeTracker.emit(at(500, 20));
      recording.gazeTracker.emit(at(600));
      recording.gazeTracker.emit(at(1500));
    });
    expect(lastAnswer().status).toBe(false);
    expect(screen.getByText('Good. Hold this position.')).toBeTruthy();

    act(() => { recording.gazeTracker.emit(at(1600)); });
    expect(lastAnswer()).toMatchObject({ status: true, answers: { positioned: true, overridden: false, distanceCm: 60 } });
    expect(screen.getByText('Position confirmed. Click Next.')).toBeTruthy();
    expect(recording.gazeTracker.listenerCount()).toBe(0);
  });

  test('tells the participant how to fix the position', () => {
    renderCheck();
    act(() => { recording.gazeTracker.emit(at(0, 120)); });
    expect(screen.getByText('Move a little closer to the screen.')).toBeTruthy();
    act(() => { recording.gazeTracker.emit(at(10, 60, { face: false, faceOrigin: null })); });
    expect(screen.getByText(/cannot see your face/)).toBeTruthy();
  });

  test('offers to continue anyway after the timeout', () => {
    renderCheck();
    expect(screen.queryByRole('button', { name: 'Continue anyway' })).toBeNull();
    act(() => { vi.advanceTimersByTime(5000); });
    fireEvent.click(screen.getByRole('button', { name: 'Continue anyway' }));
    expect(lastAnswer()).toMatchObject({ status: true, answers: { positioned: false, overridden: true } });
  });

  test('completes at once when eye tracking is off', () => {
    m.dataCollectionEnabled = false;
    renderCheck();
    expect(lastAnswer().status).toBe(true);
  });

  test('lets the participant continue when tracking failed', () => {
    recording.gazeTrackerState = 'error';
    recording.gazeTrackerError = 'model failed';
    renderCheck();
    expect(screen.getByText(/model failed/)).toBeTruthy();
    expect(lastAnswer()).toMatchObject({ status: true, answers: { error: 'model failed' } });
  });
});

describe('PositionCheck in full screen', () => {
  const api = document.documentElement as unknown as { requestFullscreen?: () => Promise<void> };

  beforeEach(() => { api.requestFullscreen = vi.fn(async () => undefined); });
  afterEach(() => { delete api.requestFullscreen; });

  const positionWell = () => act(() => {
    recording.gazeTracker.emit(at(0));
    recording.gazeTracker.emit(at(1100));
  });

  test('enters full screen together with turning on the camera', () => {
    recording.isWebcamCapturing = false;
    renderCheck();
    fireEvent.click(screen.getByRole('button', { name: 'Turn on camera' }));
    expect(recording.requestGazeFullscreen).toHaveBeenCalled();
    expect(recording.startWebcamCapture).toHaveBeenCalled();
  });

  test('waits for full screen before completing', () => {
    renderCheck();
    positionWell();
    expect(lastAnswer().status).toBe(false);
    expect(screen.getByText('Position confirmed. Enter full screen to continue.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Enter full screen' }));
    expect(recording.requestGazeFullscreen).toHaveBeenCalled();
  });

  test('completes in full screen', () => {
    recording.isFullscreen = true;
    renderCheck();
    positionWell();
    expect(lastAnswer()).toMatchObject({ status: true, answers: { fullscreen: true } });
  });

  test('continues without full screen when the browser refused it', () => {
    recording.gazeFullscreenRefused = true;
    renderCheck();
    positionWell();
    expect(lastAnswer()).toMatchObject({ status: true, answers: { fullscreen: false } });
    expect(screen.getByText(/did not switch to full screen/)).toBeTruthy();
  });

  test('does not ask for full screen when the study turns it off', () => {
    recording.isWebcamCapturing = false;
    renderCheck({ fullscreen: false });
    fireEvent.click(screen.getByRole('button', { name: 'Turn on camera' }));
    expect(recording.requestGazeFullscreen).not.toHaveBeenCalled();
  });
});
