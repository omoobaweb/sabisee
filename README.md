# SabiSee AI Reader

SabiSee is a voice-first, offline-first assistive reading Progressive Web App designed to help blind and low-vision readers access printed text. The product name is always written **SabiSee** and spoken as **“Sa bee see”**; spoken app introductions use one shared pronunciation constant so the reading stays consistent.

## Phase 1 — Core reading experience

The current implementation includes:

- Accessible home, reader, library and accessibility settings screens.
- Spoken launch welcome and Auto Mode invitation, with a visible replay control when browser autoplay policies block speech.
- Camera capture after an explicit browser permission prompt, with image-upload fallback.
- On-device English OCR using Tesseract.js, with recognition progress.
- Editable extracted text and paste-in text support.
- Speech playback with play, pause, resume, stop and adjustable speed.
- Long-text speech split into smaller utterances for more reliable browser playback.
- Local document saving and retrieval using IndexedDB.
- Responsive navy, royal-blue and golden-yellow interface.
- Keyboard focus visibility and reduced-motion support.
- PWA app-shell caching and runtime caching for OCR worker, core and English language assets.

## Requirements

- Node.js 20+
- npm
- A modern browser. Camera access requires HTTPS or localhost and user permission.
- Speech synthesis availability depends on the browser and installed device voices.

## Run locally

```bash
npm install
npm run dev
```

## Verify

```bash
npm run typecheck
npm run build
npm run preview
```

GitHub Actions runs dependency installation, TypeScript checking and the production build on pushes and pull requests to `main`.

## Online-first and offline fallback

SabiSee automatically selects online mode when the browser reports an internet connection and switches to offline mode when the connection is lost. The connection indicator updates live. On-device OCR for text reading, speech playback and saved-library features remain available as supported by the browser and cached OCR assets. Auto Mode visual understanding requires an internet connection, Gemini consent and a configured Gemini service. Cloud AI (Gemini) is used first only after the user opts in once (Phase 10); until then, and whenever the user declines, nothing is uploaded. If a Gemini visual request cannot connect, fails or times out, Auto Mode explains the problem; it does not substitute local object detection. Text reading can still fall back to Tesseract OCR.

The app shell is precached by the PWA service worker. OCR worker/core/language files are cached after the browser successfully downloads them. The first OCR run therefore needs an internet connection; after the required assets have been cached, text OCR can work offline. Browser storage eviction and device/browser differences may affect retention, so offline operation must be tested on target devices.

## Privacy and permissions

- Camera access is requested only after the user chooses Scan a page or accepts the Auto Mode launch invitation.
- The app requests video only when scanning or starting Auto Mode. Microphone access is requested only when the user taps the voice-command control.
- Images are processed locally for OCR unless the user has opted in to Gemini cloud AI (Phase 10); see that section for exactly what is sent.
- Saved readings stay in the browser's local IndexedDB storage.

## Known limitations

- English OCR only in this milestone.
- Text-to-speech voices and language pronunciation vary by operating system and browser.
- Speech synthesis, camera APIs, PWA installation and persistent storage are not uniformly supported across all browsers.
- OCR quality depends on image sharpness, lighting, page layout and print quality.
- Device-level accessibility testing with TalkBack, VoiceOver and NVDA remains a release validation requirement.

## Deliberately deferred



## Visual identity

Deep navy background, royal-blue primary actions, golden-yellow accents, white text and light-blue borders.


## Phase 2 — Auto Mode and Live Vision

Phase 2 adds a user-started camera mode with on-device COCO-SSD object recognition, spoken object summaries, basic questions about recognised objects, and optional browser speech-recognition commands. Use the visible typed-question and button controls when speech recognition is unsupported. Camera and microphone permissions are requested only after the user activates the relevant feature. Camera frames are processed locally; this release does not stream video or upload images to cloud AI. The model must be downloaded once before cached offline inference can be tested.

See [Phase 2 status and device QA](docs/PHASE2_STATUS.md) for limitations and release checks. Auto Mode is not a navigation or safety system.

## Phase 3 — Live Visual Understanding

Phase 3 extends Auto Mode with local English OCR of a user-selected camera frame, spoken text playback, approximate left/centre/right object placement, basic object-label change summaries and question handling based on the current frame. Camera preview startup is synchronized with the React video element lifecycle. OCR and object detection remain on-device; there is no cloud image upload. See [Phase 3 status and device QA](docs/PHASE3_STATUS.md). These features are not unrestricted scene understanding or a navigation/safety system.


## Phase 4 — Optional Cloud AI

Phase 4 adds a consent-based cloud assistance panel to Auto Mode. Users may send a text question with selected local context, and can separately choose to include one still camera frame. No continuous video is streamed. Requests go through the same-origin `/api/assist` serverless gateway; provider credentials remain server-side. The endpoint uses Google's Gemini API (`gemini-2.5-flash-lite`) and requires a Gemini API key plus Upstash Redis rate-limit configuration; it fails closed if the protection service is unavailable. Required environment variables: `GEMINI_API_KEY`, `UPSTASH_REDIS_REST_URL`, and `UPSTASH_REDIS_REST_TOKEN`. The Gemini free tier has usage limits and may change. Local OCR, object detection and reading remain available without cloud AI. See [Phase 4 status and deployment requirements](docs/PHASE4_STATUS.md). Cloud responses are not navigation, safety or medical advice.


## Phase 5 — Expanded Local Visual Understanding

Phase 5 introduces ONNX Runtime Web with a compact SSD-MobileNetV1-12 INT8 model from the ONNX Model Zoo (Apache-2.0). The first run downloads the model (about 10 MB); the PWA caches it for later offline inference. The ONNX model runs through the WebAssembly CPU execution provider. If it cannot load or run, SabiSee falls back to the existing TensorFlow.js COCO-SSD model. Both paths remain on-device.

The live scene summary now adds approximate upper/middle/lower and left/centre/right object placement, a rough central-view colour cue, and change comparisons that include detected positions. The question panel can report the colour cue and explain the limits of currency-note text reading. Existing local OCR continues to read printed signs, labels, packaging and visible numbers when the user explicitly requests it. Person detections remain generic and do not identify anyone.

The model is still trained on COCO categories. It does **not** provide dedicated Nigerian banknote recognition, denomination verification, counterfeit detection, unrestricted scene understanding, reliable hazard detection, depth estimation or safe navigation. Colour is estimated from the average of the central image area and is not a per-object colour detector. Important text and financial information must be checked independently.

See [Phase 5 status and device QA](docs/PHASE5_STATUS.md).


## Phase 6 — Device Readiness and Accessibility Diagnostics

Phase 6 adds a read-only Device Readiness panel under Accessibility settings. It checks secure-context, camera API, speech playback, voice-command API, IndexedDB, service-worker, WebAssembly and canvas availability. These checks do not request camera or microphone permission and do not send device data to a server. Results describe API availability only; they do not guarantee that permissions are granted, models are cached, or performance is sufficient. Unsupported features retain their existing on-screen or upload fallbacks where available. See [Phase 6 status and validation checklist](docs/PHASE6_STATUS.md).


## Phase 7 — Offline Reading Intelligence

Phase 7 adds local, extractive reading insights to the Reader. Users can generate a short summary and a ranked set of key sentences from text already in the editor, then listen to the summary with the existing speech engine. Processing runs entirely in the browser and requires no network connection or cloud consent. The feature selects sentences from the source text rather than inventing new wording. Results are approximate and must be checked against the original. This is an offline intelligence foundation, not a replacement for generative AI, translation, or human review.


## Phase 8 — Reading Library Management

Phase 8 improves the local library with title-and-content search, saved-document deletion, and stable document IDs so editing and saving an opened reading updates the existing IndexedDB record instead of creating duplicates. All library operations remain local to the browser. Deletion is immediate; users should retain another copy of important material before deleting it.


## Phase 9 — Portable Library Backup

Phase 9 adds a versioned JSON backup export and restore flow for the local reading library. Users can export their saved readings to a file and restore them later on the same or another browser/device. Restore merges by document ID: matching IDs are updated and other records are retained. Backups are user-managed files and are not uploaded to SabiSee. Keep backup files private because they contain the full text of saved readings.


## Phase 10 — Gemini first, on-device backup

SabiSee now reads pages and describes scenes with Google Gemini first when the user has opted in and the device is online, and falls back to on-device Tesseract OCR and object detection when offline, when Gemini fails, or after a timeout.

- **One-time consent.** A spoken-and-visible card asks once whether to use Gemini when online. The choice is stored on the device and can be changed in Access settings. Declining keeps everything on the device.
- **What is sent.** Only the single photo or camera frame being read or described (downscaled to at most 1600 px for reading and 1024 px for scene descriptions), plus short on-device context for scene descriptions. Video is never streamed. In Auto Mode, automatic scene narration calls Gemini at most about every ten seconds; explicit requests are always honoured.
- **Free tier.** Set `GEMINI_MODEL` to a free-tier Gemini model that accepts images (see https://ai.google.dev/gemini-api/docs/models). If unset it defaults to `gemini-2.5-flash-lite`. Google states that content sent on the free tier may be used to improve its products, so users are told not to scan private documents; use a paid key for production handling of sensitive material.
- **Rate limiting.** 20 requests per minute per anonymous device id (falling back to IP), so many users on one mobile carrier IP do not block each other.
- **Reading flow.** Scan, upload or Auto Mode text reading now uses `src/lib/reader.ts`. After a successful scan the text is read aloud automatically.

See [Phase 10 status](docs/PHASE10_STATUS.md).
