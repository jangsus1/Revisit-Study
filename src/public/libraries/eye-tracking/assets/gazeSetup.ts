import type { ParticipantData } from '../../../../parser/types';

export type Point = [number, number];

/** Screen geometry measured by the virtual-chinrest library. */
export interface ScreenGeometry {
  pxPerMm: number;
  distanceMm: number;
}

/** The latest card-size and blindspot-distance results among the participant's answers, if both exist. */
export function findScreenGeometry(answers: ParticipantData['answers'] | undefined): ScreenGeometry | null {
  let pxPerMm: number | null = null;
  let distanceMm: number | null = null;
  Object.values(answers ?? {})
    .filter((a) => a.endTime > 0)
    .sort((a, b) => a.endTime - b.endTime)
    .forEach(({ answer }) => {
      const px = Number(answer?.pixelsPerMM);
      const distance = Number(answer?.['dist-calibration-MM']);
      if (px > 0) pxPerMm = px;
      if (distance > 0) distanceMm = distance;
    });
  return pxPerMm && distanceMm ? { pxPerMm, distanceMm } : null;
}

/** Visual angle in degrees of a distance on the screen, centred on the line of sight. */
export function pxToDeg(px: number, { pxPerMm, distanceMm }: ScreenGeometry): number {
  return (2 * Math.atan(px / pxPerMm / 2 / distanceMm) * 180) / Math.PI;
}

/** A `size` x `size` grid of points spanning the viewport between `margin` and 1 - `margin`. */
export function gridPoints(size: number, width: number, height: number, margin = 0.1): Point[] {
  const steps = Array.from({ length: size }, (_, i) => (size === 1 ? 0.5 : margin + ((1 - 2 * margin) * i) / (size - 1)));
  return steps.flatMap((fy) => steps.map((fx): Point => [fx * width, fy * height]));
}

/** Validation targets between the calibration points: the centre, then the four quadrants. */
export function validationPoints(count: number, width: number, height: number): Point[] {
  const layout: Point[] = [[0.5, 0.5], [0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7], [0.5, 0.25], [0.5, 0.75], [0.25, 0.5], [0.75, 0.5]];
  return layout.slice(0, Math.max(1, Math.min(count, layout.length))).map(([fx, fy]) => [fx * width, fy * height]);
}

export interface ValidationPoint {
  target: Point;
  /** Mean gaze over the collection window; null without usable samples. */
  gaze: Point | null;
  errorPx: number | null;
  samples: number;
}

export function summarizePoint(target: Point, gaze: Point[]): ValidationPoint {
  if (gaze.length === 0) {
    return {
      target, gaze: null, errorPx: null, samples: 0,
    };
  }
  const mean: Point = [
    gaze.reduce((s, p) => s + p[0], 0) / gaze.length,
    gaze.reduce((s, p) => s + p[1], 0) / gaze.length,
  ];
  return {
    target, gaze: mean, errorPx: Math.hypot(mean[0] - target[0], mean[1] - target[1]), samples: gaze.length,
  };
}

/** Mean error over the points with usable samples; null when none has any. */
export function meanError(points: ValidationPoint[]): number | null {
  const errors = points.map((p) => p.errorPx).filter((e): e is number => e !== null);
  return errors.length ? errors.reduce((s, e) => s + e, 0) / errors.length : null;
}

export function shuffle<T>(items: T[], random = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
