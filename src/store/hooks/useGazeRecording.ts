import {
  useCallback, useEffect, useState, useSyncExternalStore,
} from 'react';
import { GazeTracker } from '../../gaze/GazeTracker';
import {
  canFullscreen, enterFullscreen, isFullscreen, onFullscreenChange,
} from '../../gaze/fullscreen';
import type { GazeSample } from '../../gaze/GazeTracker';
import { createGazeEngine } from '../../gaze/createGazeEngine';
import { useCurrentComponent } from '../../routes/utils';
import { useStorageEngine } from '../../storage/storageEngineHooks';
import { useStartupInteractionBlocked } from '../../components/StartupContext';
import { useStoreSelector } from '../store';
import { GAZE_RECORDING_COLUMNS } from '../types';
import { useIsAnalysis } from './useIsAnalysis';
import { useRecordingConfig } from './useRecordingConfig';
import { useStoredAnswer } from './useStoredAnswer';
import { useStudyConfig } from './useStudyConfig';
import { useTrialAssetIdentifier } from './useTrialAssetIdentifier';

const round = (v: number | null, digits = 0) => (v === null ? null : Number(v.toFixed(digits)));

export function toGazeRow(sample: GazeSample, start: number): (number | null)[] {
  const origin = sample.faceOrigin;
  return [
    Math.round(sample.t - start),
    round(sample.x),
    round(sample.y),
    round(sample.rawX),
    round(sample.rawY),
    sample.face ? 1 : 0,
    sample.eyesOpen ? 1 : 0,
    round(origin?.[0] ?? null, 1),
    round(origin?.[1] ?? null, 1),
    round(origin?.[2] ?? null, 1),
  ];
}

/**
 * Runs gaze tracking on the study's webcam stream and saves the gaze samples of every component with gaze
 * recording as a per-task asset.
 */
export function useGazeRecording(webcamStream: MediaStream | null) {
  const studyConfig = useStudyConfig();
  const engine = studyConfig.uiConfig.gazeEngine ?? 'webeyetrack';
  const [tracker] = useState(() => new GazeTracker(() => createGazeEngine(engine)));
  const trackerState = useSyncExternalStore(
    (onChange) => tracker.onStateChange(onChange),
    () => tracker.state,
  );
  const [isGazeRecording, setIsGazeRecording] = useState(false);
  const [fullscreenRequired, setFullscreenRequired] = useState(false);
  const [fullscreenRefused, setFullscreenRefused] = useState(false);
  const fullscreen = useSyncExternalStore(onFullscreenChange, isFullscreen);

  const { studyHasGazeRecording, currentComponentHasGazeRecording } = useRecordingConfig();
  const { storageEngine } = useStorageEngine();
  const { dataCollectionEnabled } = useStoreSelector((state) => state.modes);
  const completed = useStoreSelector((state) => state.completed);
  const isAnalysis = useIsAnalysis();
  const startupInteractionBlocked = useStartupInteractionBlocked();
  const currentComponent = useCurrentComponent();
  const assetIdentifier = useTrialAssetIdentifier();
  const status = useStoredAnswer();

  const track = studyHasGazeRecording && dataCollectionEnabled && !isAnalysis && !completed && webcamStream !== null;

  useEffect(() => {
    if (!track || !webcamStream) {
      tracker.stop();
      return;
    }
    tracker.start(webcamStream).catch((error) => {
      console.error('Error starting gaze tracking:', error);
    });
  }, [track, tracker, webcamStream]);

  useEffect(() => () => tracker.stop(), [tracker]);

  /** Enters full screen and, if the browser allows it, keeps the participant there while gaze is tracked. */
  const requestGazeFullscreen = useCallback(async () => {
    setFullscreenRequired(true);
    const entered = await enterFullscreen();
    if (!entered) setFullscreenRefused(true);
    return entered;
  }, []);

  const alreadyAnswered = !!status && status.endTime > 0 && !studyConfig.globalVariables;
  const taskName = track
    && trackerState === 'ready'
    && currentComponentHasGazeRecording
    && !startupInteractionBlocked
    && !alreadyAnswered
    && currentComponent !== 'end'
    ? assetIdentifier
    : null;

  useEffect(() => {
    if (!taskName || !storageEngine) {
      return undefined;
    }
    const start = performance.now();
    const startedAt = Date.now();
    const viewport: [number, number] = [window.innerWidth, window.innerHeight];
    const calibrated = tracker.isCalibrated();
    const samples: (number | null)[][] = [];
    const resizes: [number, number, number][] = [];
    const unsubscribe = tracker.subscribe((sample) => {
      if (sample.t >= start) samples.push(toGazeRow(sample, start));
    });
    const onResize = () => {
      const [, w, h] = resizes.at(-1) ?? [0, ...viewport];
      if (window.innerWidth !== w || window.innerHeight !== h) {
        resizes.push([Math.round(performance.now() - start), window.innerWidth, window.innerHeight]);
      }
    };
    window.addEventListener('resize', onResize);
    setIsGazeRecording(true);

    return () => {
      unsubscribe();
      window.removeEventListener('resize', onResize);
      setIsGazeRecording(false);
      storageEngine.saveGazeRecording({
        engine, calibrated, viewport, resizes, startedAt, columns: GAZE_RECORDING_COLUMNS, samples,
      }, taskName).catch((error) => {
        console.error('Error saving gaze recording:', error);
      });
    };
  }, [engine, storageEngine, taskName, tracker]);

  const gazeFullscreenBlocked = fullscreenRequired
    && !fullscreenRefused
    && canFullscreen()
    && !fullscreen
    && trackerState === 'ready'
    && !isAnalysis
    && !completed
    && currentComponent !== 'end';

  return {
    gazeTracker: tracker,
    gazeTrackerState: trackerState,
    gazeTrackerError: tracker.error,
    isGazeRecording,
    isFullscreen: fullscreen,
    gazeFullscreenRefused: fullscreenRefused,
    gazeFullscreenBlocked,
    requestGazeFullscreen,
  };
}
