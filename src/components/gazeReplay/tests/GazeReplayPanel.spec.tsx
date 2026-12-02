import { MantineProvider } from '@mantine/core';
import { cleanup, render, screen } from '@testing-library/react';
import {
  afterEach, beforeEach, describe, expect, test, vi,
} from 'vitest';
import { GazeReplayPanel } from '../GazeReplayPanel';
import { GAZE_RECORDING_COLUMNS } from '../../../store/types';
import type { GazeRecording } from '../../../store/types';

const m = vi.hoisted(() => ({ recording: null as GazeRecording | null, timeMs: 0 }));

vi.mock('../useGazeReplay', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../useGazeReplay')>()),
  useGazeReplayRecording: () => ({ recording: m.recording, offsetMs: 100 }),
  useReplayTimeMs: () => m.timeMs,
}));

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    }),
  });
  m.recording = null;
  m.timeMs = 0;
});

afterEach(cleanup);

const renderPanel = () => render(<MantineProvider><GazeReplayPanel /></MantineProvider>);

describe('GazeReplayPanel', () => {
  test('renders nothing for a task without gaze', () => {
    renderPanel();
    expect(screen.queryByRole('group', { name: 'Gaze replay' })).toBeNull();
  });

  test('shows the scanpath and the gaze at the replay time', () => {
    m.recording = {
      engine: 'webeyetrack',
      calibrated: false,
      viewport: [1280, 720],
      resizes: [],
      startedAt: 0,
      columns: GAZE_RECORDING_COLUMNS,
      samples: [[0, 100, 200, 0, 0, 1, 1, 0, 0, 60], [500, 300, 400, 0, 0, 1, 1, 0, 0, 60]],
    };
    m.timeMs = 300;
    renderPanel();

    expect(screen.getByText('Gaze · 1280 x 720 viewport · uncalibrated')).toBeTruthy();
    expect(screen.getByTestId('gaze-trace').getAttribute('viewBox')).toBe('0 0 1280 720');
    const current = screen.getByTestId('gaze-current');
    expect([current.getAttribute('cx'), current.getAttribute('cy')]).toEqual(['100', '200']);
  });
});
