# Phase 2 — Auto Mode and Live Vision

Status: implementation in progress; device validation pending.

## Implemented in the repository

- Auto Mode entry point from the home screen.
- Camera session starts only after the user selects Start camera and grants browser permission.
- Camera is video-only; no audio stream is requested for camera capture.
- Local object recognition with TensorFlow.js and COCO-SSD Lite MobileNet.
- WebGL inference backend with CPU backend fallback.
- Repeated foreground frame analysis, approximately every three seconds.
- Spoken summaries when recognised object labels change.
- Recognised-object list with confidence scores.
- Basic visual questions based on the latest detected objects: what is visible, how many, and approximate left/centre/right placement.
- Voice command button using SpeechRecognition or webkitSpeechRecognition when supported.
- Typed question and on-screen control fallback when speech recognition is unavailable.
- Pause, resume, stop camera, repeat description and manual describe controls.
- PWA runtime cache rule for the Google-hosted TensorFlow.js COCO-SSD model assets.

## Privacy and safety boundaries

- The camera is only started after a user action and browser permission.
- Microphone access is only requested after the user activates Tap to speak; browser speech recognition support and permission prompts vary.
- No continuous background camera or microphone use.
- The live vision implementation processes frames locally; no frame upload or cloud video stream is implemented.
- Object detection is not a safety or navigation system. It cannot reliably identify all hazards, traffic conditions, stairs, doors or safe paths.
- No facial recognition or person identity matching.

## Known limitations

- COCO-SSD recognises a fixed set of common object categories, not unrestricted scene understanding.
- Visual answers are limited to detected labels, counts and rough positions in the current frame.
- Browser speech recognition is not universal; typed questions and controls remain available.
- First model download requires network access. Cache persistence and offline inference must be verified on real devices.
- Performance depends on device GPU/CPU, memory, browser and camera resolution.
- The model is loaded from Google's TensorFlow.js model storage and runtime-cached; the exact model asset URL/cache behavior must be checked in browser devtools during offline testing.

## Device validation checklist

- [ ] Android Chrome: grant/deny camera permission, run object detection, pause/resume/stop.
- [ ] Test typed Q&A when SpeechRecognition is unavailable.
- [ ] Test Tap to speak permission and voice commands on supported browsers.
- [ ] Confirm model download is cached and inference works offline after first download.
- [ ] Test CPU fallback on a device/browser without WebGL.
- [ ] Verify camera tracks stop on exit and app backgrounding.
- [ ] Test screen-reader labels and focus order.
- [ ] Measure memory use and thermal/battery behavior on low-end Android.

## Still deferred

- Rich natural-language scene description and visual Q&A beyond COCO-SSD labels.
- Visual change detection beyond changes in detected object categories.
- Optional cloud AI gateway (requires a separate explicit opt-in and secure backend).
- Background operation and continuous recording.
