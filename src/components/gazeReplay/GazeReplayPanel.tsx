import { Box, Text } from '@mantine/core';
import { GazeTrace } from './GazeTrace';
import {
  gazeAt, useGazePoints, useGazeReplayRecording, useReplayTimeMs,
} from './useGazeReplay';

const PANEL_WIDTH = 320;

/** A floating view of the replayed task's gaze in the participant's viewport, for tasks without a screen recording. */
export function GazeReplayPanel() {
  const { recording, offsetMs } = useGazeReplayRecording();
  const timeMs = useReplayTimeMs();
  const points = useGazePoints(recording, offsetMs);
  if (!recording) return null;

  const [width, height] = recording.viewport;
  const { current, trail } = gazeAt(points, timeMs);
  return (
    <Box
      role="group"
      aria-label="Gaze replay"
      style={{
        position: 'fixed', left: 16, bottom: 80, zIndex: 1000, width: PANEL_WIDTH, background: 'white', border: '1px solid #ced4da', borderRadius: 4, padding: 6,
      }}
    >
      <Text size="xs" c="dimmed" mb={4}>
        {`Gaze · ${width} x ${height} viewport${recording.calibrated ? '' : ' · uncalibrated'}`}
      </Text>
      <Box pos="relative" style={{ width: '100%', aspectRatio: `${width} / ${height}`, background: '#f1f3f5' }}>
        <GazeTrace viewport={recording.viewport} all={points.map((p) => p.point)} trail={trail} current={current} />
      </Box>
    </Box>
  );
}
