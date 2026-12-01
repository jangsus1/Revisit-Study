import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useCurrentIdentifier } from '../../routes/utils';
import { useStorageEngine } from '../../storage/storageEngineHooks';
import { useIsAnalysis } from '../../store/hooks/useIsAnalysis';
import { useReplayContext } from '../../store/hooks/useReplay';
import { useStoredAnswer } from '../../store/hooks/useStoredAnswer';
import type { GazeRecording } from '../../store/types';

/** The gaze recording of the replayed task, and how many ms after the task start it began. */
export function useGazeReplayRecording() {
  const [searchParams] = useSearchParams();
  const participantId = searchParams.get('participantId');
  const isAnalysis = useIsAnalysis();
  const { storageEngine } = useStorageEngine();
  const identifier = useCurrentIdentifier();
  const storedAnswer = useStoredAnswer();
  const assetIdentifier = storedAnswer?.assetIdentifier ?? identifier;
  const [recording, setRecording] = useState<GazeRecording | null>(null);

  useEffect(() => {
    setRecording(null);
    if (!isAnalysis || !storageEngine || !participantId || !assetIdentifier) return undefined;
    let cancelled = false;
    storageEngine.getGazeRecording(assetIdentifier, participantId)
      .then((r) => { if (!cancelled) setRecording(r); })
      .catch(() => { if (!cancelled) setRecording(null); });
    return () => { cancelled = true; };
  }, [assetIdentifier, isAnalysis, participantId, storageEngine]);

  const taskStart = storedAnswer?.startTime;
  const offsetMs = recording && taskStart ? recording.startedAt - taskStart : 0;
  return { recording, offsetMs };
}

/** The replay position in ms from the task start, updated while the replay plays. */
export function useReplayTimeMs(): number {
  const { seekTime, replayEvent } = useReplayContext();
  const [time, setTime] = useState(seekTime);

  useEffect(() => { setTime(seekTime); }, [seekTime]);
  useEffect(() => {
    const onTime = (t: number) => setTime(t);
    replayEvent.on('timeupdate', onTime);
    return () => { replayEvent.off('timeupdate', onTime); };
  }, [replayEvent]);

  return time * 1000;
}

export type GazePoint = [number, number];

/** The gaze points of a recording with their time in ms from the task start, skipping samples without gaze. */
export function useGazePoints(recording: GazeRecording | null, offsetMs: number) {
  return useMemo(() => (recording?.samples ?? [])
    .filter((row) => row[1] !== null && row[2] !== null)
    .map((row) => ({ t: (row[0] as number) + offsetMs, point: [row[1], row[2]] as GazePoint })), [offsetMs, recording]);
}

/** The last point at or before `timeMs`, and the points in the `trailMs` before it. */
export function gazeAt(points: { t: number; point: GazePoint }[], timeMs: number, trailMs = 1000) {
  const visible = points.filter((p) => p.t <= timeMs && p.t >= timeMs - trailMs).map((p) => p.point);
  return { current: visible.at(-1) ?? null, trail: visible };
}
