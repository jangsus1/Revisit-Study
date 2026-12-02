import { expect, test, type Page } from '@playwright/test';
import {
  advanceStudyStep, nextClick, resetClientStudyState, waitForStudyEndMessage,
} from './utils';

test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

/** The keys and contents of the stored gaze recordings of a study. */
async function readGazeRecordings(page: Page, studyId: string) {
  return page.evaluate(async (prefix) => new Promise<{ key: string; recording: { columns: string[]; samples: unknown[][]; calibrated: boolean; resizes: unknown[] } }[]>((resolve) => {
    const open = indexedDB.open('revisit');
    open.onsuccess = () => {
      const store = open.result.transaction('keyvaluepairs', 'readonly').objectStore('keyvaluepairs');
      const keysRequest = store.getAllKeys();
      keysRequest.onsuccess = async () => {
        const keys = keysRequest.result.map(String).filter((key) => key.startsWith(prefix));
        const recordings = await Promise.all(keys.map((key) => new Promise<{ key: string; recording: never }>((done) => {
          const get = store.get(key);
          get.onsuccess = async () => done({ key, recording: JSON.parse(await (get.result as Blob).text()) });
        })));
        resolve(recordings);
      };
    };
  }), `dev-${studyId}/gazeRecording/`);
}

test('eye-tracking setup runs and gaze is recorded per component', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can provide a fake camera');
  test.setTimeout(120000);

  await resetClientStudyState(page);
  await page.goto('/test-eye-tracking');

  await page.getByRole('button', { name: 'Turn on camera' }).click();
  await expect(page.getByTestId('gaze-camera-preview')).toBeVisible({ timeout: 60000 });
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await page.getByRole('button', { name: 'Continue anyway' }).click();
  await advanceStudyStep(page);

  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByTestId('gaze-dot')).toBeVisible({ timeout: 30000 });
  await expect(page.getByText('Your eyes could not be found during the check.')).toBeVisible({ timeout: 60000 });
  await advanceStudyStep(page);

  await expect(page.getByText('Tracking gaze')).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => document.exitFullscreen());
  const gate = page.getByRole('alertdialog', { name: 'Return to full screen' });
  await expect(gate).toBeVisible();
  await page.getByRole('button', { name: 'Return to full screen' }).click();
  await expect(gate).toBeHidden();
  await page.waitForTimeout(2000);
  await nextClick(page);
  await waitForStudyEndMessage(page);

  await expect.poll(async () => (await readGazeRecordings(page, 'test-eye-tracking')).length, { timeout: 15000 }).toBe(1);
  const [{ key, recording }] = await readGazeRecordings(page, 'test-eye-tracking');
  expect(Array.isArray(recording.resizes)).toBe(true);
  expect(key).toMatch(/_recorded_2$/);
  expect(recording.calibrated).toBe(false);
  expect(recording.columns).toEqual(['t', 'x', 'y', 'rawX', 'rawY', 'face', 'eyesOpen', 'faceX', 'faceY', 'faceZ']);
  expect(recording.samples.length).toBeGreaterThan(0);
  expect(recording.samples.every((row) => row[5] === 0 && row[1] === null)).toBe(true);
});
