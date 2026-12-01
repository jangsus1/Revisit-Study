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

Set `recordGaze` in the `uiConfig` (or on individual components) and run the `setup` sequence before the first recorded component. Gaze is then saved for every recorded component as a separate asset.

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

`position-check` turns on the camera (no separate webcam permission component is needed) and completes once a face with open eyes has stayed within `minDistanceCm` to `maxDistanceCm` for `holdMs`; after `overrideAfterMs` the participant may continue anyway. `calibration` shows a `grid` x `grid` set of dots, fits the gaze model, and measures the mean error on `validationPoints` new dots. The calibration is accepted when the error is at most `maxErrorDeg` degrees, or `maxErrorPx` CSS pixels when the screen size and viewing distance are unknown; the participant may retry until `maxAttempts`. `accuracy-check` repeats the measurement without recalibrating. If the study runs the virtual-chinrest library first, its card-size and blindspot-distance results are used to report errors in degrees of visual angle. Use `gazeEngine` in the `uiConfig` to choose the gaze engine. These components do not record gaze themselves.
