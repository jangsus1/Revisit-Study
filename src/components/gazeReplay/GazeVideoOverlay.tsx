import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import type { GazeRecording } from '../../store/types';
import { GazeTrace } from './GazeTrace';
import { gazeAt, useGazePoints, useReplayTimeMs } from './useGazeReplay';

type Rect = { left: number; top: number; width: number; height: number };

/** Where a video's picture is drawn inside its element (object-fit: contain). */
export function videoContentRect(video: HTMLVideoElement): Rect | null {
  const {
    clientWidth: w, clientHeight: h, videoWidth: vw, videoHeight: vh,
  } = video;
  if (!w || !h || !vw || !vh) return null;
  const scale = Math.min(w / vw, h / vh);
  const width = vw * scale;
  const height = vh * scale;
  return {
    left: video.offsetLeft + video.clientLeft + (w - width) / 2,
    top: video.offsetTop + video.clientTop + (h - height) / 2,
    width,
    height,
  };
}

/** Gaze drawn over a screen recording of the participant's tab. */
export function GazeVideoOverlay({ videoRef, recording, offsetMs }: {
  videoRef: RefObject<HTMLVideoElement | null>;
  recording: GazeRecording;
  offsetMs: number;
}) {
  const timeMs = useReplayTimeMs();
  const points = useGazePoints(recording, offsetMs);
  const [rect, setRect] = useState<Rect | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    const update = () => setRect(videoContentRect(video));
    update();
    video.addEventListener('loadedmetadata', update);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(video);
    return () => {
      video.removeEventListener('loadedmetadata', update);
      observer?.disconnect();
    };
  }, [videoRef]);

  if (!rect) return null;
  const { current, trail } = gazeAt(points, timeMs);
  return (
    <div
      data-testid="gaze-video-overlay"
      style={{
        position: 'absolute', pointerEvents: 'none', ...rect,
      }}
    >
      <GazeTrace viewport={recording.viewport} trail={trail} current={current} />
    </div>
  );
}
