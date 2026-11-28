# Phase 3 — Live Visual Understanding

Status: implementation committed; browser/device validation pending.

## Delivered
- Combined local COCO-SSD object recognition with the existing local English OCR engine.
- Added a Read text in view action: capture one current camera frame and run OCR locally.
- Added a visible transcript and spoken playback of recognised text.
- Added approximate left, centre and right object placement from detection bounding boxes.
- Added basic scene-change summaries when the set of recognised object labels changes.
- Added question handling for text, object counts, approximate positions, scene changes and scene descriptions.
- Preserved typed questions and visible controls as alternatives to browser speech recognition.
- Added last-observation time and dedicated scene-change and recognised-text areas.
- Fixed camera preview startup by attaching the stream after React mounts the video element.

## How it works
1. The user explicitly starts Auto Mode and grants camera permission.
2. The camera stream is attached after the preview element mounts.
3. COCO-SSD analyses frames locally at an interval of approximately four seconds.
4. SabiSee compares recognised object labels with the previous observation and can announce newly detected or no-longer-detected labels.
5. When the user selects Read text in view, one frame is captured to a canvas and passed to the existing Tesseract.js English OCR worker.
6. The question interface answers only from the latest detected objects, approximate horizontal positions, the latest OCR transcript and recorded label changes.

Tesseract.js supports browser Blob and canvas inputs. The implementation passes a JPEG Blob captured from the active video frame.

## Privacy and safety
- Camera permission is requested only after the user starts the feature.
- Camera capture requests video only; it does not request microphone access.
- Microphone-based commands remain a separate, user-activated browser capability.
- Camera stops when the page becomes hidden and when Auto Mode is exited.
- OCR and object detection run on-device. No camera frame, image or video is sent to cloud AI.
- No face recognition, identity matching, medical interpretation or route-safety assessment is implemented.
- SabiSee is not a substitute for a cane, guide dog, orientation-and-mobility training or trusted navigation support.

## Known limitations
- The object model recognises a fixed set of common classes, not all objects or hazards.
- Label-set changes are only a rough signal. The feature does not understand all motion, events, relationships or scene context.
- Horizontal position is approximate and does not indicate distance, depth or collision risk.
- OCR is English-only and may misread low-resolution, angled, reflective, moving or poorly lit text. Verify important information.
- OCR is user-triggered rather than continuous to reduce CPU load, heat and battery use.
- Speech recognition and synthesis support vary by browser, device and installed voices.
- First-time model/OCR asset downloads need network access; offline operation after caching must be verified.
- Performance, memory, battery and thermal behavior depend on device and browser.

## Device validation checklist
- [ ] Android Chrome: camera permission, preview startup, object observations, pause/resume/stop.
- [ ] Test camera denial and unsupported-camera fallbacks.
- [ ] Test visible-text OCR with printed pages, signs and phone screens in good and poor lighting.
- [ ] Confirm OCR transcript display and speech playback.
- [ ] Test object counts, left/centre/right descriptions and label-change announcements.
- [ ] Test typed questions when browser speech recognition is unavailable.
- [ ] Test microphone permission and one-shot voice commands on supported browsers.
- [ ] Confirm camera tracks stop on exit and when the tab/app is backgrounded.
- [ ] Confirm model, OCR worker, WASM core and English language assets are cached and usable offline after first download.
- [ ] Test low-memory Android devices; record startup, inference latency, memory, heat and battery impact.
- [ ] Validate focus order, live-region announcements, TalkBack, VoiceOver and NVDA.

## Still deferred
- Optional cloud AI gateway and natural-language multimodal scene understanding.
- Broad event/action understanding, robust motion tracking and reliable depth estimation.
- Navigation, obstacle avoidance, traffic interpretation or safety guarantees.
- Background camera/microphone operation.
- Additional OCR languages and document-layout features.
