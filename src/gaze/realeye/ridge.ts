/**
 * Ridge regression in dual form, w = X' (X X' + lambda I)^-1 y, for wide feature matrices (rows << features).
 * Same weights as the primal solution, but O(n^2 p) instead of O(n p^2 + p^3), and both screen axes share one
 * Cholesky factorization.
 */

function gram(x: Float32Array[]): Float64Array {
  const n = x.length;
  const p = x[0].length;
  const g = new Float64Array(n * n);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j <= i; j += 1) {
      let s = 0;
      for (let k = 0; k < p; k += 1) s += x[i][k] * x[j][k];
      g[i * n + j] = s;
      g[j * n + i] = s;
    }
  }
  return g;
}

/** In-place lower Cholesky factor of a row-major n x n matrix. */
function cholesky(a: Float64Array, n: number): void {
  for (let j = 0; j < n; j += 1) {
    let s = a[j * n + j];
    for (let k = 0; k < j; k += 1) s -= a[j * n + k] * a[j * n + k];
    if (!(s > 0)) throw new Error('Matrix is not positive definite');
    const d = Math.sqrt(s);
    a[j * n + j] = d;
    for (let i = j + 1; i < n; i += 1) {
      let t = a[i * n + j];
      for (let k = 0; k < j; k += 1) t -= a[i * n + k] * a[j * n + k];
      a[i * n + j] = t / d;
    }
  }
}

function choleskySolve(l: Float64Array, n: number, b: ArrayLike<number>): Float64Array {
  const y = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    let s = b[i];
    for (let k = 0; k < i; k += 1) s -= l[i * n + k] * y[k];
    y[i] = s / l[i * n + i];
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i -= 1) {
    let s = y[i];
    for (let k = i + 1; k < n; k += 1) s -= l[k * n + i] * x[k];
    x[i] = s / l[i * n + i];
  }
  return x;
}

function primalWeights(x: Float32Array[], alpha: Float64Array): Float64Array {
  const w = new Float64Array(x[0].length);
  x.forEach((row, i) => {
    for (let k = 0; k < row.length; k += 1) w[k] += alpha[i] * row[k];
  });
  return w;
}

export function dot(w: Float64Array, x: ArrayLike<number>): number {
  let s = 0;
  for (let k = 0; k < w.length; k += 1) s += w[k] * x[k];
  return s;
}

/** One weight vector per target column. */
export function ridge(x: Float32Array[], targets: number[][], lambda: number): Float64Array[] {
  const n = x.length;
  const g = gram(x);
  for (let i = 0; i < n; i += 1) g[i * n + i] += lambda;
  cholesky(g, n);
  return targets.map((y) => primalWeights(x, choleskySolve(g, n, y)));
}

function lowerInverse(l: Float64Array, n: number): Float64Array {
  const m = new Float64Array(n * n);
  for (let j = 0; j < n; j += 1) {
    m[j * n + j] = 1 / l[j * n + j];
    for (let i = j + 1; i < n; i += 1) {
      let s = 0;
      for (let k = j; k < i; k += 1) s += l[i * n + k] * m[k * n + j];
      m[i * n + j] = -s / l[i * n + i];
    }
  }
  return m;
}

/** Solves the small dense system b x = rhs for each right-hand side (Gaussian elimination, partial pivoting). */
function solveSmall(b: Float64Array, m: number, rhs: Float64Array[]): Float64Array[] {
  const a = b.slice();
  const r = rhs.map((v) => v.slice());
  for (let c = 0; c < m; c += 1) {
    let pivot = c;
    for (let i = c + 1; i < m; i += 1) if (Math.abs(a[i * m + c]) > Math.abs(a[pivot * m + c])) pivot = i;
    if (pivot !== c) {
      for (let k = 0; k < m; k += 1) [a[c * m + k], a[pivot * m + k]] = [a[pivot * m + k], a[c * m + k]];
      r.forEach((v) => { [v[c], v[pivot]] = [v[pivot], v[c]]; });
    }
    for (let i = c + 1; i < m; i += 1) {
      const f = a[i * m + c] / a[c * m + c];
      if (f !== 0) {
        for (let k = c; k < m; k += 1) a[i * m + k] -= f * a[c * m + k];
        r.forEach((v) => { v[i] -= f * v[c]; });
      }
    }
  }
  return r.map((v) => {
    const out = new Float64Array(m);
    for (let i = m - 1; i >= 0; i -= 1) {
      let s = v[i];
      for (let k = i + 1; k < m; k += 1) s -= a[i * m + k] * out[k];
      out[i] = s / a[i * m + i];
    }
    return out;
  });
}

export interface RidgeCV {
  weights: Float64Array[];
  lambda: number;
}

/**
 * Ridge with lambda chosen by leave-one-group-out cross-validation; `groups[i]` is the group (calibration point)
 * of row i. Held-out residuals of a group come from one factorization per lambda:
 * y_g - yhat_g = [(G + lambda I)^-1]_gg^-1 alpha_g, with alpha = (G + lambda I)^-1 y.
 */
export function ridgeCV(x: Float32Array[], targets: number[][], groups: number[], lambdas: number[]): RidgeCV {
  const n = x.length;
  const g0 = gram(x);
  const byGroup = new Map<number, number[]>();
  groups.forEach((g, i) => byGroup.set(g, [...(byGroup.get(g) ?? []), i]));

  let best: { lambda: number; error: number; alphas: Float64Array[] } | null = null;
  lambdas.forEach((lambda) => {
    const l = g0.slice();
    for (let i = 0; i < n; i += 1) l[i * n + i] += lambda;
    try {
      cholesky(l, n);
    } catch {
      return;
    }
    const alphas = targets.map((y) => choleskySolve(l, n, y));
    const inv = lowerInverse(l, n);
    let sum = 0;
    byGroup.forEach((rows) => {
      const m = rows.length;
      const b = new Float64Array(m * m);
      rows.forEach((ia, a) => rows.slice(0, a + 1).forEach((ib, c) => {
        let s = 0;
        for (let k = Math.max(ia, ib); k < n; k += 1) s += inv[k * n + ia] * inv[k * n + ib];
        b[a * m + c] = s;
        b[c * m + a] = s;
      }));
      const residuals = solveSmall(b, m, alphas.map((alpha) => Float64Array.from(rows, (i) => alpha[i])));
      for (let a = 0; a < m; a += 1) sum += Math.hypot(...residuals.map((res) => res[a]));
    });
    const error = sum / n;
    if (Number.isFinite(error) && (!best || error < best.error)) best = { lambda, error, alphas };
  });

  const chosen = best as { lambda: number; alphas: Float64Array[] } | null;
  if (!chosen) {
    const lambda = Math.max(...lambdas);
    return { weights: ridge(x, targets, lambda), lambda };
  }
  return { weights: chosen.alphas.map((alpha) => primalWeights(x, alpha)), lambda: chosen.lambda };
}
