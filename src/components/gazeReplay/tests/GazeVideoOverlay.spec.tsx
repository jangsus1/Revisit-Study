import { describe, expect, test } from 'vitest';
import { videoContentRect } from '../GazeVideoOverlay';

function video(props: Partial<HTMLVideoElement>) {
  return {
    clientWidth: 0, clientHeight: 0, clientLeft: 0, clientTop: 0, videoWidth: 0, videoHeight: 0, offsetLeft: 0, offsetTop: 0, ...props,
  } as HTMLVideoElement;
}

describe('videoContentRect', () => {
  test('letterboxes a wide picture in a tall element', () => {
    expect(videoContentRect(video({
      clientWidth: 800, clientHeight: 800, videoWidth: 1600, videoHeight: 900, offsetLeft: 10, offsetTop: 20,
    }))).toEqual({
      left: 10, top: 20 + 175, width: 800, height: 450,
    });
  });

  test('pillarboxes a tall picture in a wide element', () => {
    expect(videoContentRect(video({
      clientWidth: 1000, clientHeight: 500, videoWidth: 500, videoHeight: 500,
    }))).toEqual({
      left: 250, top: 0, width: 500, height: 500,
    });
  });

  test('skips the element border', () => {
    expect(videoContentRect(video({
      clientWidth: 400, clientHeight: 300, videoWidth: 400, videoHeight: 300, offsetLeft: 0, offsetTop: 20, clientLeft: 5, clientTop: 5,
    }))).toEqual({
      left: 5, top: 25, width: 400, height: 300,
    });
  });

  test('is null before the video has a size', () => {
    expect(videoContentRect(video({ clientWidth: 800, clientHeight: 600 }))).toBeNull();
  });
});
