import {
  afterEach, describe, expect, test, vi,
} from 'vitest';
import {
  canFullscreen, enterFullscreen, isFullscreen, onFullscreenChange,
} from '../fullscreen';

const root = document.documentElement;
const api = root as unknown as { requestFullscreen?: () => Promise<void> };

function setFullscreenElement(element: Element | null) {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: element });
}

afterEach(() => {
  delete api.requestFullscreen;
  setFullscreenElement(null);
});

describe('fullscreen', () => {
  test('is unavailable without the full screen API', async () => {
    delete api.requestFullscreen;
    expect(canFullscreen()).toBe(false);
    await expect(enterFullscreen()).resolves.toBe(false);
  });

  test('enters full screen', async () => {
    api.requestFullscreen = vi.fn(async () => { setFullscreenElement(root); });
    await expect(enterFullscreen()).resolves.toBe(true);
    expect(isFullscreen()).toBe(true);
    await enterFullscreen();
    expect(api.requestFullscreen).toHaveBeenCalledTimes(1);
  });

  test('reports a refused request', async () => {
    api.requestFullscreen = vi.fn(async () => { throw new Error('denied'); });
    await expect(enterFullscreen()).resolves.toBe(false);
  });

  test('notifies about changes until unsubscribed', () => {
    const listener = vi.fn();
    const unsubscribe = onFullscreenChange(listener);
    document.dispatchEvent(new Event('fullscreenchange'));
    unsubscribe();
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
