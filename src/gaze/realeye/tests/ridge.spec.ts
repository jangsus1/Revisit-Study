import { Matrix, solve } from 'ml-matrix';
import { describe, expect, test } from 'vitest';
import { dot, ridge, ridgeCV } from '../ridge';

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296 - 0.5;
  };
}

const r = random(3);
const P = 30;
const map = Array.from({ length: P }, () => [r(), r(), r()]);
const features = (x: number, y: number, noise = 0.01) => Float32Array.from(map.map(([a, b, c]) => a * x + b * y + c + noise * r()));

describe('ridge', () => {
  test('matches the primal solution (X\'X + lambda I) w = X\'y', () => {
    const x = Array.from({ length: 12 }, () => features(r(), r()));
    const y = x.map(() => r());
    const lambda = 0.1;
    const [w] = ridge(x, [y], lambda);
    const xm = new Matrix(x.map((row) => Array.from(row)));
    const primal = solve(xm.transpose().mmul(xm).add(Matrix.eye(P).mul(lambda)), xm.transpose().mmul(Matrix.columnVector(y))).to1DArray();
    primal.forEach((v, i) => expect(w[i]).toBeCloseTo(v, 6));
  });

  test('rejects a negative lambda that breaks positive definiteness', () => {
    const x = [features(0, 0), features(0, 0)];
    expect(() => ridge(x, [[0, 0]], -1e6)).toThrow('positive definite');
  });
});

describe('ridgeCV', () => {
  const targets = [-0.4, 0, 0.4].flatMap((y) => [-0.4, 0, 0.4].map((x) => [x, y]));
  const rows = targets.flatMap(([x, y]) => [features(x, y), features(x, y)]);
  const groups = targets.flatMap((_, i) => [i, i]);
  const xs = targets.flatMap(([x]) => [x, x]);
  const ys = targets.flatMap(([, y]) => [y, y]);

  test('predicts held-out gaze with the chosen lambda', () => {
    const { weights, lambda } = ridgeCV(rows, [xs, ys], groups, [1e-6, 1e-3, 1, 1000]);
    expect(lambda).toBeLessThan(1000);
    const f = features(0.2, -0.1);
    expect(dot(weights[0], f)).toBeCloseTo(0.2, 1);
    expect(dot(weights[1], f)).toBeCloseTo(-0.1, 1);
  });

  test('falls back to the strongest lambda when no candidate can be factorized', () => {
    const result = ridgeCV(rows, [xs, ys], groups, [-1e9, 5]);
    expect(result.lambda).toBe(5);
  });
});
