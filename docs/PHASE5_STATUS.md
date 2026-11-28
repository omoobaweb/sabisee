# Phase 5 — Expanded Local Visual Understanding

Status: implementation committed; GitHub Actions typecheck and production build passed on the latest Phase 5 follow-up commit `5a70fa1257db1fb00b28bfd3b8cd0d9d3d6ac8ed` (run [46117837072](https://github.com/omoobaweb/sabisee/actions/runs/46117837072)). Target-device validation remains pending.

## Delivered in this implementation

- Added ONNX Runtime Web as the primary local object-inference engine.
- Added the compact SSD-MobileNetV1-12 INT8 model from the ONNX Model Zoo, using its COCO class labels and detection boxes.
- Runs ONNX inference with the WebAssembly CPU execution provider for broad browser compatibility.
- Retains the existing TensorFlow.js COCO-SSD detector as a compatibility fallback if ONNX cannot load or infer.
- Added service-worker CacheFirst caching for the ONNX model so a successful first download can support later offline use.
- Expanded approximate spatial descriptions to include upper/middle/lower and left/centre/right positions.
- Added a rough central-view colour cue using local pixel sampling.
- Scene-change signatures now include object class and approximate position, not just class labels.
- Added typed question handling for colour and currency-related text. Currency questions report OCR text when available and explicitly refuse denomination/authenticity claims.
- Kept person detections generic; there is no face recognition or identity matching.
- Updated the README with model source, offline behavior and known limitations.

## Inference and offline behavior

1. The user explicitly starts Auto Mode and grants camera permission.
2. The browser checks that WebAssembly and canvas image processing are available.
3. ONNX Runtime Web loads the quantized SSD-MobileNet model from the ONNX Model Zoo distribution.
4. The current frame is resized to 300 × 300 and converted to RGB NHWC uint8 input.
5. The model returns detection boxes, class IDs and confidence scores. Low-confidence and unmapped detections are discarded.
6. The app maps detections to approximate positions and samples the central frame for a coarse colour cue.
7. The service worker caches the ONNX model after a successful network response. First use requires internet; later offline operation depends on cache retention and must be verified on each target browser.
8. If ONNX model loading or inference fails, the app switches to the existing TensorFlow.js COCO-SSD compatibility model.

The selected model is approximately 9.5 MB and is distributed under Apache-2.0 according to its ONNX Model Zoo model card. The model is not bundled into the Git repository.

## Scope boundaries

- Object classes are limited to the model's COCO training categories. This is not open-vocabulary recognition.
- Printed signs, labels, packaging and visible numbers continue to use the existing user-triggered English OCR engine. OCR output may be wrong and must be verified.
- Currency notes are not specially classified. OCR can read visible text or numbers, but SabiSee does not verify a denomination, authenticity or counterfeit status.
- Colour is a rough average of the central part of the camera image, not a reliable colour measurement of an individual object.
- Spatial position is approximate and does not measure distance, depth, collision risk or movement trajectories.
- Scene-change detection compares detected labels and coarse positions; it is not full event understanding.
- People may be detected as generic person objects only. No identity or sensitive-trait inference is performed.
- SabiSee must not be relied on for road crossing, obstacle avoidance, route safety, medical decisions or as a replacement for mobility aids.

## Privacy

- Camera access remains user-initiated and permission-gated.
- Local ONNX, TensorFlow fallback, colour sampling and OCR execute in the browser.
- Frames are not sent to the cloud by Phase 5. Cloud Assist remains a separate feature requiring a separate explicit consent action for each request.
- The camera remains foreground-only and stops when Auto Mode exits or the page is hidden.

## CI and device validation checklist

- [x] GitHub Actions typecheck and production build pass on commit `5a70fa1257db1fb00b28bfd3b8cd0d9d3d6ac8ed`.
- [x] ONNX Runtime WebAssembly assets are included in the production asset cache configuration.
- [x] ONNX model URL is covered by a dedicated CacheFirst runtime-cache rule.
- [ ] ONNX Runtime WASM assets load correctly in the production Vite build.
- [ ] First-time ONNX model download completes over HTTPS.
- [ ] Service worker caches the model and can retrieve it offline after a successful first load.
- [ ] ONNX output names, output tensors and COCO class IDs are validated against real camera frames.
- [ ] TensorFlow.js fallback works when the ONNX model is blocked or unavailable.
- [ ] Android Chrome: inference startup, latency, memory, heat and battery use.
- [ ] iOS Safari: ONNX WASM compatibility and fallback behavior.
- [ ] Desktop Chrome, Edge, Firefox and Safari: model loading and object detection.
- [ ] Camera denial, unsupported WebAssembly and canvas failures show useful fallbacks.
- [ ] Test printed signs, packaging and numbers with OCR; verify the app never presents OCR as guaranteed.
- [ ] Test colour descriptions in varied lighting and scenes.
- [ ] Test object counts, approximate positions and scene-change announcements.
- [ ] Validate keyboard focus, screen-reader labels, TalkBack, VoiceOver and NVDA.

## Next work (not claimed complete)

- Add a dedicated, properly licensed currency-note dataset/model and evaluation before claiming banknote recognition.
- Add multilingual OCR and Nigerian language support.
- Add robust event/action recognition and tracking only after representative dataset evaluation.
- Evaluate low-end Android devices and define adaptive inference intervals.
