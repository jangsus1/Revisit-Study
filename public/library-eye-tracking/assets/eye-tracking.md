# Webcam Eye Tracking

This is a demo of the library `eye-tracking`.

Webcam eye tracking: a camera and position check, a calibration with an accuracy measurement, and an accuracy check, for studies that record gaze with `recordGaze`. The default gaze engine, WebEyeTrack, runs in the participant's browser.

## Reference

E. Davalos, Y. Zhang, N. Srivastava, Y. Thatigotla, J. A. Salas, S. McFadden, S.-J. Cho, A. Goodwin, A. TS, and G. Biswas, “WebEyeTrack: Scalable eye-tracking for the browser via on-device few-shot personalization,” arXiv:2508.19544, 2025.

Link: [https://github.com/RedForestAI/WebEyeTrack](https://github.com/RedForestAI/WebEyeTrack)

## Available Components

- accuracy-check
- calibration
- position-check

## Available Sequences

- setup

## Additional Description

### Setup

Set `recordGaze` in the `uiConfig` (or on individual components) and run the `setup` sequence before the first recorded component. `setup` runs `position-check`, which turns on the camera and checks the participant's position, and then `calibration`. No separate webcam permission component is needed.

```json
{
  "uiConfig": { "recordGaze": true },
  "importedLibraries": ["eye-tracking"],
  "sequence": {
    "order": "fixed",
    "components": ["$eye-tracking.sequences.setup", "task-1", "task-2", "$eye-tracking.components.accuracy-check"]
  }
}
```

To report errors in degrees of visual angle, also import `virtual-chinrest` and run `$virtual-chinrest.sequences.full` before `setup`. Its card-size and blindspot-distance results are then used to judge the calibration. Use `gazeEngine` in the `uiConfig` to choose the gaze engine (see below). The library's own components never record gaze.

### Parameters

Override parameters with a component based on a library component:

```json
{
  "components": {
    "calibration": {
      "baseComponent": "$eye-tracking.components.calibration",
      "parameters": { "grid": 4, "maxAttempts": 2 }
    }
  }
}
```

| Component | Parameter | Default | Meaning |
| --- | --- | --- | --- |
| `position-check` | `fullscreen` | true | Enter full screen with the camera, and keep the participant there while gaze is tracked. |
| | `minDistanceCm`, `maxDistanceCm` | 35, 90 | Accepted distance from the camera, as estimated by the gaze engine. |
| | `holdMs` | 1000 | How long the position must stay good. |
| | `overrideAfterMs` | 30000 | When "Continue anyway" appears. |
| `calibration` | `grid` | 3 | Calibration dots per row and column. |
| | `validationPoints` | 5 | Dots used to measure the error after the fit (at most 9). |
| | `dotDurationMs` | 1500 | How long each dot is shown; the last 60 % of it is used. |
| | `maxAttempts` | 3 | Attempts before the participant may continue without an accepted calibration. |
| | `maxErrorDeg` | 4 | Accepted mean error in degrees, when the virtual chinrest measured the screen and distance. |
| | `maxErrorPx` | 150 | Accepted mean error in CSS pixels otherwise. |
| `accuracy-check` | as `calibration` | 9 validation points | Measures the error again without refitting. |

### Stored answers

`position-check` stores `positioned`, `overridden`, `fullscreen`, `distanceCm` and `error`. `calibration` and `accuracy-check` store `accepted`, `attempts`, `meanErrorPx`, `meanErrorDeg` (null without the virtual chinrest), `validation` (JSON: each target, the mean gaze and its error), `calibrationFrames` (JSON: frames kept per dot) and `error`. Use `accepted` and `meanErrorDeg` to exclude participants with poor tracking.

### Gaze data

The gaze of every recorded component is saved separately from the answers, as a `GazeRecording` with one row per webcam frame: time, smoothed and raw gaze in CSS pixels of the participant's viewport, face and open-eyes flags, and the face position. The `calibrated` field marks gaze recorded before a calibration, and `resizes` lists any change of the viewport size during the task. On the analysis page, the eye button downloads all recordings as JSON files plus one CSV. The replay draws the gaze over the screen recording when the study records the screen, and otherwise shows it in a panel shaped like the participant's viewport.

### Engines

- `webeyetrack` (default, MIT license) runs in a background thread. It downloads MediaPipe's face model from `storage.googleapis.com`.
- `realeye` (AGPL-3.0 or commercial license) loads RealEye Webcam EyeTracker Light Open from `cdn.jsdelivr.net` when the study starts tracking. Check that its license fits your study before using it.

### Requirements and limitations

- Participants need a computer with a webcam and a browser with WebGL. Webcam gaze is coarse, with errors of a few degrees, so keep stimuli and areas of interest large.
- Gaze is in viewport pixels, so the window must keep its size from the calibration to the end. By default, `position-check` enters full screen, and while gaze is tracked, leaving full screen blocks the study until the participant returns to it. Full screen is not enforced when the browser does not support it or refuses it, or with `fullscreen: false`; then ask participants not to resize the window. The CSV's viewport columns and the recordings' `resizes` show any change; after a large one, run `calibration` again.
- Gaze is tracked only while data collection is enabled. Otherwise the library's components say so and let the participant continue.
- As with webcam recording, a participant whose camera stops during the study is rejected.
- With `recordScreen`, put `$screen-recording.components.screenRecordingPermission` before `setup`; it turns on the camera together with the screen capture.
