import { MantineProvider } from '@mantine/core';
import {
  cleanup, fireEvent, render, screen,
} from '@testing-library/react';
import {
  afterEach, beforeEach, describe, expect, test, vi,
} from 'vitest';
import { GazeFullscreenGate } from '../GazeFullscreenGate';

const m = vi.hoisted(() => ({ blocked: false, request: vi.fn() }));

vi.mock('../../../store/hooks/useRecording', () => ({
  useRecordingContext: () => ({ gazeFullscreenBlocked: m.blocked, requestGazeFullscreen: m.request }),
}));

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    }),
  });
  m.blocked = false;
  m.request.mockClear();
});

afterEach(cleanup);

describe('GazeFullscreenGate', () => {
  test('renders nothing while full screen is kept', () => {
    render(<MantineProvider><GazeFullscreenGate /></MantineProvider>);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  test('blocks the study and returns to full screen on request', () => {
    m.blocked = true;
    render(<MantineProvider><GazeFullscreenGate /></MantineProvider>);
    expect(screen.getByRole('alertdialog', { name: 'Return to full screen' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Return to full screen' }));
    expect(m.request).toHaveBeenCalled();
  });
});
