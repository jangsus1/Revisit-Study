import {
  Alert, Button, Stack, Text, Title,
} from '@mantine/core';
import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { useRecordingContext } from '../../../../store/hooks/useRecording';
import { useIsAnalysis } from '../../../../store/hooks/useIsAnalysis';
import { useStoreSelector } from '../../../../store/store';
import type { StimulusParams } from '../../../../store/types';
import { DotOverlay } from './DotOverlay';
import {
  Point, ValidationPoint, findScreenGeometry, gridPoints, meanError, pxToDeg, shuffle, summarizePoint, validationPoints,
} from './gazeSetup';

export interface GazeCalibrationParams {
  /** Fit the gaze model before validating. Set to false for an accuracy check that keeps the current calibration. */
  calibrate?: boolean;
  /** Calibration dots per row and column. */
  grid?: number;
  validationPoints?: number;
  /** How long each dot is shown; frames from the last 60 % of it are used. */
  dotDurationMs?: number;
  maxAttempts?: number;
  /** Accepted mean validation error, used when the virtual chinrest measured the screen and viewing distance. */
  maxErrorDeg?: number;
  /** Accepted mean validation error in CSS pixels otherwise. */
  maxErrorPx?: number;
}

interface Attempt {
  points: ValidationPoint[];
  calibrationFrames: number[];
  meanErrorPx: number | null;
  meanErrorDeg: number | null;
  error: string | null;
}

const SETTLE_FRACTION = 0.4;

const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

function inSequence<T>(items: T[], step: (item: T) => Promise<void>): Promise<void> {
  return items.reduce((previous, item) => previous.then(() => step(item)), Promise.resolve());
}

const round = (v: number | null, digits = 0) => (v === null ? null : Number(v.toFixed(digits)));

function GazeCalibration({ parameters, setAnswer, answers }: StimulusParams<GazeCalibrationParams | undefined>) {
  const calibrate = parameters?.calibrate ?? true;
  const grid = parameters?.grid ?? 3;
  const validationCount = parameters?.validationPoints ?? 5;
  const dotMs = parameters?.dotDurationMs ?? 1500;
  const maxAttempts = calibrate ? parameters?.maxAttempts ?? 3 : 1;
  const maxErrorDeg = parameters?.maxErrorDeg ?? 4;
  const maxErrorPx = parameters?.maxErrorPx ?? 150;

  const {
    gazeTracker, gazeTrackerState, gazeTrackerError, studyHasGazeRecording,
  } = useRecordingContext();
  const { dataCollectionEnabled } = useStoreSelector((state) => state.modes);
  const isAnalysis = useIsAnalysis();
  const geometry = useMemo(() => findScreenGeometry(answers), [answers]);

  const [running, setRunning] = useState(false);
  const [dot, setDot] = useState<Point | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const trackingOff = !dataCollectionEnabled || !studyHasGazeRecording;
  const trackerFailed = gazeTrackerState === 'error';
  const last = attempts.at(-1);
  const accepted = !!last && last.meanErrorPx !== null
    && (last.meanErrorDeg !== null ? last.meanErrorDeg <= maxErrorDeg : last.meanErrorPx <= maxErrorPx);
  const finished = accepted || attempts.length >= maxAttempts;

  useEffect(() => {
    if (isAnalysis) return;
    setAnswer({
      status: trackingOff || trackerFailed || finished,
      answers: {
        accepted,
        attempts: attempts.length,
        meanErrorPx: round(last?.meanErrorPx ?? null, 1),
        meanErrorDeg: round(last?.meanErrorDeg ?? null, 2),
        validation: JSON.stringify((last?.points ?? []).map((p) => ({
          target: p.target.map((v) => Math.round(v)),
          gaze: p.gaze?.map((v) => Math.round(v)) ?? null,
          errorPx: round(p.errorPx, 1),
          samples: p.samples,
        }))),
        calibrationFrames: JSON.stringify(last?.calibrationFrames ?? []),
        error: last?.error ?? (trackerFailed ? gazeTrackerError : null) ?? '',
      },
    });
  }, [accepted, attempts.length, finished, gazeTrackerError, isAnalysis, last, setAnswer, trackerFailed, trackingOff]);

  const run = useCallback(async () => {
    const { innerWidth: width, innerHeight: height } = window;
    const settle = dotMs * SETTLE_FRACTION;
    const hold = dotMs - settle;
    const calibrationFrames: number[] = [];
    const points: ValidationPoint[] = [];
    const alive = () => mounted.current;
    setRunning(true);
    try {
      if (calibrate) {
        setMessage('One moment…');
        await gazeTracker.resetCalibration();
        setMessage(null);
        await inSequence(shuffle(gridPoints(grid, width, height)), async (point) => {
          if (!alive()) return;
          setDot(point);
          await wait(settle);
          await gazeTracker.startCalibrationPoint(point[0], point[1]);
          await wait(hold);
          calibrationFrames.push(await gazeTracker.endCalibrationPoint());
        });
        if (!alive()) return;
        setDot(null);
        setMessage('One moment…');
        await gazeTracker.fit();
        setMessage(null);
      }
      await inSequence(validationPoints(validationCount, width, height), async (point) => {
        if (!alive()) return;
        setDot(point);
        await wait(settle);
        const gaze: Point[] = [];
        const unsubscribe = gazeTracker.subscribe((s) => {
          if (s.x !== null && s.y !== null) gaze.push([s.x, s.y]);
        });
        await wait(hold);
        unsubscribe();
        points.push(summarizePoint(point, gaze));
      });
      const errorPx = meanError(points);
      if (!alive()) return;
      setAttempts((a) => [...a, {
        points,
        calibrationFrames,
        meanErrorPx: errorPx,
        meanErrorDeg: errorPx !== null && geometry ? pxToDeg(errorPx, geometry) : null,
        error: null,
      }]);
    } catch (err) {
      if (!alive()) return;
      setAttempts((a) => [...a, {
        points, calibrationFrames, meanErrorPx: null, meanErrorDeg: null, error: err instanceof Error ? err.message : String(err),
      }]);
    }
    setDot(null);
    setMessage(null);
    setRunning(false);
  }, [calibrate, dotMs, geometry, grid, gazeTracker, validationCount]);

  const title = calibrate ? 'Eye-tracking calibration' : 'Eye-tracking accuracy check';

  if (isAnalysis) {
    return <Title order={3}>{title}</Title>;
  }

  if (trackingOff) {
    return (
      <Stack>
        <Title order={3}>{title}</Title>
        <Text>Eye tracking is off for this session, so there is nothing to calibrate. Click Next.</Text>
      </Stack>
    );
  }

  if (trackerFailed) {
    return (
      <Alert color="red" title="Eye tracking could not start">
        {gazeTrackerError ?? 'Unknown error.'}
        {' '}
        Click Next to continue.
      </Alert>
    );
  }

  const errorText = last && last.meanErrorPx !== null
    ? `Average error: ${Math.round(last.meanErrorPx)} px${last.meanErrorDeg !== null ? ` (${last.meanErrorDeg.toFixed(1)}°)` : ''}.`
    : 'Your eyes could not be found during the check.';

  return (
    <Stack maw={640}>
      <Title order={3}>{title}</Title>
      {running && <DotOverlay dot={dot} message={message} />}
      {!last && (
        <>
          <Text>
            Dots will appear one at a time across the screen. Look at the centre of each dot until it disappears,
            and keep your head still.
          </Text>
          <Button w="fit-content" onClick={run} disabled={running || gazeTrackerState !== 'ready'} loading={gazeTrackerState === 'starting'}>
            Start
          </Button>
          {gazeTrackerState === 'idle' && <Text c="dimmed">Turn on the camera on the previous page first.</Text>}
        </>
      )}
      {last && (
        <>
          <Text>{last.error ? `Something went wrong: ${last.error}` : errorText}</Text>
          {accepted && <Text>{`${calibrate ? 'Calibration succeeded.' : 'Thank you.'} Click Next to continue.`}</Text>}
          {!accepted && !finished && (
            <>
              <Text>That was not accurate enough. Sit comfortably, keep your head still, and try again.</Text>
              <Button w="fit-content" onClick={run} disabled={running}>Try again</Button>
            </>
          )}
          {!accepted && finished && <Text>Click Next to continue.</Text>}
        </>
      )}
    </Stack>
  );
}

export default GazeCalibration;
