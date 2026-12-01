import {
  describe, expect, test, vi,
} from 'vitest';
import { createGazeEngine } from '../createGazeEngine';
import { RealEyeEngine } from '../realeye/RealEyeEngine';
import { WebEyeTrackEngine } from '../webeyetrack/WebEyeTrackEngine';

vi.mock('../webeyetrack/WebEyeTrackEngine', () => ({
  WebEyeTrackEngine: vi.fn(class MockWebEyeTrackEngine {
    constructor(readonly modelUrl: string) {}
  }),
}));

vi.mock('../realeye/RealEyeEngine', () => ({
  RealEyeEngine: vi.fn(class MockRealEyeEngine {}),
}));

describe('createGazeEngine', () => {
  test('creates WebEyeTrack with an absolute model URL by default', () => {
    createGazeEngine();
    expect(WebEyeTrackEngine).toHaveBeenCalledWith(`${window.location.origin}/revisitAssets/webeyetrack/model.json`);
    expect(RealEyeEngine).not.toHaveBeenCalled();
  });

  test('creates RealEye when selected', () => {
    expect(createGazeEngine('realeye')).toBeInstanceOf(RealEyeEngine);
  });
});
