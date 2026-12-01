import type { GazePoint } from './useGazeReplay';

/** Gaze drawn in the participant's viewport coordinates, stretched to fill its container. */
export function GazeTrace({
  viewport, all, trail, current,
}: {
  viewport: [number, number];
  all?: GazePoint[];
  trail: GazePoint[];
  current: GazePoint | null;
}) {
  const [width, height] = viewport;
  const r = Math.max(width, height) * 0.012;
  return (
    <svg
      data-testid="gaze-trace"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      style={{
        position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', overflow: 'visible',
      }}
    >
      {all?.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={r * 0.4} fill="#1c7ed6" opacity={0.15} />
      ))}
      {trail.length > 1 && (
        <polyline points={trail.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke="#e03131" strokeWidth={r * 0.35} opacity={0.6} />
      )}
      {current && (
        <circle data-testid="gaze-current" cx={current[0]} cy={current[1]} r={r} fill="#e03131" fillOpacity={0.5} stroke="#e03131" strokeWidth={r * 0.2} />
      )}
    </svg>
  );
}
