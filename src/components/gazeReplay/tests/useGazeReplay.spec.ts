import { renderHook } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { gazeAt, useGazePoints } from '../useGazeReplay';
import { GAZE_RECORDING_COLUMNS } from '../../../store/types';

const recording = {
  engine: 'webeyetrack' as const,
  calibrated: true,
  viewport: [1000, 500] as [number, number],
  resizes: [],
  startedAt: 0,
  columns: GAZE_RECORDING_COLUMNS,
  samples: [[0, 10, 20, 0, 0, 1, 1, 0, 0, 60], [100, null, null, null, null, 0, 0, null, null, null], [200, 30, 40, 0, 0, 1, 1, 0, 0, 60]],
};

describe('useGazePoints', () => {
  test('keeps samples with gaze and shifts them to task time', () => {
    const { result } = renderHook(() => useGazePoints(recording, 50));
    expect(result.current).toEqual([{ t: 50, point: [10, 20] }, { t: 250, point: [30, 40] }]);
  });

  test('is empty without a recording', () => {
    const { result } = renderHook(() => useGazePoints(null, 0));
    expect(result.current).toEqual([]);
  });
});

describe('gazeAt', () => {
  const points = [{ t: 0, point: [0, 0] as [number, number] }, { t: 500, point: [1, 1] as [number, number] }, { t: 1500, point: [2, 2] as [number, number] }];

  test('returns the latest point and the trail before it', () => {
    expect(gazeAt(points, 1000)).toEqual({ current: [1, 1], trail: [[0, 0], [1, 1]] });
    expect(gazeAt(points, 1600, 1000)).toEqual({ current: [2, 2], trail: [[2, 2]] });
  });

  test('has no point before the first sample or after a long gap', () => {
    expect(gazeAt(points, -10)).toEqual({ current: null, trail: [] });
    expect(gazeAt(points, 4000)).toEqual({ current: null, trail: [] });
  });
});
