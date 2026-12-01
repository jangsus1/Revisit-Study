import { MantineProvider } from '@mantine/core';
import { StrictMode } from 'react';
import {
  act, cleanup, fireEvent, render, screen,
} from '@testing-library/react';
import {
  afterEach, beforeEach, describe, expect, test, vi,
} from 'vitest';
import GazeCalibration from '../GazeCalibration';
import type { GazeCalibrationParams } from '../GazeCalibration';
import { fakeRecording, gazeSample, stubMatchMedia } from './fakeRecording';
import type { ParticipantData } from '../../../../../parser/types';

const m = vi.hoisted(() => ({
  recording: null as unknown,
  dataCollectionEnabled: true,
  isAnalysis: false,
}));

vi.mock('../../../../../store/hooks/useRecording', () => ({ useRecordingContext: () => m.recording }));
vi.mock('../../../../../store/hooks/useIsAnalysis', () => ({ useIsAnalysis: () => m.isAnalysis }));
vi.mock('../../../../../store/store', () => ({
  useStoreSelector: (selector: (s: unknown) => unknown) => selector({ modes: { dataCollectionEnabled: m.dataCollectionEnabled } }),
}));

let recording: ReturnType<typeof fakeRecording>;
const setAnswer = vi.fn();

function renderCalibration(parameters: GazeCalibrationParams, answers: ParticipantData['answers'] = {}) {
  return render(
    <StrictMode>
      <MantineProvider>
        <GazeCalibration
          parameters={{
            grid: 2, validationPoints: 2, dotDurationMs: 1000, ...parameters,
          }}
          setAnswer={setAnswer}
          answers={answers}
          globalVariables={{}}
          registerGlobalStoreUpdater={vi.fn() as never}
          useTrrack={vi.fn() as never}
        />
      </MantineProvider>
    </StrictMode>,
  );
}

const lastAnswer = () => setAnswer.mock.calls.at(-1)?.[0] as { status: boolean; answers: Record<string, unknown> };

/** Runs the dots, feeding each validation dot gaze `offset` px from its target (or none when null). */
async function runDots(calibrationDots: number, validationDots: number, offset: [number, number] | null) {
  await act(async () => { await vi.advanceTimersByTimeAsync(1000 * calibrationDots); });
  const tracker = recording.gazeTracker;
  for (let i = 0; i < validationDots; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    const dot = screen.getByTestId('gaze-dot');
    const x = parseFloat(dot.style.left) + 11;
    const y = parseFloat(dot.style.top) + 11;
    if (offset) act(() => { tracker.emit(gazeSample(0, x + offset[0], y + offset[1])); });
    // eslint-disable-next-line no-await-in-loop
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
  }
}

beforeEach(() => {
  stubMatchMedia();
  vi.useFakeTimers();
  recording = fakeRecording();
  m.recording = recording;
  m.dataCollectionEnabled = true;
  m.isAnalysis = false;
  setAnswer.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('GazeCalibration', () => {
  test('calibrates, validates, and accepts an accurate result', async () => {
    renderCalibration({});
    expect(lastAnswer().status).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await runDots(4, 2, [3, 4]);

    expect(recording.gazeTracker.resetCalibration).toHaveBeenCalled();
    expect(recording.gazeTracker.startCalibrationPoint).toHaveBeenCalledTimes(4);
    expect(recording.gazeTracker.fit).toHaveBeenCalledTimes(1);
    expect(recording.gazeTracker.listenerCount()).toBe(0);
    expect(screen.getByText('Average error: 5 px.')).toBeTruthy();
    expect(lastAnswer()).toMatchObject({
      status: true,
      answers: {
        accepted: true, attempts: 1, meanErrorPx: 5, meanErrorDeg: null, calibrationFrames: '[10,10,10,10]',
      },
    });
    expect(screen.queryByTestId('gaze-dot-overlay')).toBeNull();
  });

  test('judges accuracy in degrees when the virtual chinrest measured the screen', async () => {
    const answers = {
      card: { endTime: 1, answer: { pixelsPerMM: 1 } },
      distance: { endTime: 2, answer: { 'dist-calibration-MM': 100 } },
    } as unknown as ParticipantData['answers'];
    renderCalibration({ maxErrorDeg: 1 }, answers);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await runDots(4, 2, [3, 4]);

    // 5 px at 1 px/mm and 100 mm is about 2.9 degrees
    expect(lastAnswer()).toMatchObject({ status: false, answers: { accepted: false, meanErrorDeg: 2.86 } });
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  test('lets the participant continue after the last failed attempt', async () => {
    renderCalibration({ maxAttempts: 2 });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await runDots(4, 2, null);
    expect(screen.getByText('Your eyes could not be found during the check.')).toBeTruthy();
    expect(lastAnswer().status).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await runDots(4, 2, null);
    expect(lastAnswer()).toMatchObject({ status: true, answers: { accepted: false, attempts: 2, meanErrorPx: null } });
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  test('checks accuracy without recalibrating', async () => {
    renderCalibration({ calibrate: false, maxAttempts: 5 });
    expect(screen.getByText('Eye-tracking accuracy check')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await runDots(0, 2, null);
    expect(recording.gazeTracker.resetCalibration).not.toHaveBeenCalled();
    expect(recording.gazeTracker.fit).not.toHaveBeenCalled();
    expect(lastAnswer().status).toBe(true);
  });

  test('records a failed attempt', async () => {
    recording.gazeTracker.fit.mockRejectedValueOnce(new Error('fit failed'));
    renderCalibration({});
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(screen.getByText('Calibration did not work this time.')).toBeTruthy();
    expect(lastAnswer().answers).toMatchObject({ error: 'fit failed', attempts: 1 });
  });

  test('waits for tracking to start', () => {
    recording.gazeTrackerState = 'starting';
    renderCalibration({});
    expect(screen.getByRole('button', { name: 'Start' }).hasAttribute('disabled')).toBe(true);
  });

  test('completes at once when eye tracking is off', () => {
    m.dataCollectionEnabled = false;
    renderCalibration({});
    expect(screen.getByText(/Eye tracking is off/)).toBeTruthy();
    expect(lastAnswer().status).toBe(true);
  });

  test('lets the participant continue when tracking failed', () => {
    recording.gazeTrackerState = 'error';
    recording.gazeTrackerError = 'no WebGL';
    renderCalibration({});
    expect(screen.getByText(/no WebGL/)).toBeTruthy();
    expect(lastAnswer()).toMatchObject({ status: true, answers: { error: 'no WebGL' } });
  });

  test('does not answer during analysis', () => {
    m.isAnalysis = true;
    renderCalibration({});
    expect(setAnswer).not.toHaveBeenCalled();
  });
});
