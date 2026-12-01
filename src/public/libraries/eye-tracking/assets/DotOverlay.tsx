import { Portal, Text } from '@mantine/core';
import type { Point } from './gazeSetup';

const DOT_SIZE = 22;

/** A blank full-window layer showing one calibration dot or a message. */
export function DotOverlay({ dot, message }: { dot: Point | null; message: string | null }) {
  return (
    <Portal>
      <div
        data-testid="gaze-dot-overlay"
        style={{
          position: 'fixed', inset: 0, zIndex: 10000, background: '#fff', cursor: 'none',
        }}
      >
        {dot && (
          <div
            data-testid="gaze-dot"
            style={{
              position: 'absolute',
              left: dot[0] - DOT_SIZE / 2,
              top: dot[1] - DOT_SIZE / 2,
              width: DOT_SIZE,
              height: DOT_SIZE,
              borderRadius: '50%',
              background: '#e03131',
              boxShadow: 'inset 0 0 0 8px #e03131, inset 0 0 0 11px #000',
            }}
          />
        )}
        {message && (
          <Text
            size="lg"
            style={{
              position: 'absolute', top: '50%', width: '100%', textAlign: 'center', transform: 'translateY(-50%)',
            }}
          >
            {message}
          </Text>
        )}
      </div>
    </Portal>
  );
}
