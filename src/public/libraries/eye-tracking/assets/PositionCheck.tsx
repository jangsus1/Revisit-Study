import {
  Alert, Badge, Button, Stack, Text, Title,
} from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { useRecordingContext } from '../../../../store/hooks/useRecording';
import { useIsAnalysis } from '../../../../store/hooks/useIsAnalysis';
import { useStoreSelector } from '../../../../store/store';
import type { StimulusParams } from '../../../../store/types';
import { canFullscreen } from '../../../../gaze/fullscreen';

export interface PositionCheckParams {
  /** Enter full screen and keep the participant there while gaze is tracked. */
  fullscreen?: boolean;
  /** Accepted face distance from the camera, as estimated by the gaze engine. */
  minDistanceCm?: number;
  maxDistanceCm?: number;
  /** How long the position must stay good before the page completes. */
  holdMs?: number;
  /** When "Continue anyway" appears, counted from the start of tracking. */
  overrideAfterMs?: number;
}

export type PositionStatus = 'noFace' | 'eyesClosed' | 'tooClose' | 'tooFar' | 'good';

const STATUS_TEXT: Record<PositionStatus, string> = {
  noFace: 'We cannot see your face. Face the camera in good light.',
  eyesClosed: 'Keep your eyes open and look at the screen.',
  tooClose: 'Move a little further from the screen.',
  tooFar: 'Move a little closer to the screen.',
  good: 'Good. Hold this position.',
};

export function positionStatus(
  sample: { face: boolean; eyesOpen: boolean; faceOrigin: [number, number, number] | null },
  minDistanceCm: number,
  maxDistanceCm: number,
): PositionStatus {
  if (!sample.face) return 'noFace';
  if (!sample.eyesOpen) return 'eyesClosed';
  const distance = sample.faceOrigin?.[2];
  if (distance !== undefined && distance < minDistanceCm) return 'tooClose';
  if (distance !== undefined && distance > maxDistanceCm) return 'tooFar';
  return 'good';
}

function PositionCheck({ parameters, setAnswer }: StimulusParams<PositionCheckParams | undefined>) {
  const minDistanceCm = parameters?.minDistanceCm ?? 35;
  const maxDistanceCm = parameters?.maxDistanceCm ?? 90;
  const holdMs = parameters?.holdMs ?? 1000;
  const overrideAfterMs = parameters?.overrideAfterMs ?? 30000;
  const wantsFullscreen = (parameters?.fullscreen ?? true) && canFullscreen();

  const {
    gazeTracker, gazeTrackerState, gazeTrackerError, isWebcamCapturing, startWebcamCapture, screenRecordingError, studyHasGazeRecording,
    isFullscreen, gazeFullscreenRefused, requestGazeFullscreen,
  } = useRecordingContext();
  const { dataCollectionEnabled } = useStoreSelector((state) => state.modes);
  const isAnalysis = useIsAnalysis();
  const videoRef = useRef<HTMLVideoElement>(null);

  const [status, setStatus] = useState<PositionStatus | null>(null);
  const [distanceCm, setDistanceCm] = useState<number | null>(null);
  const [positioned, setPositioned] = useState(false);
  const [canOverride, setCanOverride] = useState(false);
  const [overridden, setOverridden] = useState(false);

  const trackingOff = !dataCollectionEnabled || !studyHasGazeRecording;
  const ready = gazeTrackerState === 'ready';
  const fullscreenDone = !wantsFullscreen || isFullscreen || gazeFullscreenRefused;
  const turnOnCamera = () => {
    if (wantsFullscreen) requestGazeFullscreen();
    startWebcamCapture();
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = ready ? gazeTracker.stream : null;
  }, [gazeTracker, ready]);

  useEffect(() => {
    if (!ready || positioned) return undefined;
    let goodSince: number | null = null;
    const unsubscribe = gazeTracker.subscribe((sample) => {
      const next = positionStatus(sample, minDistanceCm, maxDistanceCm);
      setStatus(next);
      setDistanceCm(sample.faceOrigin ? Math.round(sample.faceOrigin[2]) : null);
      if (next !== 'good') {
        goodSince = null;
      } else if (goodSince === null) {
        goodSince = sample.t;
      } else if (sample.t - goodSince >= holdMs) {
        setPositioned(true);
      }
    });
    const timer = setTimeout(() => setCanOverride(true), overrideAfterMs);
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [gazeTracker, holdMs, maxDistanceCm, minDistanceCm, overrideAfterMs, positioned, ready]);

  useEffect(() => {
    if (isAnalysis) return;
    setAnswer({
      status: trackingOff || gazeTrackerState === 'error' || ((positioned || overridden) && fullscreenDone),
      answers: {
        positioned,
        overridden,
        fullscreen: isFullscreen,
        distanceCm: distanceCm ?? '',
        error: gazeTrackerState === 'error' ? gazeTrackerError ?? '' : '',
      },
    });
  }, [distanceCm, fullscreenDone, gazeTrackerError, gazeTrackerState, isAnalysis, isFullscreen, overridden, positioned, setAnswer, trackingOff]);

  if (isAnalysis) {
    return <Title order={3}>Camera and position</Title>;
  }

  if (trackingOff) {
    return (
      <Stack>
        <Title order={3}>Camera and position</Title>
        <Text>Eye tracking is off for this session. Click Next.</Text>
      </Stack>
    );
  }

  return (
    <Stack maw={640}>
      <Title order={3}>Camera and position</Title>
      <Text>
        This study estimates where you look on the screen from your webcam. The video stays on your computer;
        only the estimated gaze positions are saved.
      </Text>
      {!isWebcamCapturing && (
        <Button w="fit-content" onClick={turnOnCamera}>Turn on camera</Button>
      )}
      {isWebcamCapturing && !fullscreenDone && (
        <Button w="fit-content" onClick={() => { requestGazeFullscreen(); }}>Enter full screen</Button>
      )}
      {gazeFullscreenRefused && wantsFullscreen && (
        <Text c="dimmed" size="sm">Your browser did not switch to full screen. Please keep this window the same size until the end of the study.</Text>
      )}
      {screenRecordingError && <Alert color="red">{screenRecordingError}</Alert>}
      {isWebcamCapturing && gazeTrackerState === 'starting' && <Text>Starting eye tracking…</Text>}
      {gazeTrackerState === 'error' && (
        <Alert color="red" title="Eye tracking could not start">
          {gazeTrackerError ?? 'Unknown error.'}
          {' '}
          Click Next to continue.
        </Alert>
      )}
      <video
        ref={videoRef}
        data-testid="gaze-camera-preview"
        autoPlay
        muted
        playsInline
        style={{
          width: 320, maxWidth: '100%', transform: 'scaleX(-1)', borderRadius: 8, background: '#000', display: ready ? 'block' : 'none',
        }}
      />
      {ready && (
        <>
          <Text>Sit at a comfortable distance with your face in the middle of the picture.</Text>
          {status && (
            <Badge size="lg" color={status === 'good' || positioned ? 'green' : 'orange'}>
              {positioned ? `Position confirmed. ${fullscreenDone ? 'Click Next.' : 'Enter full screen to continue.'}` : STATUS_TEXT[status]}
            </Badge>
          )}
          {distanceCm !== null && <Text c="dimmed" size="sm">{`Estimated distance: about ${distanceCm} cm`}</Text>}
          {!positioned && canOverride && !overridden && (
            <Button variant="default" w="fit-content" onClick={() => setOverridden(true)}>Continue anyway</Button>
          )}
        </>
      )}
    </Stack>
  );
}

export default PositionCheck;
