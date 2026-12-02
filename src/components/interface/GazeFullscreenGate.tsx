import {
  Button, Portal, Stack, Text, Title,
} from '@mantine/core';
import { useRecordingContext } from '../../store/hooks/useRecording';

/** Blocks the study while gaze is tracked and the participant has left the full screen the study asked for. */
export function GazeFullscreenGate() {
  const { gazeFullscreenBlocked, requestGazeFullscreen } = useRecordingContext();
  if (!gazeFullscreenBlocked) return null;
  return (
    <Portal>
      <Stack
        role="alertdialog"
        aria-label="Return to full screen"
        align="center"
        justify="center"
        style={{
          position: 'fixed', inset: 0, zIndex: 10001, background: '#fff', padding: 24, textAlign: 'center',
        }}
      >
        <Title order={3}>Please return to full screen</Title>
        <Text maw={480}>Eye tracking needs the study to stay in full screen. The study continues where you left off.</Text>
        <Button onClick={() => { requestGazeFullscreen(); }}>Return to full screen</Button>
      </Stack>
    </Portal>
  );
}
