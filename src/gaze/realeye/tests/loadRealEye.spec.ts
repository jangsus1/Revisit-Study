import {
  afterEach, describe, expect, test, vi,
} from 'vitest';
import { loadRealEye } from '../loadRealEye';

const script = () => document.head.querySelector('script[type="module"]') as HTMLScriptElement | null;

afterEach(() => {
  document.head.innerHTML = '';
  vi.useRealTimers();
});

// A failed load is not cached, so each test below starts a new load; the successful one runs last.
describe('loadRealEye', () => {
  test('rejects when the script fails and removes it', async () => {
    const loaded = loadRealEye();
    script()?.dispatchEvent(new Event('error'));
    await expect(loaded).rejects.toThrow('Could not load RealEye');
    expect(script()).toBeNull();
  });

  test('times out', async () => {
    vi.useFakeTimers();
    const loaded = loadRealEye(1000);
    vi.advanceTimersByTime(1000);
    await expect(loaded).rejects.toThrow('Timed out');
  });

  test('imports the pinned package in a module script and resolves with its exports', async () => {
    const loaded = loadRealEye();
    expect(script()?.textContent).toContain("from 'https://cdn.jsdelivr.net/npm/@realeye-io/webcam-eyetracker-light-open@1.1.0/+esm'");
    expect(loadRealEye()).toBe(loaded);

    const modules = { WebcamETLight: class {}, features: {} };
    window.dispatchEvent(new CustomEvent('revisit-realeye-loaded', { detail: modules }));
    await expect(loaded).resolves.toBe(modules);
    expect(loadRealEye()).toBe(loaded);
  });
});
