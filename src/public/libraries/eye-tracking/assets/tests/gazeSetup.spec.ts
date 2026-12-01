import { describe, expect, test } from 'vitest';
import {
  findScreenGeometry, gridPoints, meanError, pxToDeg, shuffle, summarizePoint, validationPoints,
} from '../gazeSetup';
import type { ParticipantData } from '../../../../../parser/types';

const answer = (endTime: number, values: Record<string, unknown>) => ({ endTime, answer: values });

describe('findScreenGeometry', () => {
  test('uses the latest card-size and blindspot-distance results', () => {
    const answers = {
      card_1: answer(10, { pixelsPerMM: 3 }),
      distance_2: answer(20, { 'dist-calibration-MM': 500 }),
      card_3: answer(30, { pixelsPerMM: 4 }),
    } as unknown as ParticipantData['answers'];
    expect(findScreenGeometry(answers)).toEqual({ pxPerMm: 4, distanceMm: 500 });
  });

  test('is null when either measurement is missing or unfinished', () => {
    expect(findScreenGeometry(undefined)).toBeNull();
    expect(findScreenGeometry({ card_1: answer(10, { pixelsPerMM: 3 }) } as unknown as ParticipantData['answers'])).toBeNull();
    expect(findScreenGeometry({
      card_1: answer(10, { pixelsPerMM: 3 }), distance_2: answer(-1, { 'dist-calibration-MM': 500 }),
    } as unknown as ParticipantData['answers'])).toBeNull();
  });
});

describe('pxToDeg', () => {
  test('converts an on-screen distance to visual angle', () => {
    // 4 px/mm, 500 mm away: 34.9 mm subtends 4 degrees
    expect(pxToDeg(4 * 34.92, { pxPerMm: 4, distanceMm: 500 })).toBeCloseTo(4, 2);
  });
});

describe('point layouts', () => {
  test('spreads a grid between the margins', () => {
    expect(gridPoints(3, 1000, 500)).toEqual([
      [100, 50], [500, 50], [900, 50],
      [100, 250], [500, 250], [900, 250],
      [100, 450], [500, 450], [900, 450],
    ]);
    expect(gridPoints(1, 1000, 500)).toEqual([[500, 250]]);
  });

  test('starts validation at the centre and clamps the count', () => {
    expect(validationPoints(2, 1000, 500)).toEqual([[500, 250], [300, 150]]);
    expect(validationPoints(0, 1000, 500)).toHaveLength(1);
    expect(validationPoints(50, 1000, 500)).toHaveLength(9);
  });

  test('shuffles without losing points', () => {
    const points = gridPoints(3, 100, 100);
    const shuffled = shuffle(points, () => 0);
    expect(shuffled).not.toEqual(points);
    expect([...shuffled].sort()).toEqual([...points].sort());
  });
});

describe('validation summary', () => {
  test('measures the error of the mean gaze', () => {
    const point = summarizePoint([100, 100], [[103, 104], [97, 104]]);
    expect(point).toEqual({
      target: [100, 100], gaze: [100, 104], errorPx: 4, samples: 2,
    });
  });

  test('averages only the points with samples', () => {
    const points = [summarizePoint([0, 0], [[3, 4]]), summarizePoint([0, 0], []), summarizePoint([0, 0], [[0, 10]])];
    expect(meanError(points)).toBe(7.5);
    expect(meanError([summarizePoint([0, 0], [])])).toBeNull();
  });
});
